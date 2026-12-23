import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { ADD_A_LAYER_ABOVE, HIDE, LAYER, LAYER_ALONE, layerListKeys, LOCK, notShown, PLACE_SAYS, SEE_ALL, SHEET_NAMES, SHOW, UNLOCK } from '../src/factory/words/leanLines.ts'
import { ENTER_WORD, layerCount, nodeCount, openApp, settled, shapeOnPage, ui, viewAtRest } from './helpers.ts'
import { pressOrRun } from './keys.ts'

/*
 * The layers at the foot of the simple UI, UI-v2 (an interface made around what a person does, which a newcomer
 * finds less overwhelming): the layer's spot of the foot line is a button that never leaves the line; it opens,
 * upward, the list of layers: every layer by its name, the one in hand ticked; a press on a name takes that
 * layer in hand; a row hides, shows, locks and unlocks its layer in words; the list's last rows add a layer
 * above and rename the one in hand. By real keys and a real pointer, at 1280 x 720. The words are read from
 * their file and the commands' titles from the registry.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** A plain diagram (Basic) and the place Build, both in the simple UI, on the sample of four layers; and Build in the classic UI. */
const BASIC = 'shell=lean&app=basic&sample=ai-software-factory&mode=2d'
const BUILD = 'shell=lean&sample=ai-software-factory&mode=2d'
const CLASSIC = 'sample=ai-software-factory&mode=2d'
const TOP = '[data-testid="lean-top"]'
const FOOT = '[data-testid="lean-foot"]'
const BUTTON = `${FOOT} [data-testid="lean-layer"]`
const LIST = '.lean-layers'
const NAMES = `${LIST} .lean-layers__name`
const SIDE = '.app__side'
/** What was last said, at the right of the place line. */
const SAID = '[data-testid="lean-place"] [data-testid="lean-said"]'
const RENAME = 'layer.rename'
/** The seven places, by the name each sentence begins with, in the top line's order. */
const SEVEN = Object.entries(PLACE_SAYS).map(([view, says]) => ({ view, name: says.slice(0, says.indexOf(':')) }))

const box = async (locator: Locator): Promise<{ left: number; top: number; right: number; bottom: number }> => {
  const { x, y, width, height } = (await locator.boundingBox())!
  return { left: x, top: y, right: x + width, bottom: y + height }
}

async function opened(page: Page, query: string): Promise<string[]> {
  const errors = await openApp(page, query)
  await viewAtRest(page)
  await expect(page.locator('.chrome-status')).toBeVisible()
  return errors
}

/** One press of the pointer on what the locator finds: it travels there, as a hand's does, and presses where it rests. */
async function press(page: Page, on: Locator): Promise<void> {
  await expect(on).toBeVisible()
  const { left, top, right, bottom } = await box(on)
  const at = { x: (left + right) / 2, y: (top + bottom) / 2 }
  await page.mouse.move(at.x - 40, Math.max(4, at.y - 30), { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 4 })
  await page.mouse.down()
  await page.mouse.up()
  await settled(page)
}

/** The document's layers, the lowest first, each by its id and the name the house says it by; and the one in hand. */
const layersNow = (page: Page) =>
  page.evaluate(() => {
    const app = window.__app
    const layers = (app.useDoc.getState().doc.layers as Array<{ id: string; name: string }>).map((layer) => ({ id: layer.id, name: layer.name.trim() || 'Unnamed layer' }))
    const inHand = layers.findIndex((layer) => layer.id === app.useUI.getState().activeLayerId)
    return { layers, inHand, name: layers[inHand].name, id: layers[inHand].id }
  })

/** A box taken by its command and dropped by Enter, with no pointer; the id of the layer it landed on. */
async function droppedByKeys(page: Page): Promise<string> {
  const before = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes))
  await pressOrRun(page, 'insert.roundedBox')
  await expect.poll(() => ui<string>(page, 'tool')).toBe('place')
  await page.keyboard.press('Enter')
  await expect.poll(() => nodeCount(page)).toBe(before.length + 1)
  await page.keyboard.press('Escape')
  return page.evaluate((had) => {
    const nodes = window.__app.useDoc.getState().doc.nodes as Record<string, { layerId: string }>
    return nodes[Object.keys(nodes).find((id) => !had.includes(id))!].layerId
  }, before)
}

/** What the button reads to whoever does not see it: “Layer:” and the layer's name whole. */
const reads = (page: Page, name: string) => expect(page.locator(BUTTON)).toHaveAccessibleName(`${LAYER} ${name}`)

test('on a plain diagram a second layer comes by its word in two presses: the layer’s button opens its list upward, “Add a layer above” adds a layer over the one in hand and takes it in hand, the list closes and the button reads the new layer’s name; a shape dropped by the keys then lands on that layer', async ({ page }) => {
  const errors = await opened(page, BASIC)
  const before = await layersNow(page)
  await reads(page, before.name)
  await press(page, page.locator(BUTTON))
  const list = page.locator(LIST)
  await expect(list).toBeVisible()
  expect((await box(list)).bottom, 'the list ends above its button').toBeLessThanOrEqual((await box(page.locator(BUTTON))).top)
  await press(page, list.getByRole('button', { name: ADD_A_LAYER_ABOVE }))
  await expect(list).toHaveCount(0)
  const now = await layersNow(page)
  expect([await layerCount(page), now.inHand]).toEqual([before.layers.length + 1, before.inHand + 1])
  expect(before.layers.map((layer) => layer.id)).not.toContain(now.id)
  await reads(page, now.name)
  expect(await droppedByKeys(page), 'the layer the next shape landed on').toBe(now.id)
  expect(errors).toEqual([])
})

test('the list holds every layer of the sample by its name, the top one first, the one in hand ticked and under the keyboard; a press on another layer’s name takes that layer in hand, the list closes, the button reads its name, and the next shape lands there', async ({ page }) => {
  const errors = await opened(page, BASIC)
  const before = await layersNow(page)
  expect(before.layers.length, 'the sample’s layers').toBeGreaterThan(2)
  await press(page, page.locator(BUTTON))
  await expect(page.locator(NAMES)).toHaveText(before.layers.map((layer) => layer.name).reverse())
  const ticked = page.locator(`${NAMES}[aria-current="true"]`)
  await expect(ticked).toHaveText(before.name)
  await expect(ticked).toBeFocused()
  await expect(ticked.locator('.lean-layers__tick svg')).toBeVisible()
  const other = before.layers.findIndex((_, at) => at !== before.inHand)
  await press(page, page.locator(NAMES).nth(before.layers.length - 1 - other))
  await expect(page.locator(LIST)).toHaveCount(0)
  expect((await layersNow(page)).id).toBe(before.layers[other].id)
  await reads(page, before.layers[other].name)
  expect(await droppedByKeys(page), 'the layer the next shape landed on').toBe(before.layers[other].id)
  expect(errors).toEqual([])
})

test('while the list has the keyboard the foot says what its keys do; “Rename layer”, the list’s last row under the command’s own title, prints a key that is no function key; its press closes the list and brings the page “Layers” at the right with the name of the layer in hand open for typing', async ({ page }) => {
  const errors = await opened(page, BUILD)
  const before = await layersNow(page)
  await press(page, page.locator(BUTTON))
  await expect(page.locator(`${FOOT} .chrome-status__hint`)).toHaveText(layerListKeys(ENTER_WORD))
  const row = page.locator(`${LIST} [data-command="${RENAME}"]`)
  const title = await page.evaluate((id) => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === id)!.title, RENAME)
  await expect(row.locator('.k-btn__label')).toHaveText(title)
  const printed = await row.locator('.k-kbd__key').allTextContents()
  expect(printed.length, 'the row prints a key').toBeGreaterThan(0)
  for (const cap of printed) expect(cap, 'a key cap of the row').not.toMatch(/^F\d+$/)
  await press(page, row)
  await expect(page.locator(LIST)).toHaveCount(0)
  await expect(page.locator(SIDE)).toBeVisible()
  await expect(page.locator('[data-testid="lean-sheet"] .lean-sheet__name')).toHaveText(SHEET_NAMES.layers)
  const field = page.locator(SIDE).getByRole('textbox', { name: 'Layer name' })
  await expect(field).toBeFocused()
  await expect(field).toHaveValue(before.name)
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})

test('the layer’s button stands in each of the seven places and on a plain diagram, whole and inside the window; at 1,024 px at 130 per cent it still stands inside the window, reading its word at the least, and the way back and the pair stand inside the window beside it', async ({ page }) => {
  const errors = await opened(page, BUILD)
  const { name } = await layersNow(page)
  const whole = async (where: string, width: number): Promise<void> => {
    await expect(page.locator(BUTTON), where).toBeVisible()
    const at = await box(page.locator(BUTTON))
    expect([at.left >= 0, at.right <= width, at.right - at.left > 40], `${where}: inside the window`).toEqual([true, true, true])
    expect(await page.locator(BUTTON).evaluate((button) => button.scrollWidth <= button.clientWidth + 1), `${where}: not cut`).toBe(true)
  }
  for (const place of [...SEVEN.slice(1), SEVEN[0]]) {
    await press(page, page.locator(TOP).getByRole('tab', { name: place.name, exact: true }))
    await page.waitForFunction((open) => window.__app.useUI.getState().factoryView === open, place.view)
    await viewAtRest(page)
    await reads(page, name)
    await whole(place.name, 1280)
  }
  await page.goto(`/?${BASIC}`)
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await viewAtRest(page)
  await reads(page, name)
  await whole('a plain diagram', 1280)

  await page.setViewportSize({ width: 1024, height: 640 })
  // The foot line is laid again for the new width inside the next frame: read before it, the pair's box is that of the wider window's form, outside the narrower window.
  await settled(page)
  const textSize = () => page.evaluate(() => document.documentElement.getAttribute('data-text-size') ?? '100')
  const pair = page.locator('.chrome-status__text-size button')
  for (const size of ['115', '130']) {
    await press(page, pair.last())
    await expect.poll(textSize).toBe(size)
  }
  await settled(page)
  await whole('1,024 px at 130 per cent', 1024)
  expect(await page.locator(BUTTON).innerText(), 'what the button reads in sight').toMatch(new RegExp(`^\\s*${LAYER_ALONE}`))
  for (const never of [page.locator('button.chrome-status__shell'), pair.first(), pair.last()]) {
    const at = await box(never)
    expect([at.left >= 0, at.right <= 1024], 'what never gives way, at 1,024 px at 130 per cent').toEqual([true, true])
  }
  expect(errors).toEqual([])
})

test('(a guard) in the classic UI the status bar says the layer in hand in words: no button stands for it, and the simple UI’s button is not in the page', async ({ page }) => {
  const errors = await opened(page, CLASSIC)
  const { name } = await layersNow(page)
  await expect(page.locator('[data-testid="lean-layer"]')).toHaveCount(0)
  const layer = page.locator('.chrome-status .chrome-status__layer')
  await expect(layer.locator('.chrome-status__layer-name')).toHaveText(name)
  expect(await layer.evaluate((words) => [words.tagName, words.querySelector('button'), words.closest('button')])).toEqual(['SPAN', null, null])
  expect(errors).toEqual([])
})

test('a layer that was added and then hidden by its word hands the work on: after “Add a layer above” and [Hide] on that layer the right part of the place line says “Now on layer …”, the button reads the layer beneath, and the next shape lands on it: nothing is refused', async ({ page }) => {
  const errors = await opened(page, BASIC)
  const before = await layersNow(page)
  await press(page, page.locator(BUTTON))
  await press(page, page.locator(LIST).getByRole('button', { name: ADD_A_LAYER_ABOVE }))
  const added = await layersNow(page)
  await press(page, page.locator(BUTTON))
  const row = page.locator(`${LIST} .lean-layers__row`).filter({ has: page.locator('[aria-current="true"]') })
  await press(page, row.getByRole('button', { name: HIDE, exact: true }))
  await expect(page.locator(LIST), 'the list stays open').toBeVisible()
  await expect(page.locator(`${SAID} .lean-said__words`)).toHaveText(`Now on layer “${before.name}”.`)
  expect((await layersNow(page)).id).toBe(before.id)
  await reads(page, before.name)
  await expect(page.locator(`${NAMES}[aria-current="true"]`)).toHaveText(before.name)
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)
  expect(await droppedByKeys(page), 'the layer the next shape landed on').toBe(before.id)
  expect(added.id).not.toBe(before.id)
  expect(errors).toEqual([])
})

test('a layer is hidden by its word in two presses: its shapes leave the drawing, its row reads “(hidden)” and [Show], the chip of the place line counts its shapes and names the layer, and one press on “See all” brings them back', async ({ page }) => {
  const errors = await opened(page, BASIC)
  const { layers, inHand } = await layersNow(page)
  const other = layers.findIndex((_, at) => at !== inHand)
  const counts = await page.evaluate((id) => {
    const nodes = Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { layerId: string }>)
    return { total: nodes.length, on: nodes.filter((node) => node.layerId === id).length }
  }, layers[other].id)
  expect(counts.on, 'the layer holds shapes').toBeGreaterThan(0)
  const eyes = () => page.evaluate(() => (window.__app.useDoc.getState().doc.layers as Array<{ visible: boolean }>).map((layer) => layer.visible))
  await press(page, page.locator(BUTTON))
  const row = page.locator(`${LIST} .lean-layers__row`).nth(layers.length - 1 - other)
  await press(page, row.getByRole('button', { name: HIDE, exact: true }))
  await expect(row.locator('.lean-layers__says')).toContainText('(hidden)')
  await expect(row.getByRole('button', { name: SHOW, exact: true })).toBeVisible()
  expect(await eyes()).toEqual(layers.map((_, at) => at !== other))
  const chip = page.locator('[data-testid="lean-chip-not-shown"]')
  await expect(chip.locator('.lean-chip__words')).toHaveText(notShown(counts.total - counts.on, counts.total, 0, [layers[other].name]))
  await page.keyboard.press('Escape')
  await expect(chip.getByRole('button')).toHaveCount(1)
  await press(page, chip.getByRole('button', { name: SEE_ALL, exact: true }))
  await expect(chip).toHaveCount(0)
  expect(await eyes()).toEqual(layers.map(() => true))
  expect(errors).toEqual([])
})

test('a locked layer’s shape is not selected by a press: [Lock] on the layer’s row, the row reads “(locked)” and [Unlock], and the press that selected a shape of that layer before selects nothing; after [Unlock] it selects the shape again', async ({ page }) => {
  const errors = await opened(page, BASIC)
  const { id, layers, inHand } = await layersNow(page)
  const shape = await page.evaluate((layer) => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { id: string; layerId: string }>).find((node) => node.layerId === layer)!.id, id)
  const selected = () => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])
  const pressShape = async (): Promise<void> => {
    const at = await shapeOnPage(page, shape)
    await page.mouse.move(at.x - 40, at.y - 30, { steps: 3 })
    await page.mouse.move(at.x, at.y, { steps: 4 })
    await page.mouse.down()
    await page.mouse.up()
    await settled(page)
  }
  await pressShape()
  expect(await selected(), 'a press selects the shape while its layer is not locked').toEqual([shape])
  await page.keyboard.press('Escape')
  await press(page, page.locator(BUTTON))
  const row = page.locator(`${LIST} .lean-layers__row`).nth(layers.length - 1 - inHand)
  await press(page, row.getByRole('button', { name: LOCK, exact: true }))
  await expect(row.locator('.lean-layers__says')).toContainText('(locked)')
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)
  await pressShape()
  expect(await selected(), 'a press on a shape of the locked layer').toEqual([])
  await press(page, page.locator(BUTTON))
  await press(page, row.getByRole('button', { name: UNLOCK, exact: true }))
  await page.keyboard.press('Escape')
  await pressShape()
  expect(await selected(), 'after [Unlock]').toEqual([shape])
  expect(errors).toEqual([])
})

test('a layer that stands beside another says under its name which layer it shares a floor with: one row says so and no other, every name stands whole in its button and the list is no wider than its box', async ({ page }) => {
  const errors = await opened(page, BASIC)
  const { id } = await layersNow(page)
  const first = 'Reviewers of every change'
  const beside = await page.evaluate(
    ([layer, name]) => {
      const doc = window.__app.useDoc.getState()
      doc.updateLayer(layer, { name })
      return doc.splitLayer(layer, []) as string
    },
    [id, first],
  )
  const { layers } = await layersNow(page)
  await press(page, page.locator(BUTTON))
  // The words are the Layers panel's own, read from the module that the page runs.
  const words = await page.evaluate(async ([path, name]) => (await import(path)).onSameFloorAs(name) as string, ['/src/ui/layers/layerMath.ts', first])
  expect(words).toContain(first)
  await expect(page.locator(`${LIST} .lean-layers__floor`)).toHaveText([words])
  const row = page.locator(`${LIST} .lean-layers__row`).filter({ has: page.locator('.lean-layers__floor') })
  await expect(row.locator('.lean-layers__name')).toHaveText(layers.find((layer) => layer.id === beside)!.name)
  await expect(page.locator(NAMES)).toHaveText(layers.map((layer) => layer.name).reverse())
  const sizes = await page.evaluate(
    ([list, names]) => {
      // A name that is cut is cut inside its button: the button and every part of it are asked.
      const wider = (el: Element) => [el, ...el.querySelectorAll('*')].some((part) => part.scrollWidth > part.clientWidth)
      const floor = document.querySelector(`${list} .lean-layers__floor`)!
      const name = floor.parentElement!.querySelector('.lean-layers__name')!
      return {
        namesCut: [...document.querySelectorAll(names)].filter(wider).length,
        listTooWide: document.querySelector(list)!.scrollWidth > document.querySelector(list)!.clientWidth,
        floorUnderName: floor.getBoundingClientRect().top >= name.getBoundingClientRect().bottom,
        floorInList: floor.getBoundingClientRect().right <= document.querySelector(list)!.getBoundingClientRect().right,
      }
    },
    [LIST, NAMES],
  )
  expect(sizes).toEqual({ namesCut: 0, listTooWide: false, floorUnderName: true, floorInList: true })
  expect(errors).toEqual([])
})
