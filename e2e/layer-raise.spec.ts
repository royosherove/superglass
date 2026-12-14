import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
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
  /** Where the middle of the layer's name tab is on the page, from the top, in px. */
  page: number
  /** How high the layer's sheet stands on the stage, in units of the drawing. */
  stage: number
}

/** Where each layer stands, by its name: its name tab on the page and its sheet on the stage. */
const standing = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const { scene, camera, gl } = bridge.root
    const box = gl.domElement.getBoundingClientRect()
    const names: Record<string, string> = Object.fromEntries(useDoc.getState().doc.layers.map((l: { id: string; name: string }) => [l.id, l.name]))
    const found: Record<string, { page: number; stage: number }> = {}
    // oxlint-disable-next-line typescript/no-explicit-any
    scene.traverse((o: any) => {
      if (o.name !== 'sheet-tab') return
      for (let up = o; up; up = up.parent) if (!up.visible) return
      o.updateWorldMatrix(true, false)
      const middle = o.position.clone().set(o.userData.width / 2, o.userData.height / 2, 0).applyMatrix4(o.matrixWorld)
      const stage = middle.y
      found[names[o.userData.layerId]] = { page: box.top + ((1 - middle.project(camera).y) / 2) * box.height, stage }
    })
    return found
  }) as Promise<Record<LayerName, Stands>>

/** How far each layer stands over where it stood: on the stage, and up the page. Null until every tab is drawn. */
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

/** The three name tabs, once the stage has drawn them and the view rests. */
async function tabsAtRest(page: Page): Promise<Record<LayerName, Stands>> {
  await expect.poll(async () => Object.keys(await standing(page)).sort(), { message: 'the three name tabs are on the stage' }).toEqual([...LAYERS].sort())
  await viewAtRest(page)
  return standing(page)
}

for (const { name, query, platform, says } of INTERFACES) {
  test(`the key raises the active layer and the layers above it by one step and lets them down again; nothing beneath moves, nothing is undone or saved, and the state is said while it holds (${name})`, async ({ page }) => {
    await tellPlatform(page, platform)
    const errors = await openApp(page, query)
    const start = await tabsAtRest(page)
    await takeInHand(page, 'Services')
    const before = await state(page)
    const said = page.locator(says)
    await expect(said).toHaveCount(0)

    // One press: Services and Experience stand higher by one step, Data where it stood.
    await pressChord(page, RAISE, platform)
    const once = await onceRisen(page, start, before.spread)
    expect(once.Experience.stage, 'the layer above rides by the same distance').toBeCloseTo(once.Services.stage, 2)
    expect(once.Data.stage, 'the layer beneath stays').toBeCloseTo(0, 2)
    expect(Math.abs(once.Data.page), 'the lowest tab stands where it stood on the page').toBeLessThanOrEqual(2)
    expect(once.Services.page, 'the tab of the layer in hand is higher on the page').toBeGreaterThan(20)
    expect(once.Experience.page, 'the tab above it is higher on the page').toBeGreaterThan(20)
    await expect(said).toHaveText(`Services raised ${before.spread}`)

    // Let down: every tab where it stood, and nothing says raised.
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
    const reloaded = await tabsAtRest(page)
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
  const start = await tabsAtRest(page)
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
