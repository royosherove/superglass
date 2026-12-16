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

/* --------------------------------------------------------------------------------- a drag of a layer's name */

/** How near the middle of a sheet stays to the travel of the pointer, in px: a sheet seen in perspective, with the name at its edge. */
const FOLLOWS = 8
const WHILE_DRAGGED = 'Drag up or down to raise the layer with the layers above it. Esc puts it back.'
/** The Spread that such a drag opens where the layers lie together: the least at which room under a layer shows in full. */
const ROOM_FULL_FROM = 80
const SPREAD_OPENED = `Spread is now ${ROOM_FULL_FROM} so that the layer has room to rise. Undo puts it back.`

/** Where the middle of each layer's name is on the page, by the layer's name, as the stage draws it. */
const names = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const { scene, camera, gl } = bridge.root
    const box = gl.domElement.getBoundingClientRect()
    const layers: Record<string, string> = Object.fromEntries(useDoc.getState().doc.layers.map((l: { id: string; name: string }) => [l.id, l.name]))
    const found: Record<string, { x: number; y: number }> = {}
    // oxlint-disable-next-line typescript/no-explicit-any
    scene.traverse((o: any) => {
      if (o.name !== 'sheet-tab') return
      for (let up = o; up; up = up.parent) if (!up.visible) return
      o.updateWorldMatrix(true, false)
      const p = o.position.clone().set(o.userData.width / 2, o.userData.height / 2, 0).applyMatrix4(o.matrixWorld).project(camera)
      found[layers[o.userData.layerId]] = { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
    })
    return found
  }) as Promise<Record<LayerName, { x: number; y: number }>>

/** The middle of a layer's name, once the stage has drawn it and the view rests. */
async function nameAtRest(page: Page, layer: LayerName): Promise<{ x: number; y: number }> {
  await expect.poll(async () => (await names(page))[layer] !== undefined, { message: `the name of ${layer} is on the stage` }).toBe(true)
  await viewAtRest(page)
  return (await names(page))[layer]
}

/** Presses the name of a layer and takes the pointer that many px up the page; the button stays down. */
async function pressAndDrag(page: Page, layer: LayerName, up: number): Promise<{ x: number; y: number }> {
  const at = await nameAtRest(page, layer)
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await page.mouse.move(at.x, at.y - up, { steps: 5 })
  return at
}

for (const { name, query, platform, says } of INTERFACES) {
  test(`a drag of a layer's name raises that layer and the layers above it as far as the pointer goes, down again no lower than where the drawing has it; nothing beneath moves, nothing is undone or saved, and Escape puts the layer back (${name})`, async ({ page }) => {
    await tellPlatform(page, platform)
    const errors = await openApp(page, query)
    const start = await sheetsAtRest(page)
    const before = await state(page)
    const said = page.locator(says)
    /** The sheet of Services stands that many px up the page from where it stood. */
    const servicesUp = (px: number) =>
      expect.poll(async () => Math.abs(((await risen(page, start))?.Services.page ?? Number.NaN) - px), { message: `Services is ${px} px up the page` }).toBeLessThanOrEqual(FOLLOWS)

    // Up in ten moves: at the middle and at the end the sheet is up the page by the travel of the pointer.
    const at = await pressAndDrag(page, 'Services', 60)
    await servicesUp(60)
    await expect(page.getByText(WHILE_DRAGGED).first()).toBeVisible()
    await page.mouse.move(at.x, at.y - 120, { steps: 5 })
    await servicesUp(120)
    const up = (await risen(page, start))!
    expect(up.Experience.stage, 'the layer above rides by the same distance').toBeCloseTo(up.Services.stage, 2)
    expect(up.Data.stage, 'the layer beneath stays').toBeCloseTo(0, 2)
    expect(Math.abs(up.Data.page), 'the lowest sheet stands where it stood on the page').toBeLessThanOrEqual(2)

    // Down past the outset: every sheet where the drawing has it, and no lower.
    await page.mouse.move(at.x, at.y + 80, { steps: 5 })
    await servicesUp(0)
    const down = (await risen(page, start))!
    expect([Math.abs(down.Data.stage) < 0.01, Math.abs(down.Experience.stage) < 0.01, down.Services.page < 0 && down.Services.page >= -(GIVES_MOST + SHEET_SHOWS_MORE), await raisedIds(page)], 'Data and Experience stand where the drawing has them, the sheet of Services gives under the pointer and no further, and no layer has room').toEqual([true, true, true, []])

    // Up again and let go: raised as after the keys, with no step of Undo, no unsaved mark and the drawing to the letter.
    await page.mouse.move(at.x, at.y - 120, { steps: 5 })
    await servicesUp(120)
    await page.mouse.up()
    await viewAtRest(page)
    const raised = await state(page)
    expect([raised.active, raised.undo, raised.unsaved, raised.drawing]).toEqual(['Services', before.undo, before.unsaved, before.drawing])
    const room = await page.evaluate(() => Math.round(Object.values(window.__app.useDoc.getState().layerGaps() as Record<string, number>)[0]))
    await expect(said).toHaveText(`Services raised ${room}`)
    await expect(page.getByText(WHILE_DRAGGED)).toHaveCount(0)

    // Escape while the button is down puts the layer back where it stood at the press.
    const stood = (await risen(page, start))!.Services.stage
    await pressAndDrag(page, 'Services', 60)
    await expect.poll(async () => (await risen(page, start))!.Services.stage, { message: 'the layer follows the second drag' }).toBeGreaterThan(stood + 20)
    await page.keyboard.press('Escape')
    await expect.poll(async () => Math.abs((await risen(page, start))!.Services.stage - stood), { message: 'Escape puts the layer back' }).toBeLessThan(0.01)
    await page.mouse.up()
    const put = await state(page)
    expect([put.undo, put.unsaved, put.drawing]).toEqual([before.undo, before.unsaved, before.drawing])
    await expect(said).toHaveText(`Services raised ${room}`)
    expect(errors).toEqual([])
  })
}

test("with Spread at 0 a drag of a layer's name spreads the layers apart and the layer follows the pointer; Undo brings the layers together again, and Escape in the drag leaves the drawing as it was", async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  await sheetsAtRest(page)
  // How the layers came to lie together is not this case's: the store lays them so.
  await page.evaluate(() => window.__app.useDoc.getState().updateSettings({ layerSpacing: 0 }))
  const together = await sheetsAtRest(page)
  const before = await state(page)
  expect(before.spread).toBe(0)
  const spreadIs = (spread: number) => expect.poll(async () => (await state(page)).spread, { message: `Spread is ${spread}` }).toBe(spread)

  // Escape in the drag: the layers lie together again, with no step of Undo and no room left.
  await pressAndDrag(page, 'Services', 60)
  await spreadIs(ROOM_FULL_FROM)
  await page.keyboard.press('Escape')
  await spreadIs(0)
  await page.mouse.up()
  const put = await state(page)
  expect([put.undo, put.unsaved, put.drawing, await raisedIds(page)]).toEqual([before.undo, before.unsaved, before.drawing, []])
  await expect(page.locator('.chrome-toast', { hasText: SPREAD_OPENED })).toHaveCount(0)

  // The drag: the three sheets stand apart as it begins, and the layer follows the pointer from there.
  const at = await pressAndDrag(page, 'Services', 12)
  await spreadIs(ROOM_FULL_FROM)
  await expect
    .poll(
      async () => {
        const now = await standing(page)
        return now.Data.page - now.Services.page > 10 && now.Services.page - now.Experience.page > 10
      },
      { message: 'the three sheets stand apart on the page' },
    )
    .toBe(true)
  await page.mouse.move(at.x, at.y - 120, { steps: 5 })
  // Services is the ground layer of this example: the opening leaves its sheet where it lay, so its rise is the travel of the pointer.
  await expect.poll(async () => Math.abs(together.Services.page - (await standing(page)).Services.page - 120), { message: 'Services is 120 px up the page' }).toBeLessThanOrEqual(FOLLOWS)
  await page.mouse.up()
  await expect(page.locator('.chrome-toast', { hasText: SPREAD_OPENED })).toBeVisible()
  const after = await state(page)
  expect([after.spread, after.undo, after.unsaved]).toEqual([ROOM_FULL_FROM, before.undo + 1, true])
  const putBack = page.locator('.layers-hidden').getByRole('button', { name: PUT_IT_BACK })
  await expect(putBack).toBeVisible()

  // Undo is that one step and puts the whole drag back: the layers lie together again, no layer is raised and nothing says that one is.
  await page.keyboard.press('ControlOrMeta+z')
  await spreadIs(0)
  expect((await state(page)).undo).toBe(before.undo)
  await expect(putBack).toHaveCount(0)
  await expect(page.getByText(SPREAD_OPENED)).toHaveCount(0)
  expect(await raisedIds(page)).toEqual([])
  expect(errors).toEqual([])
})

test("a click on a layer's name, a press that is held and the other button do what they did, the lowest layer does not rise, and from above a drag moves nothing and says why once", async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  const start = await sheetsAtRest(page)
  const unmoved = async (when: string) => {
    expect(await raisedIds(page), `no room ${when}`).toEqual([])
    const now = (await risen(page, start))!
    for (const layer of LAYERS) expect(Math.abs(now[layer].stage), `${layer} ${when}`).toBeLessThan(0.01)
  }
  const ui = () => page.evaluate(() => (({ layerCutHeldId, gesture }) => ({ held: layerCutHeldId as string | null, gesture: gesture as string | null }))(window.__app.useUI.getState()))

  // A click takes the layer in hand.
  const top = await nameAtRest(page, 'Experience')
  await page.mouse.click(top.x, top.y)
  await expect.poll(async () => (await state(page)).active).toBe('Experience')
  await unmoved('after a click')

  // A press that is held shows the layer and the ones beneath it; moved after that, it is still the hold.
  const mid = await nameAtRest(page, 'Services')
  await page.mouse.move(mid.x, mid.y)
  await page.mouse.down()
  await expect.poll(async () => (await ui()).held, { message: 'the press became a hold' }).not.toBeNull()
  await page.mouse.move(mid.x, mid.y - 60, { steps: 5 })
  expect((await ui()).gesture).toBeNull()
  expect(await raisedIds(page), 'no room while a held press moves').toEqual([])
  await page.mouse.up()
  await expect.poll(async () => (await ui()).held).toBeNull()
  await unmoved('after a held press that moved')

  // The other button opens the menu of the layer.
  // The name must know of the pointer first, and the button is held as long as a hand holds it.
  const again = await nameAtRest(page, 'Services')
  await page.mouse.move(again.x - 4, again.y, { steps: 3 })
  await page.mouse.move(again.x, again.y, { steps: 2 })
  await page.waitForTimeout(200)
  await page.mouse.down({ button: 'right' })
  await page.waitForTimeout(90)
  await page.mouse.up({ button: 'right' })
  const menu = page.getByRole('menu', { name: 'Layer menu' })
  await expect(menu.getByRole('menuitem').first()).toContainText('Hide this layer')
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)

  // The lowest layer does not rise, and says why.
  await pressAndDrag(page, 'Data', 100)
  await expect(page.locator('.chrome-toast', { hasText: 'The bottom layer stays where it is. Raise a layer above it' })).toHaveCount(1)
  await page.mouse.up()
  await unmoved('after a drag of the lowest name')

  // From above no travel on the page is a height: nothing moves, and one sentence says why, once.
  for (let step = 0; step < 6; step++) await page.keyboard.press('Alt+Shift+ArrowUp')
  const fromAbove = page.locator('.chrome-toast', { hasText: 'From above a drag cannot raise a layer. Tilt the view, or press' })
  for (const _drag of [1, 2]) {
    await pressAndDrag(page, 'Services', 100)
    await page.mouse.up()
    await expect(fromAbove).toHaveCount(1)
  }
  expect(await raisedIds(page), 'no room after a drag from above').toEqual([])
  expect(errors).toEqual([])
})

test('with Spread at 0 the key of Raise layer spreads the layers apart and raises the layer in hand by one step with the layers above it; more presses open nothing more; Undo brings the layers together again and lets the layer down', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  await sheetsAtRest(page)
  // How the layers came to lie together is not this case's: the store lays them so.
  await page.evaluate(() => window.__app.useDoc.getState().updateSettings({ layerSpacing: 0 }))
  const together = await sheetsAtRest(page)
  await takeInHand(page, 'Services')
  const before = await state(page)
  expect(before.spread).toBe(0)
  const opened = page.locator('.chrome-toast', { hasText: SPREAD_OPENED })

  // One press: the three sheets stand apart, Services one step over where it lay and Experience over it. The sentence stands once.
  await pressChord(page, RAISE, 'windows')
  await expect(opened).toHaveCount(1)
  const once = await onceRisen(page, together, ROOM_FULL_FROM)
  const now = await standing(page)
  expect(now.Data.page - now.Services.page, 'Data stands under Services on the page').toBeGreaterThan(10)
  expect(now.Services.page - now.Experience.page, 'Experience stands over Services on the page').toBeGreaterThan(10)
  expect(once.Data.stage, 'the opening takes the layer under the ground layer down').toBeCloseTo(-ROOM_FULL_FROM, 2)
  expect(once.Experience.stage - once.Services.stage, 'the layer above rides over it').toBeGreaterThanOrEqual(ROOM_FULL_FROM - 0.01)
  const first = await state(page)
  expect([first.spread, first.undo, first.unsaved]).toEqual([ROOM_FULL_FROM, before.undo + 1, true])

  // Two presses more raise the layer by two steps more and open nothing: still that one step of Undo.
  await pressChord(page, RAISE, 'windows')
  await pressChord(page, RAISE, 'windows')
  const thrice = await onceRisen(page, together, 3 * ROOM_FULL_FROM)
  expect(thrice.Experience.stage - once.Experience.stage, 'the layer above rides by the same distance').toBeCloseTo(2 * ROOM_FULL_FROM, 2)
  expect(thrice.Data.stage, 'the layer beneath stays').toBeCloseTo(once.Data.stage, 2)
  const third = await state(page)
  expect([third.spread, third.undo]).toEqual([ROOM_FULL_FROM, before.undo + 1])

  // Undo is that one step and puts all of it back: the layers lie together, no layer is raised and nothing says that one is.
  await page.keyboard.press('ControlOrMeta+z')
  const back = await onceRisen(page, together, 0)
  for (const layer of LAYERS) expect(Math.abs(back[layer].stage), `${layer} stands where it stood`).toBeLessThan(0.01)
  const undone = await state(page)
  expect([undone.spread, undone.undo, await raisedIds(page)]).toEqual([0, before.undo, []])
  await expect(page.locator('.layers-hidden')).toHaveCount(0)
  await expect(page.locator('.chrome-status__raised')).toHaveCount(0)
  await expect(page.locator('.chrome-toast')).toHaveCount(0)
  expect(errors).toEqual([])
})

for (const { name, query, platform, says } of INTERFACES) {
  test(`while the layers lie together nothing says that a layer is raised, and it is said again when they are spread apart (${name})`, async ({ page }) => {
    await tellPlatform(page, platform)
    const errors = await openApp(page, query)
    await sheetsAtRest(page)
    await takeInHand(page, 'Services')
    const before = await state(page)
    const said = page.locator(says)
    const block = page.locator('.layers-hidden')
    const letDown = page.locator('.palette__row[data-command="layer.letDown"]')
    const raised = `Services raised ${before.spread}`
    const blockSaysRaised = () => expect(page.getByRole('group', { name: raised, exact: true })).toBeVisible()
    await pressChord(page, RAISE, platform)
    await raisedAtRest(page, 1)
    await expect(said).toHaveText(raised)
    await blockSaysRaised()

    // "Bring layers closer" until the layers lie together: the room is kept and nothing says it.
    const closer = await keyOf(page, 'layer.spreadLess')
    for (let presses = 0; presses < 20 && (await state(page)).spread > 0; presses++) await pressChord(page, closer, platform)
    expect((await state(page)).spread).toBe(0)
    await viewAtRest(page)
    expect(await raisedIds(page)).toHaveLength(1)
    await expect(said).toHaveCount(0)
    await expect(block).toHaveCount(0)
    await pressChord(page, 'Mod+K', platform)
    await page.keyboard.type('Let layer down')
    await expect(letDown).toHaveAttribute('aria-disabled', 'true')
    await expect(letDown).toContainText('This layer is not raised')
    await page.keyboard.press('Escape')

    // One step of "Spread layers apart": the layer stands raised as it was, and everything says so again.
    await pressChord(page, await keyOf(page, 'layer.spreadMore'), platform)
    await expect.poll(async () => (await state(page)).spread).toBeGreaterThan(0)
    await viewAtRest(page)
    await expect(said).toHaveText(raised)
    await blockSaysRaised()
    expect(errors).toEqual([])
  })
}

/* ------------------------------------------------------------- the name of a dragged layer stays at the pointer */

/** How near the middle of a dragged name stays to the pointer, across the page and up and down it, in px. */
const AT_THE_POINTER = 6

/** How far the middle of a layer's name is from the pointer, `up` px up the page from the press at `at`: across the page or up and down it, whichever is more. */
async function fromThePointer(page: Page, layer: LayerName, at: { x: number; y: number }, up: number): Promise<number> {
  const now = (await names(page))[layer]
  return Math.round(Math.max(Math.abs(now.x - at.x), Math.abs(now.y - (at.y - up))))
}

for (const { name, query, platform } of INTERFACES) {
  test(`through a drag of a layer's name the name stays under the pointer, 100 px and 300 px up the page, and Escape puts it back where it was pressed (${name})`, async ({ page }) => {
    await tellPlatform(page, platform)
    // On a stage this small 300 px up the page takes the corner of the sheet out of the picture: there a name that is not dragged slides along its edge.
    await page.setViewportSize({ width: 1280, height: 800 })
    const errors = await openApp(page, query)
    await sheetsAtRest(page)
    const above = await nameAtRest(page, 'Experience')

    const at = await pressAndDrag(page, 'Services', 100)
    await expect.poll(() => fromThePointer(page, 'Services', at, 100), { message: 'the name is under the pointer 100 px up the page' }).toBeLessThanOrEqual(AT_THE_POINTER)
    await page.mouse.move(at.x, at.y - 300, { steps: 5 })
    await expect.poll(() => fromThePointer(page, 'Services', at, 300), { message: 'the name is under the pointer 300 px up the page' }).toBeLessThanOrEqual(AT_THE_POINTER)
    await expect.poll(async () => above.y - (await names(page)).Experience.y, { message: 'the name of the layer above has gone up with its own sheet' }).toBeGreaterThan(200)

    await page.keyboard.press('Escape')
    await expect.poll(() => fromThePointer(page, 'Services', at, 0), { message: 'after Escape the name is where it was pressed' }).toBeLessThanOrEqual(2)
    await page.mouse.up()
    expect(errors).toEqual([])
  })
}

test('with Spread at 0 the name of the dragged layer stays under the pointer as the layers spread apart, and after Escape it stands in its column where it was pressed', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  await sheetsAtRest(page)
  // How the layers came to lie together is not this case's: the store lays them so.
  await page.evaluate(() => window.__app.useDoc.getState().updateSettings({ layerSpacing: 0 }))
  await sheetsAtRest(page)
  const spreadIs = (spread: number) => expect.poll(async () => (await state(page)).spread, { message: `Spread is ${spread}` }).toBe(spread)

  // Services is the ground layer of this example: the opening leaves its sheet where it lay, and its name with it.
  const at = await pressAndDrag(page, 'Services', 12)
  await spreadIs(ROOM_FULL_FROM)
  await expect.poll(() => fromThePointer(page, 'Services', at, 12), { message: 'the name is under the pointer as the layers spread apart' }).toBeLessThanOrEqual(AT_THE_POINTER)
  await page.mouse.move(at.x, at.y - 100, { steps: 5 })
  await expect.poll(() => fromThePointer(page, 'Services', at, 100), { message: 'the name is under the pointer 100 px up the page' }).toBeLessThanOrEqual(AT_THE_POINTER)

  await page.keyboard.press('Escape')
  await spreadIs(0)
  await expect.poll(() => fromThePointer(page, 'Services', at, 0), { message: 'after Escape the name stands in its column where it was pressed' }).toBeLessThanOrEqual(2)
  await page.mouse.up()
  expect(errors).toEqual([])
})

test('with Spread at 0 a layer over the ground layer waits where the spreading put it until the pointer has gone as far, and follows the pointer from there', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  await sheetsAtRest(page)
  // How the layers came to lie together is not this case's: the store lays them so.
  await page.evaluate(() => window.__app.useDoc.getState().updateSettings({ layerSpacing: 0 }))
  const together = await sheetsAtRest(page)
  const spreadIs = (spread: number) => expect.poll(async () => (await state(page)).spread, { message: `Spread is ${spread}` }).toBe(spread)
  /** How far the sheet of Experience stands up the page from where it lay at the press, in px. */
  const up = async () => together.Experience.page - (await standing(page)).Experience.page
  const isUp = (px: number, within: number, message: string) => expect.poll(async () => Math.abs((await up()) - px), { message }).toBeLessThanOrEqual(within)

  // Experience stands over the ground layer: the spreading itself lifts its sheet, further than the pointer has gone.
  const at = await pressAndDrag(page, 'Experience', 12)
  await spreadIs(ROOM_FULL_FROM)
  await expect.poll(up, { message: 'the spreading has lifted the sheet further than the pointer has gone' }).toBeGreaterThan(12 + FOLLOWS)
  await viewAtRest(page)
  const lifted = await up()

  // The sheet waits there while the pointer comes after it: most of the way, and still short of it.
  const short = Math.round(lifted * 0.7)
  await page.mouse.move(at.x, at.y - short, { steps: 5 })
  await isUp(lifted, 2, `with the pointer ${short} px up the sheet stands where the spreading put it`)

  // From there on the sheet follows the pointer: it stands over where the spreading put it, and its name, which rides at
  // its height, is at the pointer. The middle of the sheet is no measure of that: it lies further from the camera.
  for (const px of [100, 160]) {
    await page.mouse.move(at.x, at.y - px, { steps: 5 })
    await expect.poll(() => fromThePointer(page, 'Experience', at, px), { message: `the name is at the pointer ${px} px up the page` }).toBeLessThanOrEqual(FOLLOWS)
    await expect.poll(async () => Math.round(Math.abs((await names(page)).Experience.x - at.x)), { message: `the name is under the pointer across the page, ${px} px up` }).toBeLessThanOrEqual(AT_THE_POINTER)
    expect(await up(), `the sheet has gone on up, ${px} px up the page`).toBeGreaterThan(lifted + (px - lifted) / 2)
  }

  await page.keyboard.press('Escape')
  await spreadIs(0)
  await isUp(0, 2, 'after Escape the sheet lies where it lay')
  await page.mouse.up()
  expect(errors).toEqual([])
})

/* ------------------------------------------------------------------- the card at the hand while a name is dragged */

/** Half the height of a layer's name on the page, in px: a name keeps its size on the screen. */
const NAME_HALF = 13
/** How far from the pointer the nearest point of the card may be, in px. */
const WITHIN_REACH = 48

/** How the card lies on the page: whole on the stage, beside the pointer (within reach of it and never under it), and clear of the name of the dragged layer from top to bottom. */
async function cardLies(page: Page, card: Locator, pointer: { x: number; y: number }, layer: LayerName): Promise<{ whole: boolean; besideThePointer: boolean; clearOfTheName: boolean }> {
  await viewAtRest(page)
  const [box, stage, name] = [(await card.boundingBox())!, (await page.getByTestId('stage').boundingBox())!, (await names(page))[layer]]
  const [right, bottom] = [box.x + box.width, box.y + box.height]
  const fromThePointer = Math.hypot(Math.max(box.x - pointer.x, 0, pointer.x - right), Math.max(box.y - pointer.y, 0, pointer.y - bottom))
  return {
    whole: box.x >= stage.x && box.y >= stage.y && right <= stage.x + stage.width && bottom <= stage.y + stage.height,
    besideThePointer: fromThePointer > 0 && fromThePointer <= WITHIN_REACH,
    clearOfTheName: bottom <= name.y - NAME_HALF || box.y >= name.y + NAME_HALF,
  }
}

for (const { name, query, platform, says } of INTERFACES) {
  test(`while a layer is dragged by its name a card beside the pointer says the layer and how far it is raised, to the number that the status bar or the chip says; a layer over a raised layer says which layer it rests on; the card is whole on the stage, not under the pointer and not on the name, and it is gone at the letting go and after Escape (${name})`, async ({ page }) => {
    await tellPlatform(page, platform)
    const errors = await openApp(page, query)
    await sheetsAtRest(page)
    const said = page.locator(says)
    const raisedCard = page.getByText(/^“Services” raised \d+$/)
    const beside = { whole: true, besideThePointer: true, clearOfTheName: true }

    // 100 px up: the card names the layer and says the number of the bar or the chip.
    const at = await pressAndDrag(page, 'Services', 100)
    await expect(raisedCard).toBeVisible()
    await viewAtRest(page)
    const words = (await raisedCard.textContent())!
    await expect(said).toHaveText(words.replace(/[“”]/g, ''))
    expect(await cardLies(page, raisedCard, { x: at.x, y: at.y - 100 }, 'Services')).toEqual(beside)

    // Across the page the card stays beside the pointer.
    await page.mouse.move(at.x + 60, at.y - 100, { steps: 5 })
    await expect(raisedCard).toBeVisible()
    expect(await cardLies(page, raisedCard, { x: at.x + 60, y: at.y - 100 }, 'Services')).toEqual(beside)

    // Let go: no card, and the layer stays raised.
    await page.mouse.up()
    await expect(raisedCard).toHaveCount(0)
    await expect(said).toContainText('Services raised')

    // The layer above has no room of its own: dragged down it stops at once, and the card says what holds it up.
    const restsCard = page.getByText('“Experience” rests on “Services”', { exact: true })
    const above = await pressAndDrag(page, 'Experience', -60)
    await expect(restsCard).toBeVisible()
    expect(await cardLies(page, restsCard, { x: above.x, y: above.y + 60 }, 'Experience')).toEqual(beside)

    await page.keyboard.press('Escape')
    await expect(restsCard).toHaveCount(0)
    await page.mouse.up()
    expect(errors).toEqual([])
  })
}

/* ------------------------------------------------------------------- a name that is let go at the top of the stage */

/** What the card says while the name of Services is held at the top of the stage: that layer and the one layer above it. */
const LET_GO_HIDES = 'Let go to hide “Services” and the layer above it'
/** How far under the top edge of the stage the pointer is taken, in px: well inside the band where a letting go hides. */
const UNDER_THE_EDGE = 20

const messages = (page: Page): Promise<string[]> => page.evaluate(() => (window.__app.useUI.getState() as unknown as { toasts: Array<{ message: string }> }).toasts.map((toast) => toast.message))

for (const { name, query, platform } of INTERFACES) {
  test(`a layer dragged by its name to the top of the stage and let go there is hidden here with the layer above it: the card says so before the letting go, each of the two has its row in the list Layers hidden here and comes back alone, and the drawing, the steps of Undo and what the browser keeps are as they were; taken down again before the letting go, or put back by Escape, nothing is hidden (${name})`, async ({ page }) => {
    await tellPlatform(page, platform)
    const errors = await openApp(page, query)
    const stood = await sheetsAtRest(page)
    const [before, kept] = [await state(page), await browserKeys(page)]
    const ids: Record<string, string> = await page.evaluate(() => Object.fromEntries(window.__app.useDoc.getState().doc.layers.map((l: { id: string; name: string }) => [l.name, l.id])))
    const edge = await page.evaluate(() => window.__app.bridge.root.gl.domElement.getBoundingClientRect().top as number)
    const hides = page.getByText(LET_GO_HIDES, { exact: true })
    const raised = page.getByText(/^“Services” raised \d+$/)
    const list = page.locator('.layers-hidden')
    const rows = list.locator('.layers-hidden__row')
    const at = await nameAtRest(page, 'Services')
    const toTheTop = () => page.mouse.move(at.x, edge + UNDER_THE_EDGE, { steps: 8 })

    // At the top the card says what a letting go will hide.
    await page.mouse.move(at.x, at.y)
    await page.mouse.down()
    await toTheTop()
    await expect(hides).toBeVisible()

    // Taken down again out of the band it says the height again.
    await page.mouse.move(at.x, edge + UNDER_THE_EDGE + 100, { steps: 4 })
    await expect(raised).toBeVisible()
    await expect(hides).toHaveCount(0)

    // Up again and Escape: nothing is hidden and the name is where it was pressed.
    await toTheTop()
    await expect(hides).toBeVisible()
    await page.keyboard.press('Escape')
    await expect.poll(() => fromThePointer(page, 'Services', at, 0), { message: 'after Escape the name is where it was pressed' }).toBeLessThanOrEqual(2)
    await page.mouse.up()
    await expect(hides).toHaveCount(0)
    expect(await hiddenHere(page)).toEqual([])

    // Let go at the top: the layer and the layer above it are hidden here, and nothing else has changed.
    await page.mouse.move(at.x, at.y)
    await page.mouse.down()
    await toTheTop()
    await expect(hides).toBeVisible()
    await page.mouse.up()
    await expect.poll(() => hiddenHere(page), { message: 'Services and Experience are hidden here' }).toEqual([ids.Services, ids.Experience])
    await expect(page.getByRole('group', { name: HEADING })).toBeVisible()
    await expect(rows).toHaveText(['Experience', 'Services'])
    await expect(hides).toHaveCount(0)
    expect(await raisedIds(page)).toEqual([])
    expect(await messages(page)).toEqual([])
    expect(await state(page)).toEqual({ ...before, active: 'Data' })
    expect(await browserKeys(page)).toEqual(kept)

    // Each row brings its layer back alone, to where the drawing has it.
    await rows.filter({ hasText: 'Services' }).click()
    await expect.poll(() => hiddenHere(page), { message: 'Experience alone is hidden here' }).toEqual([ids.Experience])
    await expect.poll(async () => Math.round((await standing(page)).Services?.stage ?? Number.NaN), { message: 'Services stands where the drawing has it' }).toBe(Math.round(stood.Services.stage))
    await viewAtRest(page)
    expect(Math.round((await standing(page)).Services.stage)).toBe(Math.round(stood.Services.stage))
    await rows.filter({ hasText: 'Experience' }).click()
    await expect(list).toHaveCount(0)
    expect(await hiddenHere(page)).toEqual([])
    expect(errors).toEqual([])
  })
}

/** How far the sheet of a layer gives under the pointer at the most, in px of the page, read at its name. */
const GIVES_MOST = 6
/** The middle of a sheet is nearer the camera than its name, so the same give shows there as up to a px more. */
const SHEET_SHOWS_MORE = 1
/** How finely a place on the page is read, in px. */
const READ_TO = 0.25

test('pulled lower than it can go a layer gives a little under the pointer and no more, at its place in the drawing and over a raised layer, and it is back where the pointer comes back and at the letting go; with less motion asked it does not give', async ({ page }) => {
  const { query, platform } = INTERFACES[0]
  await tellPlatform(page, platform)
  const errors = await openApp(page, query)
  const start = await sheetsAtRest(page)
  /** How far the name of a layer stands under where it was pressed, in px of the page. */
  const under = async (layer: LayerName, at: { y: number }) => (await names(page))[layer].y - at.y
  /** Waits until the name gives, or until it does not, and answers how far it stands under where it was pressed once the view rests. */
  const onceItGives = async (layer: LayerName, at: { y: number }, gives: boolean) => {
    await expect.poll(async () => (await under(layer, at)) > READ_TO, { message: `the name of ${layer} ${gives ? 'gives' : 'is back where it was pressed'}` }).toBe(gives)
    await viewAtRest(page)
    return under(layer, at)
  }
  const pullDown = (at: { x: number; y: number }) => page.mouse.move(at.x, at.y + 100, { steps: 5 })

  // At its place in the drawing: the name comes a little after the pointer, and nothing else moves.
  const at = await pressAndDrag(page, 'Services', -100)
  expect(await onceItGives('Services', at, true), 'no further than the most').toBeLessThanOrEqual(GIVES_MOST + READ_TO)
  const pulled = (await risen(page, start))!
  expect([Math.abs(pulled.Data.stage) < 0.01, Math.abs(pulled.Experience.stage) < 0.01, await raisedIds(page)], 'Data and Experience have not moved and no layer has room').toEqual([true, true, []])

  // Back where the pointer comes back, and at the letting go.
  await page.mouse.move(at.x, at.y, { steps: 5 })
  expect(Math.abs(await onceItGives('Services', at, false)), 'back at the press').toBeLessThanOrEqual(READ_TO)
  await pullDown(at)
  await onceItGives('Services', at, true)
  await page.mouse.up()
  expect(Math.abs(await onceItGives('Services', at, false)), 'let go').toBeLessThanOrEqual(READ_TO)

  // Over a raised layer: Experience has no room of its own and rests on Services.
  await pressAndDrag(page, 'Services', 100)
  await page.mouse.up()
  await raisedAtRest(page, 1)
  const raised = await sheetsAtRest(page)
  const over = await pressAndDrag(page, 'Experience', -100)
  expect(await onceItGives('Experience', over, true), 'no further than the most').toBeLessThanOrEqual(GIVES_MOST + READ_TO)
  const held = await standing(page)
  expect([Math.abs(held.Data.stage - raised.Data.stage) < 0.01, Math.abs(held.Services.stage - raised.Services.stage) < 0.01], 'Data and Services have not moved').toEqual([true, true])
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect(Math.abs(await onceItGives('Experience', over, false)), 'after Escape').toBeLessThanOrEqual(READ_TO)

  // With less motion asked the layer stops and nothing gives.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const still = await pressAndDrag(page, 'Experience', -100)
  await viewAtRest(page)
  expect(Math.abs(await under('Experience', still)), 'the name has not moved').toBeLessThanOrEqual(READ_TO)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect(errors).toEqual([])
})
