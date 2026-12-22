import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, settled } from './helpers.ts'

/**
 * Shift+] and Shift+[ and the carry (Shift and a drag up or down in the 3D view) go floor by floor
 * (src/commands/layerSend.ts): on a drawing whose middle layer was split in two side by side, with a floor above
 * and a floor below, a thing goes up to the floor above and down to the floor below, never to the layer beside,
 * and it lands on the layer of that floor whose sheet holds its middle.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=layered-system&mode=3d'

interface Point {
  x: number
  y: number
}

interface Made {
  /** The layers by their ids: the floor below, the split layer, the layer beside it, the floor above. */
  below: string
  home: string
  beside: string
  above: string
  /** A shape that stayed on the split layer, and one that went to the layer beside it. */
  onHome: string
  onBeside: string
  /** A new shape on the floor below, under the middle of the sheet of the layer beside. */
  under: string
  /** Two new shapes on the floor above, where no other shape stands: one over the sheet of the layer beside alone, one over that of the split layer alone. */
  overBeside: Carried
  overHome: Carried
}

interface Carried {
  id: string
  /** Where the pointer presses the shape on the page, and where it has carried it down to the floor of the split. */
  press: Point
  carried: Point
}

/**
 * Splits "Services" in two side by side (its three shapes furthest west go to the new layer) and adds the two
 * shapes that the flows send: one under the sheet of the new layer and one over it. Answers what the flows need.
 */
const splitWithFloors = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, bridge } = window.__app
    type Shape = { id: string; kind: string; layerId: string; position: { x: number; z: number }; size: { width: number; height: number; depth: number } }
    type Layer = { id: string; name: string; sheetX: number; sheetZ: number; sheetWidth: number; sheetDepth: number }
    const store = useDoc.getState()
    const shapesOn = (layerId: string) => (Object.values(useDoc.getState().doc.nodes) as Shape[]).filter((shape) => shape.layerId === layerId && shape.kind !== 'zone')
    const whole: Layer = store.doc.layers.find((layer: Layer) => layer.name === 'Services')
    const onIt = shapesOn(whole.id).sort((a, b) => a.position.x - b.position.x)
    const beside: string = store.splitLayer(whole.id, onIt.slice(0, 3).map((shape) => shape.id))
    const layers: Layer[] = useDoc.getState().doc.layers
    const at = layers.findIndex((layer) => layer.id === whole.id)
    const [below, home, mate, above] = layers.slice(at - 1, at + 3)
    const under: string = store.addNode({ layerId: below.id, x: mate.sheetX, z: mate.sheetZ })
    // A place over the sheet of one layer and off the sheet of the other (the two sheets lie across each other), a
    // fifth of the sheet in from its edges, as far from every shape of the floor above as can be.
    const freeOver = (sheet: Layer, other: Layer) => {
      const offOther = (place: { x: number; z: number }) => Math.abs(place.x - other.sheetX) > other.sheetWidth / 2 || Math.abs(place.z - other.sheetZ) > other.sheetDepth / 2
      const places = [-0.3, -0.15, 0, 0.15, 0.3].flatMap((x) => [-0.3, -0.15, 0, 0.15, 0.3].map((z) => ({ x: sheet.sheetX + x * sheet.sheetWidth, z: sheet.sheetZ + z * sheet.sheetDepth }))).filter(offOther)
      const clear = (place: { x: number; z: number }) => Math.min(...shapesOn(above.id).map((shape) => Math.hypot(shape.position.x - place.x, shape.position.z - place.z)))
      return places.reduce((best, place) => (clear(place) > clear(best) ? place : best))
    }
    const places = [freeOver(mate, home), freeOver(home, mate)]
    const added: string[] = places.map((place) => store.addNode({ layerId: above.id, x: place.x, z: place.z }))
    // How high each floor lies, as the stage has drawn its sheets.
    const heights = new Map<string, number>()
    // oxlint-disable-next-line typescript/no-explicit-any
    bridge.root.scene.traverse((o: any) => {
      if (o.name === 'layer-sheet') heights.set(o.userData.layerId, o.getWorldPosition(o.position.clone()).y)
    })
    const camera = bridge.root.camera
    camera.updateMatrixWorld()
    const rect = bridge.root.gl.domElement.getBoundingClientRect()
    const onPage = (x: number, y: number, z: number) => {
      const spot = camera.position.clone().set(x, y, z).project(camera)
      return { x: rect.left + ((spot.x + 1) / 2) * rect.width, y: rect.top + ((1 - spot.y) / 2) * rect.height }
    }
    const top = heights.get(above.id) ?? 0
    const middle = heights.get(mate.id) ?? 0
    const [overBeside, overHome] = added.map((id, nth) => {
      const { x, z } = places[nth]
      const body: Shape = useDoc.getState().doc.nodes[id]
      const press = onPage(x, top + body.size.height / 2, z)
      return { id, press, carried: { x: press.x, y: press.y + onPage(x, middle, z).y - onPage(x, top, z).y } }
    })
    return {
      below: below.id,
      home: home.id,
      beside,
      above: above.id,
      onHome: onIt[onIt.length - 1].id,
      onBeside: onIt[0].id,
      under,
      overBeside,
      overHome,
    }
  }) as Promise<Made>

const select = (page: Page, id: string) => page.evaluate((shape) => window.__app.useUI.getState().select({ nodeIds: [shape], edgeIds: [] }), id)
const layerOf = (page: Page, id: string) => page.evaluate((shape) => window.__app.useDoc.getState().doc.nodes[shape].layerId as string, id)
const drawing = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
const atRest = (page: Page) => page.waitForFunction(() => !window.__app.layerMotion.active())

/** The split drawing, drawn and at rest, with the pointer away from every shape. */
async function openSplit(page: Page): Promise<{ made: Made; errors: string[] }> {
  const errors = await openApp(page, EXAMPLE)
  const made = await splitWithFloors(page)
  await settled(page)
  return { made, errors }
}

test('Shift+] and Shift+[ go to the floor above and below, onto the layer whose sheet holds the middle; Undo takes each back', async ({ page }) => {
  const { made, errors } = await openSplit(page)
  const before = await drawing(page)
  const sends: Array<[what: string, shape: string, key: string, from: string, lands: string]> = [
    ['up from the split layer: the floor above, not the layer beside', made.onHome, 'Shift+BracketRight', made.home, made.above],
    ['down from the layer beside: the floor below, not the split layer', made.onBeside, 'Shift+BracketLeft', made.beside, made.below],
    ['up from under the sheet of the layer beside: that layer, not the first of the floor', made.under, 'Shift+BracketRight', made.below, made.beside],
  ]
  for (const [what, shape, key, from, lands] of sends) {
    await select(page, shape)
    expect(await layerOf(page, shape), what).toBe(from)
    await page.keyboard.press(key)
    await expect.poll(() => layerOf(page, shape), { message: what }).toBe(lands)
    await atRest(page)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => drawing(page), { message: `one Undo after: ${what}` }).toBe(before)
    await atRest(page)
  }
  expect(errors).toEqual([])
})

test('a shape carried down a floor lands on the layer of the split whose sheet it stands over; Undo takes it back', async ({ page }) => {
  const { made, errors } = await openSplit(page)
  const before = await drawing(page)
  const carries: Array<[what: string, shape: Carried, lands: string]> = [
    ['over the sheet of the layer beside: that layer', made.overBeside, made.beside],
    ['over the sheet of the split layer: that layer', made.overHome, made.home],
  ]
  for (const [what, { id, press, carried }, lands] of carries) {
    // A click selects the shape; then Shift and a drag straight down the page, to where the floor of the split lies.
    await page.mouse.click(press.x, press.y)
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[]), { message: what }).toEqual([id])
    await page.waitForTimeout(300)
    await page.keyboard.down('Shift')
    await page.mouse.move(press.x, press.y)
    await page.mouse.down()
    await page.mouse.move(press.x, press.y + 30, { steps: 3 })
    await page.mouse.move(carried.x, carried.y, { steps: 4 })
    await atRest(page)

    // Held, nothing is written; let go, the shape is on the layer under it, in one step of Undo.
    expect(await drawing(page), what).toBe(before)
    await page.mouse.up()
    await page.keyboard.up('Shift')
    await expect.poll(() => layerOf(page, id), { message: what }).toBe(lands)
    await atRest(page)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => drawing(page), { message: `one Undo after: ${what}` }).toBe(before)
    await atRest(page)
  }
  expect(errors).toEqual([])
})
