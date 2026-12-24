import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A shape sent to a floor whose layers keep a size, and let go on open ground there, gets a layer of its own on
 * that floor (src/commands/layerSend.ts, src/model/layerIsland.ts): by the carry (Shift and a drag up in the 3D
 * view) and by Shift+]. The drawing is a harbour: the water, and over it two piers made by "Split layer", with open
 * ground between their sheets.
 */

test.use({ viewport: { width: 1280, height: 720 } })

interface Point {
  x: number
  y: number
}

interface Harbour {
  /** The layers by their ids: the water, and the two piers over it. */
  water: string
  west: string
  east: string
  /** Two shapes of the water: one under the open ground between the piers, one under the west pier. */
  buoy: string
  underWest: string
}

/** A new drawing: two shapes on each pier, the piers split apart, and two shapes on the water. */
const harbour = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, runCommand } = window.__app
    const store = () => useDoc.getState()
    store().newDocument('Harbour')
    const water: string = store().doc.layers[0].id
    const east: string = store().addLayer({ where: 'above' })
    const onWest: string[] = [-700, -500].map((x) => store().addNode({ layerId: east, x, z: 0 }))
    for (const x of [500, 700]) store().addNode({ layerId: east, x, z: 0 })
    const west: string = store().splitLayer(east, onWest)
    const [buoy, underWest]: string[] = [0, -600].map((x) => store().addNode({ layerId: water, x, z: 0 }))
    runCommand('view.fit')
    return { water, west, east, buoy, underWest }
  }) as Promise<Harbour>

/** Where the pointer presses a shape on the page, and where it has carried it to the floor of the layer `floor`. */
const aim = (page: Page, shape: string, floor: string) =>
  page.evaluate(
    ([id, layerId]) => {
      const { useDoc, bridge } = window.__app
      const body = useDoc.getState().doc.nodes[id]
      // How high each floor lies, as the stage has drawn its sheets.
      const heights = new Map<string, number>()
      // oxlint-disable-next-line typescript/no-explicit-any
      bridge.root.scene.traverse((o: any) => {
        if (o.name === 'layer-sheet') heights.set(o.userData.layerId, o.getWorldPosition(o.position.clone()).y)
      })
      const camera = bridge.root.camera
      camera.updateMatrixWorld()
      const rect = bridge.root.gl.domElement.getBoundingClientRect()
      const onPage = (y: number) => {
        const spot = camera.position.clone().set(body.position.x, y, body.position.z).project(camera)
        return { x: rect.left + ((spot.x + 1) / 2) * rect.width, y: rect.top + ((1 - spot.y) / 2) * rect.height }
      }
      const own = heights.get(body.layerId) ?? 0
      const press = onPage(own + body.size.height / 2)
      return { press, carried: { x: press.x, y: press.y + onPage(heights.get(layerId) ?? 0).y - onPage(own).y }, height: heights.get(layerId) ?? 0 }
    },
    [shape, floor],
  ) as Promise<{ press: Point; carried: Point; height: number }>

/** The plates that the carry draws now: whether each is of a layer to be, how high it lies and how large its wash is. */
const plates = (page: Page) =>
  page.evaluate(() => {
    const found: Array<{ toBe: boolean; height: number; wide: number; deep: number }> = []
    // oxlint-disable-next-line typescript/no-explicit-any
    window.__app.bridge.root.scene.traverse((o: any) => {
      if (o.name !== 'carry-plate' || !o.visible) return
      const fill = o.getObjectByName('carry-fill')
      found.push({ toBe: o.userData.toBe === true, height: o.getWorldPosition(o.position.clone()).y, wide: fill.scale.x, deep: fill.scale.y })
    })
    return found
  })

const drawing = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
const layers = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().doc.layers.map((layer: { id: string }) => layer.id) as string[])
const layerOf = (page: Page, id: string) => page.evaluate((shape) => window.__app.useDoc.getState().doc.nodes[shape].layerId as string, id)
const atRest = (page: Page) => page.waitForFunction(() => !window.__app.layerMotion.active())

/** The harbour, drawn, with the view at rest after its fit: a place read while the view glides is where a thing stood. */
async function openHarbour(page: Page): Promise<{ made: Harbour; errors: string[] }> {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  const made = await harbour(page)
  await viewAtRest(page)
  return { made, errors }
}

/** Selects a shape by a click, then holds it with Shift and carries it up to the floor of that layer. */
async function carryUp(page: Page, shape: string, floor: string): Promise<{ height: number }> {
  const { press, carried, height } = await aim(page, shape, floor)
  await page.mouse.click(press.x, press.y)
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])).toEqual([shape])
  await page.waitForTimeout(300)
  await page.keyboard.down('Shift')
  await page.mouse.move(press.x, press.y)
  await page.mouse.down()
  await page.mouse.move(press.x, press.y - 30, { steps: 3 })
  await page.mouse.move(carried.x, carried.y, { steps: 4 })
  await atRest(page)
  return { height }
}

async function letGo(page: Page): Promise<void> {
  await page.mouse.up()
  await page.keyboard.up('Shift')
}

/** The list of layers after an island was made: the layer of that shape is new and the last of the floor of the piers. */
async function expectIsland(page: Page, made: Harbour, before: string[]): Promise<void> {
  await expect.poll(() => layers(page).then((now) => now.length)).toBe(before.length + 1)
  const island = await layerOf(page, made.buoy)
  expect(before).not.toContain(island)
  expect(await layers(page)).toEqual([made.water, made.east, made.west, island])
  expect(await page.evaluate((id) => window.__app.useDoc.getState().doc.layers.find((layer: { id: string }) => layer.id === id).beside as boolean, island)).toBe(true)
}

test('a shape carried up under the open ground between two piers gets a layer of its own there; one Undo takes it back', async ({ page }) => {
  const { made, errors } = await openHarbour(page)
  const before = await drawing(page)
  const list = await layers(page)
  const { height } = await carryUp(page, made.buoy, made.west)

  // Held: nothing is written, one dashed plate lies at the height of that floor around the shape, and no layer is lit.
  expect(await drawing(page)).toBe(before)
  await expect.poll(async () => (await plates(page)).map((plate) => plate.toBe)).toEqual([true])
  const shown = await plates(page)
  expect(Math.abs(shown[0].height - height)).toBeLessThan(10)
  expect([shown[0].wide, shown[0].deep]).toEqual([400, 320])
  await expect(page.getByText('A new layer will be created here').first()).toBeVisible()

  await letGo(page)
  await expectIsland(page, made, list)
  await atRest(page)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => drawing(page)).toBe(before)
  expect(errors).toEqual([])
})

test('Escape lands nothing, and a shape carried up under a pier joins that pier', async ({ page }) => {
  const { made, errors } = await openHarbour(page)
  const before = await drawing(page)
  await carryUp(page, made.buoy, made.west)
  await expect.poll(async () => (await plates(page)).map((plate) => plate.toBe)).toEqual([true])
  await page.keyboard.press('Escape')
  await letGo(page)
  await atRest(page)
  expect(await drawing(page)).toBe(before)

  await carryUp(page, made.underWest, made.west)
  await expect.poll(async () => (await plates(page)).map((plate) => plate.toBe)).toEqual([false])
  await letGo(page)
  await expect.poll(() => layerOf(page, made.underWest)).toBe(made.west)
  expect(await layers(page)).toHaveLength(3)
  expect(errors).toEqual([])
})

test('Shift+] does the same as the carry; one Undo takes it back', async ({ page }) => {
  const { made, errors } = await openHarbour(page)
  const before = await drawing(page)
  const list = await layers(page)
  await page.evaluate((shape) => window.__app.useUI.getState().select({ nodeIds: [shape], edgeIds: [] }), made.buoy)
  await page.keyboard.press('Shift+BracketRight')
  await expectIsland(page, made, list)
  await atRest(page)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => drawing(page)).toBe(before)
  expect(errors).toEqual([])
})
