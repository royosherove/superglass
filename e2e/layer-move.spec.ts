import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { pressChord, tellPlatform } from './keys.ts'
import type { Platform } from './keys.ts'
import { nameAtRest, names } from './layerNameOnStage.ts'

/**
 * Moving a layer across its plane in the 3D view by a drag of its name, with a real pointer on "Layered
 * system": bottom to top Data, Services and Experience. With Shift held the same drag raises the layer
 * (e2e/layer-raise.spec.ts).
 */

const EXAMPLE = 'sample=layered-system&mode=3d'
const INTERFACES: ReadonlyArray<{ name: string; query: string; platform: Platform }> = [
  { name: 'the classic UI, with the keys of Windows', query: EXAMPLE, platform: 'windows' },
  { name: 'the simple UI, with the keys of a Mac', query: `${EXAMPLE}&shell=lean`, platform: 'mac' },
]
const WHILE_MOVED = 'Hold Shift and drag to raise “Services”. This drag moves it. Esc puts it back.'
/** How near the name stays to the pointer, in px. */
const UNDER_THE_POINTER = 4

/** What the drawing and the stage know: each shape's layer and place, Undo, the unsaved mark, the room under the layers and the gesture. */
const drawn = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const { doc, past, dirty, layerGaps } = useDoc.getState()
    const layerNames: Record<string, string> = Object.fromEntries(doc.layers.map((l: { id: string; name: string }) => [l.id, l.name]))
    const shapes = Object.values(doc.nodes) as Array<{ id: string; layerId: string; position: { x: number; z: number } }>
    return {
      places: Object.fromEntries(shapes.map((shape) => [shape.id, { layer: layerNames[shape.layerId], x: shape.position.x, z: shape.position.z }])),
      undo: past.length as number,
      unsaved: dirty as boolean,
      drawing: JSON.stringify(doc),
      raised: Object.keys(layerGaps()),
      gesture: useUI.getState().gesture as string | null,
      grid: doc.settings.gridSize as number,
    }
  })
type Drawn = Awaited<ReturnType<typeof drawn>>

/** Where the middle of each layer's sheet is on the stage, by the layer's name, as the stage has drawn it. */
const sheets = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const layerNames: Record<string, string> = Object.fromEntries(useDoc.getState().doc.layers.map((l: { id: string; name: string }) => [l.id, l.name]))
    const found: Record<string, { x: number; y: number; z: number }> = {}
    // oxlint-disable-next-line typescript/no-explicit-any
    bridge.root.scene.traverse((o: any) => {
      const fill = o.name === 'layer-sheet' && o.getObjectByName('sheet-fill')
      if (!fill) return
      const middle = fill.getWorldPosition(fill.position.clone())
      found[layerNames[o.userData.layerId]] = { x: middle.x, y: middle.y, z: middle.z }
    })
    return found
  })

/** How far each shape of the layer has gone from where it stood, when all went one distance and no other shape went; null otherwise. */
function wentAsOne(from: Drawn, now: Drawn, layer: string): { x: number; z: number } | null {
  const gone = Object.entries(now.places).map(([id, at]) => ({ layer: at.layer, x: at.x - from.places[id].x, z: at.z - from.places[id].z }))
  const first = gone.find((shape) => shape.layer === layer)
  if (!first) return null
  return gone.every((shape) => (shape.layer === layer ? shape.x === first.x && shape.z === first.z : shape.x === 0 && shape.z === 0)) ? { x: first.x, z: first.z } : null
}

/** Presses the name of Services and takes the pointer that far across and down the page; the button stays down. */
async function pressAndDrag(page: Page, by: { x: number; y: number }): Promise<{ x: number; y: number }> {
  const at = await nameAtRest(page, 'Services')
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await page.mouse.move(at.x + by.x, at.y + by.y, { steps: 6 })
  return at
}

for (const { name, query, platform } of INTERFACES) {
  test(`a drag of a layer's name moves that layer across its plane in steps of the grid with its shapes, its sheet and its name; no layer is raised; Escape puts it back, the letting go is one step of Undo, and with Shift the drag raises (${name})`, async ({ page }) => {
    await tellPlatform(page, platform)
    const errors = await openApp(page, query)
    await nameAtRest(page, 'Services')
    const before = await drawn(page)
    const stood = await sheets(page)

    // Across the page and down it: the shapes of Services go one distance of whole steps, and no other shape goes.
    const travel = { x: 140, y: 50 }
    const at = await pressAndDrag(page, travel)
    await expect.poll(async () => wentAsOne(before, await drawn(page), 'Services') !== null && (await drawn(page)).drawing !== before.drawing, { message: 'the shapes of Services have gone' }).toBe(true)
    const held = await drawn(page)
    const by = wentAsOne(before, held, 'Services')!
    expect([Math.abs(by.x % before.grid), Math.abs(by.z % before.grid), held.gesture, held.raised], 'whole steps of the grid, the gesture of the move, and no room under any layer').toEqual([0, 0, 'layerMove', []])
    await expect(page.getByText(WHILE_MOVED).first()).toBeVisible()

    // The sheet goes with its shapes and stays at its height; the name is under the pointer.
    await expect
      .poll(async () => (({ Services }) => [Math.round(Services.x - stood.Services.x), Math.round(Services.z - stood.Services.z), Math.round(Services.y - stood.Services.y)])(await sheets(page)), { message: 'the sheet of Services has gone as far as its shapes' })
      .toEqual([by.x, by.z, 0])
    await expect.poll(async () => (({ Services }) => Math.hypot(Services.x - (at.x + travel.x), Services.y - (at.y + travel.y)))(await names(page)), { message: 'the name is under the pointer' }).toBeLessThanOrEqual(UNDER_THE_POINTER)

    // Escape while the button is down: the drawing to the letter, with nothing for Undo.
    await page.keyboard.press('Escape')
    await page.mouse.up()
    const put = await drawn(page)
    expect([put.drawing === before.drawing, put.undo, put.unsaved, put.gesture]).toEqual([true, before.undo, before.unsaved, null])
    await expect(page.getByText(WHILE_MOVED)).toHaveCount(0)

    // Let go: the layer stays where the drag left it, as one step of Undo.
    await pressAndDrag(page, travel)
    await expect.poll(async () => wentAsOne(before, await drawn(page), 'Services'), { message: 'the second drag goes as far as the first' }).toEqual(by)
    await page.mouse.up()
    await viewAtRest(page)
    const left = await drawn(page)
    expect([wentAsOne(before, left, 'Services'), left.undo, left.gesture, left.raised]).toEqual([by, before.undo + 1, null, []])
    await pressChord(page, 'Mod+Z', platform)
    await expect.poll(async () => (await drawn(page)).drawing === before.drawing, { message: 'one Undo puts the layer back' }).toBe(true)

    // With Shift held at the press the same drag raises the layer and moves no shape.
    const again = await nameAtRest(page, 'Services')
    await page.mouse.move(again.x, again.y)
    await page.keyboard.down('Shift')
    await page.mouse.down()
    await page.keyboard.up('Shift')
    await page.mouse.move(again.x, again.y - 80, { steps: 6 })
    await expect.poll(async () => (await drawn(page)).raised.length, { message: 'Services is raised' }).toBe(1)
    const raised = await drawn(page)
    expect([raised.gesture, raised.drawing === before.drawing]).toEqual(['layerRaise', true])
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect((await drawn(page)).raised).toEqual([])
    expect(errors).toEqual([])
  })
}
