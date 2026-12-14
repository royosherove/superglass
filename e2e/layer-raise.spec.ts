import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { HEADING, PUT_IT_BACK, PUT_THEM_BACK } from '../src/ui/layersHidden/words.ts'
import { openApp, settled, viewAtRest } from './helpers.ts'
import { pressChord, tellPlatform } from './keys.ts'
import type { Platform } from './keys.ts'

/**
 * Raising a layer in the 3D view, by real keys on "Layered system": bottom to top Data, Services and
 * Experience. A raise is a way of looking: the drawing, Undo and what is saved stay as they were.
 */

const EXAMPLE = 'sample=layered-system&mode=3d'
const [RAISE, LET_DOWN] = ['Alt+Shift+]', 'Alt+Shift+[']
const INTERFACES: ReadonlyArray<{ name: string; query: string; platform: Platform; says: string }> = [
  { name: 'the classic UI, with the keys of Windows', query: EXAMPLE, platform: 'windows', says: '.chrome-status__raised' },
  { name: 'the simple UI, with the keys of a Mac', query: `${EXAMPLE}&shell=lean`, platform: 'mac', says: '[data-testid="lean-chip-raised"] .lean-chip__words' },
]
const LAYERS = ['Data', 'Services', 'Experience'] as const
type LayerName = (typeof LAYERS)[number]

interface Stands {
  /** Where the middle of the layer's sheet is on the page, from the top, in px. */
  page: number
  /** How high the layer's sheet stands on the stage, in units of the drawing. */
  stage: number
}

/**
 * Where each layer stands, by its name: the middle of its sheet as the stage has drawn it, on the page and on
 * the stage. A layer's name is no measure of it: it faces the camera and keeps its size on the screen.
 */
const standing = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const { scene, camera, gl } = bridge.root
    const box = gl.domElement.getBoundingClientRect()
    const names: Record<string, string> = Object.fromEntries(useDoc.getState().doc.layers.map((l: { id: string; name: string }) => [l.id, l.name]))
    const found: Record<string, { page: number; stage: number }> = {}
    // oxlint-disable-next-line typescript/no-explicit-any
    scene.traverse((o: any) => {
      const fill = o.name === 'layer-sheet' && o.getObjectByName('sheet-fill')
      if (!fill) return
      for (let up = fill; up; up = up.parent) if (!up.visible) return
      const middle = fill.getWorldPosition(fill.position.clone())
      const stage = middle.y
      found[names[o.userData.layerId]] = { page: box.top + ((1 - middle.project(camera).y) / 2) * box.height, stage }
    })
    return found
  }) as Promise<Record<LayerName, Stands>>

/** How far each layer stands over where it stood: on the stage, and up the page. Null until every sheet is drawn. */
async function risen(page: Page, from: Record<LayerName, Stands>): Promise<Record<LayerName, Stands> | null> {
  const now = await standing(page)
  if (LAYERS.some((name) => now[name] === undefined)) return null
  return Object.fromEntries(LAYERS.map((name) => [name, { page: from[name].page - now[name].page, stage: now[name].stage - from[name].stage }])) as Record<LayerName, Stands>
}

/** Waits until the layer in hand stands that far over where it stood, and answers how far every layer stands. */
async function onceRisen(page: Page, from: Record<LayerName, Stands>, by: number): Promise<Record<LayerName, Stands>> {
  await expect.poll(async () => Math.round((await risen(page, from))?.Services.stage ?? Number.NaN), { message: `Services stands ${by} over where it stood` }).toBe(by)
  await viewAtRest(page)
  return (await risen(page, from))!
}

const state = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const { doc, past, dirty } = useDoc.getState()
    return { active: doc.layers.find((l: { id: string }) => l.id === useUI.getState().activeLayerId)?.name as string, undo: past.length as number, unsaved: dirty as boolean, spread: doc.settings.layerSpacing as number, drawing: JSON.stringify(doc) }
  })

/** Makes the layer of that name the active one with the keys that walk the stack. */
async function takeInHand(page: Page, name: LayerName): Promise<void> {
  for (let presses = 0; presses < LAYERS.length && (await state(page)).active !== name; presses++) {
    const at = LAYERS.indexOf((await state(page)).active as LayerName)
    await page.keyboard.press(at < LAYERS.indexOf(name) ? ']' : '[')
  }
  expect((await state(page)).active).toBe(name)
}

/** Where the three layers stand, once the stage has drawn their sheets and the view rests. */
async function sheetsAtRest(page: Page): Promise<Record<LayerName, Stands>> {
  await expect.poll(async () => Object.keys(await standing(page)).sort(), { message: 'the three sheets are on the stage' }).toEqual([...LAYERS].sort())
  await viewAtRest(page)
  return standing(page)
}

for (const { name, query, platform, says } of INTERFACES) {
  test(`the key raises the active layer and the layers above it by one step and lets them down again; nothing beneath moves, nothing is undone or saved, and the state is said while it holds (${name})`, async ({ page }) => {
    await tellPlatform(page, platform)
    const errors = await openApp(page, query)
    const start = await sheetsAtRest(page)
    await takeInHand(page, 'Services')
    const before = await state(page)
    const said = page.locator(says)
    await expect(said).toHaveCount(0)

    // One press: Services and Experience stand higher by one step, Data where it stood.
    await pressChord(page, RAISE, platform)
    const once = await onceRisen(page, start, before.spread)
    expect(once.Experience.stage, 'the layer above rides by the same distance').toBeCloseTo(once.Services.stage, 2)
    expect(once.Data.stage, 'the layer beneath stays').toBeCloseTo(0, 2)
    expect(Math.abs(once.Data.page), 'the lowest sheet stands where it stood on the page').toBeLessThanOrEqual(2)
    expect(once.Services.page, 'the sheet of the layer in hand is higher on the page').toBeGreaterThan(20)
    expect(once.Experience.page, 'the sheet above it is higher on the page').toBeGreaterThan(20)
    await expect(said).toHaveText(`Services raised ${before.spread}`)

    // Let down: every sheet where it stood, and nothing says raised.
    await pressChord(page, LET_DOWN, platform)
    const down = await onceRisen(page, start, 0)
    for (const layer of LAYERS) expect(Math.abs(down[layer].page), `${layer} is back on the page`).toBeLessThanOrEqual(2)
    await expect(said).toHaveCount(0)

    // Two presses and two lettings down end where they began.
    await pressChord(page, RAISE, platform)
    await pressChord(page, RAISE, platform)
    const twice = await onceRisen(page, start, 2 * before.spread)
    expect(twice.Experience.stage).toBeCloseTo(twice.Services.stage, 2)
    await expect(said).toHaveText(`Services raised ${2 * before.spread}`)
    await pressChord(page, LET_DOWN, platform)
    await pressChord(page, LET_DOWN, platform)
    const back = await onceRisen(page, start, 0)
    for (const layer of LAYERS) expect(Math.abs(back[layer].page), `${layer} is back on the page`).toBeLessThanOrEqual(2)
    await expect(said).toHaveCount(0)

    // Raised: no step of Undo, the unsaved mark as it was, the drawing to the letter; a reload puts every layer back.
    await pressChord(page, RAISE, platform)
    await onceRisen(page, start, before.spread)
    const raised = await state(page)
    expect([raised.undo, raised.unsaved, raised.drawing]).toEqual([before.undo, before.unsaved, before.drawing])
    await page.reload()
    await page.waitForFunction(() => !!window.__app?.bridge?.root)
    const reloaded = await sheetsAtRest(page)
    for (const layer of LAYERS) {
      expect(reloaded[layer].stage, `${layer} after a reload`).toBeCloseTo(start[layer].stage, 2)
      expect(Math.abs(reloaded[layer].page - start[layer].page), `${layer} on the page after a reload`).toBeLessThanOrEqual(2)
    }
    await expect(said).toHaveCount(0)
    expect(errors).toEqual([])
  })
}

test('the list of commands shows "Raise layer" grey with why on the bottom layer and in the flat view, and the key moves nothing there', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  const start = await sheetsAtRest(page)
  const row = page.locator('.palette__row[data-command="layer.raise"]')
  /** Types the command's name into the list of commands, reads its row and closes the list. */
  const listed = async (sentence: string) => {
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('Raise layer')
    await expect(row).toHaveAttribute('aria-disabled', 'true')
    await expect(row.locator('.palette__title')).toHaveText('Raise layer')
    await expect(row).toContainText(sentence)
    await page.keyboard.press('Escape')
    await expect(row).toHaveCount(0)
  }
  const unmoved = async () => {
    await pressChord(page, RAISE, 'windows')
    await viewAtRest(page)
    expect(await page.evaluate(() => Object.keys(window.__app.useDoc.getState().layerGaps()))).toEqual([])
    const now = await risen(page, start)
    for (const layer of LAYERS) expect(Math.abs(now![layer].stage), layer).toBeLessThan(0.01)
  }

  await takeInHand(page, 'Data')
  await listed('The bottom layer stays where it is. Raise a layer above it')
  await unmoved()

  await takeInHand(page, 'Services')
  await page.keyboard.press('2')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().viewMode)).toBe('2d')
  await listed('Switch to the 3D view first')
  await pressChord(page, RAISE, 'windows')
  expect(await page.evaluate(() => Object.keys(window.__app.useDoc.getState().layerGaps()))).toEqual([])
  expect(errors).toEqual([])
})

/** How far down the view cube keeps the top right corner of the stage (`CUBE_CORNER` of src/scene/stage/constants.ts, which a browser file cannot import). */
const CUBE_CORNER = { height: 120 }
/** The block at the top right of the stage stands this near the right edge of the stage, at the most. */
const MARGIN = 16
const PUT_ALL_BACK = 'Put all layers back'

const boxOf = async (part: Locator) => {
  const box = (await part.boundingBox())!
  return { left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height }
}
/** The layers with room of their own under them on the stage, by their ids. */
const raisedIds = (page: Page): Promise<string[]> => page.evaluate(() => Object.keys(window.__app.useDoc.getState().layerGaps()))
/** Waits until that many layers are raised and the view rests. */
async function raisedAtRest(page: Page, layers: number): Promise<void> {
  await expect.poll(async () => (await raisedIds(page)).length).toBe(layers)
  await viewAtRest(page)
}
const hiddenHere = (page: Page): Promise<string[]> => page.evaluate(() => window.__app.remote.currentViewState().hiddenHere)
const browserKeys = (page: Page) => page.evaluate(() => [...Object.keys(window.localStorage), ...Object.keys(window.sessionStorage)].sort())
/** The key of a command as the app registers it. */
const keyOf = (page: Page, id: string) => page.evaluate((command) => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((one) => one.id === command)!.keys![0], id)
/** Changes the view by the key of its command, and waits for it. */
async function toView(page: Page, mode: '2d' | '3d'): Promise<void> {
  await page.keyboard.press(await keyOf(page, `view.${mode}`))
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().viewMode)).toBe(mode)
}

for (const { name, query, platform, says } of INTERFACES) {
  test(`while a layer is raised and none is hidden one button at the top right of the stage says so; a press puts every layer back, the button is gone and nothing is undone or saved (${name})`, async ({ page }) => {
    await tellPlatform(page, platform)
    const errors = await openApp(page, query)
    const start = await sheetsAtRest(page)
    const block = page.locator('.layers-hidden')
    const button = block.getByRole('button')
    const said = page.locator(says)
    /** The block says what is raised as words, and its one button says what a press does. */
    const blockSays = async (raised: string, press: string) => {
      await expect(page.getByRole('group', { name: raised, exact: true })).toHaveText(`${raised}${press}`)
      await expect(button).toHaveText([press])
    }
    await expect(block).toHaveCount(0)
    await takeInHand(page, 'Services')
    const before = await state(page)

    // One layer raised: one button and no heading, whole inside the stage, at its right, under the corner of the view cube.
    await pressChord(page, RAISE, platform)
    await raisedAtRest(page, 1)
    await blockSays(`Services raised ${before.spread}`, PUT_IT_BACK)
    await expect(block.locator('.layers-hidden__heading')).toHaveCount(0)
    const [stage, box] = [await boxOf(page.locator('.scene-overlay')), await boxOf(block)]
    expect(box.left, 'whole inside the stage').toBeGreaterThanOrEqual(stage.left)
    expect(box.bottom, 'whole inside the stage').toBeLessThanOrEqual(stage.bottom)
    expect(stage.right - box.right, 'at the right of the stage').toBeGreaterThanOrEqual(0)
    expect(stage.right - box.right, 'at the right of the stage').toBeLessThanOrEqual(MARGIN)
    expect(box.top - stage.top, 'under the corner of the view cube').toBeGreaterThanOrEqual(CUBE_CORNER.height)

    // A second layer raised: the block says how many.
    await takeInHand(page, 'Experience')
    await pressChord(page, RAISE, platform)
    await raisedAtRest(page, 2)
    await blockSays('2 layers raised', PUT_THEM_BACK)
    const keys = await browserKeys(page)

    if (platform === 'windows') {
      // By keys: the chord that moves the keyboard to the next part of the window reaches the bars on the stage,
      // of which the block is one; Tab reaches the button from there; Enter presses it.
      const onButton = () => button.evaluate((one) => one === document.activeElement)
      const next = await keyOf(page, 'focus.next')
      let presses = 0
      for (; presses < 12 && !(await page.evaluate(() => document.activeElement?.closest('.app__overlay') != null)); presses++) {
        await pressChord(page, next, platform)
        await settled(page)
      }
      for (; presses < 60 && !(await onButton()); presses++) await page.keyboard.press('Tab')
      expect(await onButton(), `the keyboard is on the button after ${presses} presses`).toBe(true)
      await page.keyboard.press('Enter')
    } else {
      await button.click()
    }

    // Every layer is back where the drawing has it, and nothing says raised.
    await expect(block).toHaveCount(0)
    expect(await raisedIds(page)).toEqual([])
    await expect(said).toHaveCount(0)
    const back = await onceRisen(page, start, 0)
    for (const layer of LAYERS) expect(Math.abs(back[layer].page), `${layer} is back on the page`).toBeLessThanOrEqual(2)
    // After the press by keys the next key is the stage's own.
    if (platform === 'windows') expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
    const after = await state(page)
    expect([after.undo, after.unsaved, after.drawing]).toEqual([before.undo, before.unsaved, before.drawing])
    expect(await browserKeys(page)).toEqual(keys)

    // A raise again: the flat view shows no raise and no button, and the state is still said; the 3D view has the button again.
    await pressChord(page, RAISE, platform)
    await raisedAtRest(page, 1)
    const words = `Experience raised ${before.spread}`
    await blockSays(words, PUT_IT_BACK)
    await toView(page, '2d')
    await expect(block).toHaveCount(0)
    await expect(said).toHaveText(words)
    await toView(page, '3d')
    await blockSays(words, PUT_IT_BACK)
    expect(errors).toEqual([])
  })
}

test(`${PUT_ALL_BACK} in the list of commands lets every raised layer down and brings back a layer hidden here; it is grey with why while there is neither`, async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  const start = await sheetsAtRest(page)
  const row = page.locator('.palette__row[data-command="layer.putAllBack"]')
  const block = page.locator('.layers-hidden')
  /** Types the command's name into the list of commands and waits for its row. */
  const typed = async (greyed: boolean) => {
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type(PUT_ALL_BACK)
    await expect(row.locator('.palette__title')).toHaveText(PUT_ALL_BACK)
    if (greyed) await expect(row).toHaveAttribute('aria-disabled', 'true')
    else await expect(row).not.toHaveAttribute('aria-disabled', 'true')
  }

  await typed(true)
  await expect(row).toContainText('No layer is raised or hidden here')
  await page.keyboard.press('Escape')
  await expect(row).toHaveCount(0)

  // Services raised by one press, and Experience hidden as an agent hides it: the list, with the button that puts every layer back last.
  await takeInHand(page, 'Services')
  await pressChord(page, RAISE, 'windows')
  await raisedAtRest(page, 1)
  const experience = await page.evaluate(() => (window.__app.useDoc.getState().doc.layers as Array<{ id: string; name: string }>).find((l) => l.name === 'Experience')!.id)
  await page.evaluate((list) => window.__app.remote.applyUiActions(list), [{ type: 'focusLayers', hide: [experience] }])
  await expect.poll(() => hiddenHere(page)).toEqual([experience])
  await viewAtRest(page)
  await expect(page.getByRole('group', { name: HEADING })).toBeVisible()
  await expect(block.getByRole('button')).toHaveText(['Experience', PUT_ALL_BACK])

  await typed(false)
  await page.keyboard.press('Enter')
  await expect.poll(() => hiddenHere(page)).toEqual([])
  expect(await raisedIds(page)).toEqual([])
  // The layer that comes back glides to where the drawing has it, not to where the raise beneath had it.
  await page.waitForFunction(() => window.__app.layerMotion.active() === false)
  const back = await onceRisen(page, start, 0)
  for (const layer of LAYERS) expect(Math.abs(back[layer].stage), `${layer} stands on the stage where it stood`).toBeLessThan(0.01)
  await expect(block).toHaveCount(0)
  expect(errors).toEqual([])
})

/** Hides a layer in this window as an agent hides it, and answers its id. */
async function hideAsAnAgent(page: Page, name: LayerName): Promise<string> {
  const id = await page.evaluate((text) => (window.__app.useDoc.getState().doc.layers as Array<{ id: string; name: string }>).find((l) => l.name === text)!.id, name)
  await page.evaluate((list) => window.__app.remote.applyUiActions(list), [{ type: 'focusLayers', hide: [id] }])
  await expect.poll(() => hiddenHere(page)).toEqual([id])
  await viewAtRest(page)
  return id
}

for (const { name, query, platform, says } of INTERFACES) {
  test(`with a layer hidden here and a layer raised the list ends with ${PUT_ALL_BACK}; one press brings the hidden layer back and lets the raised one down, and nothing is undone or saved (${name})`, async ({ page }) => {
    await tellPlatform(page, platform)
    const errors = await openApp(page, query)
    const start = await sheetsAtRest(page)
    const block = page.locator('.layers-hidden')
    const buttons = block.getByRole('button')
    await takeInHand(page, 'Services')
    const before = await state(page)

    // Services raised and Experience hidden: the list keeps its heading and its row, and ends with one button more.
    await pressChord(page, RAISE, platform)
    await raisedAtRest(page, 1)
    await hideAsAnAgent(page, 'Experience')
    await expect(page.getByRole('group', { name: HEADING })).toBeVisible()
    await expect(buttons).toHaveText(['Experience', PUT_ALL_BACK])

    // The last raise let down by its key: the button goes and the list stays. Raised again: it is back.
    await pressChord(page, LET_DOWN, platform)
    await expect.poll(() => raisedIds(page)).toEqual([])
    await expect(buttons).toHaveText(['Experience'])
    await pressChord(page, RAISE, platform)
    await raisedAtRest(page, 1)
    await expect(buttons).toHaveText(['Experience', PUT_ALL_BACK])
    const keys = await browserKeys(page)

    if (platform === 'windows') {
      // By keys: the chord that moves the keyboard to the next part of the window reaches the bars on the stage;
      // Tab then walks the list, the row of the layer first; Enter presses the last button.
      const next = await keyOf(page, 'focus.next')
      const onList = () => page.evaluate(() => (document.activeElement?.closest('.layers-hidden') ? document.activeElement.textContent : null))
      let presses = 0
      for (; presses < 12 && !(await page.evaluate(() => document.activeElement?.closest('.app__overlay') != null)); presses++) {
        await pressChord(page, next, platform)
        await settled(page)
      }
      const walked: string[] = []
      for (; presses < 60 && walked.at(-1) !== PUT_ALL_BACK; presses++) {
        const at = await onList()
        if (at !== null && walked.at(-1) !== at) walked.push(at)
        if (at !== PUT_ALL_BACK) await page.keyboard.press('Tab')
      }
      expect(walked, `the keyboard walks the list after ${presses} presses`).toEqual(['Experience', PUT_ALL_BACK])
      await page.keyboard.press('Enter')
    } else {
      await buttons.last().click()
    }

    // No layer is hidden here and none has room; once the layer that comes back has landed, every layer stands where it stood.
    await expect.poll(() => hiddenHere(page)).toEqual([])
    expect(await raisedIds(page)).toEqual([])
    await page.waitForFunction(() => window.__app.layerMotion.active() === false)
    const back = await onceRisen(page, start, 0)
    for (const layer of LAYERS) expect(Math.abs(back[layer].stage), `${layer} stands on the stage where it stood`).toBeLessThan(0.01)
    await expect(block).toHaveCount(0)
    await expect(page.locator(says)).toHaveCount(0)
    // After the press by keys the next key is the stage's own.
    if (platform === 'windows') expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
    const after = await state(page)
    expect([after.undo, after.unsaved, after.drawing]).toEqual([before.undo, before.unsaved, before.drawing])
    expect(await browserKeys(page)).toEqual(keys)
    expect(errors).toEqual([])
  })
}

/** Where the camera stands and what it looks at: six numbers. */
const pose = (page: Page): Promise<number[]> =>
  page.evaluate(() => {
    const { position, target } = window.__app.bridge.camera.getPose()
    return [...position, ...target]
  })

/** To the flat view and back by the keys of the two views, each read once the view rests. */
async function flatViewAndBack(page: Page): Promise<void> {
  await toView(page, '2d')
  await viewAtRest(page)
  await toView(page, '3d')
  await viewAtRest(page)
}

test('with a layer raised the flat view and back leaves the 3D view where it stood, and the button puts every layer back where it stood on the page', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  const start = await sheetsAtRest(page)
  const opened = await pose(page)
  /** The camera stands where it stood at the opening, to a hundredth of a unit of the drawing. */
  const standsAsOpened = async (when: string) => (await pose(page)).forEach((value, i) => expect(Math.abs(value - opened[i]), `number ${i} of the pose ${when}`).toBeLessThanOrEqual(0.01))

  await flatViewAndBack(page)
  await standsAsOpened('after the flat view and back with no layer raised')

  await takeInHand(page, 'Services')
  await pressChord(page, RAISE, 'windows')
  await raisedAtRest(page, 1)
  await standsAsOpened('after a raise')

  await flatViewAndBack(page)
  await standsAsOpened('after the flat view and back with a layer raised')

  await page.locator('.layers-hidden').getByRole('button', { name: PUT_IT_BACK }).click()
  const back = await onceRisen(page, start, 0)
  for (const layer of LAYERS) expect(Math.abs(back[layer].page), `${layer} is back on the page`).toBeLessThanOrEqual(2)
  expect(errors).toEqual([])
})
