import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, settled, ui } from './helpers.ts'

/**
 * A thing dragged onto the sheet of the layer beside joins that layer while it is held (src/scene/layerAcross,
 * src/model/layerAcross.ts): one flow on a drawing whose layer was split in two, with a real pointer in the 3D view.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=layered-system&mode=3d'
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control'
/** That key as a sentence of the app names it on this keyboard. */
const MOD_WORD = process.platform === 'darwin' ? 'Cmd' : 'Ctrl'

interface Made {
  /** The zone, which stands on "Services" with two shapes in it. */
  zone: string
  /** The two shapes in the zone. */
  inside: string[]
  /** The layer of the zone, and the layer beside it. */
  home: string
  beside: string
  /** Where the pointer presses the zone and where it holds it over the sheet of the layer beside, on the page. */
  press: { x: number; y: number }
  over: { x: number; y: number }
}

/**
 * Splits "Services" in two side by side (its three shapes furthest west go to the new layer), lays a zone about
 * the two shapes furthest east that stay, and selects the zone. Answers what the flow needs of it.
 */
const splitWithAZone = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI, bridge } = window.__app
    type Shape = { id: string; kind: string; layerId: string; position: { x: number; z: number }; size: { width: number; depth: number } }
    type Layer = { id: string; name: string; sheetX: number; sheetZ: number }
    const store = useDoc.getState()
    const home: Layer = store.doc.layers.find((layer: Layer) => layer.name === 'Services')
    const onIt = (Object.values(store.doc.nodes) as Shape[]).filter((shape) => shape.layerId === home.id && shape.kind !== 'zone').sort((a, b) => a.position.x - b.position.x)
    const beside: string = store.splitLayer(home.id, onIt.slice(0, 3).map((shape) => shape.id))
    const inside = onIt.slice(-2)
    const room = 40
    const west = Math.min(...inside.map((shape) => shape.position.x - shape.size.width / 2)) - room
    const east = Math.max(...inside.map((shape) => shape.position.x + shape.size.width / 2)) + room
    const north = Math.min(...inside.map((shape) => shape.position.z - shape.size.depth / 2)) - room
    const south = Math.max(...inside.map((shape) => shape.position.z + shape.size.depth / 2)) + room
    const middle = { x: (west + east) / 2, z: (north + south) / 2 }
    const zone: string = store.addNode({ kind: 'zone', layerId: home.id, x: middle.x, z: middle.z, size: { width: east - west, depth: south - north } })
    useUI.getState().select({ nodeIds: [zone], edgeIds: [] })
    // How high the floor of the two layers lies, as the stage has drawn the sheet of one of them.
    let floor = 0
    // oxlint-disable-next-line typescript/no-explicit-any
    bridge.root.scene.traverse((o: any) => {
      if (o.name === 'layer-sheet' && o.userData.layerId === home.id) floor = o.getWorldPosition(o.position.clone()).y
    })
    const camera = bridge.root.camera
    camera.updateMatrixWorld()
    const rect = bridge.root.gl.domElement.getBoundingClientRect()
    const onPage = (x: number, z: number) => {
      const at = camera.position.clone().set(x, floor, z).project(camera)
      return { x: rect.left + ((at.x + 1) / 2) * rect.width, y: rect.top + ((1 - at.y) / 2) * rect.height }
    }
    const mate: Layer = useDoc.getState().doc.layers.find((layer: Layer) => layer.id === beside)
    // The zone is pressed in its corner nearest the eye, where no shape in it stands before it, and held so that its
    // middle is over the middle of the other sheet.
    const corner = { x: west + room / 2, z: south - room / 2 }
    return {
      zone,
      inside: inside.map((shape) => shape.id),
      home: home.id,
      beside,
      press: onPage(corner.x, corner.z),
      over: onPage(mate.sheetX + corner.x - middle.x, mate.sheetZ + corner.z - middle.z),
    }
  }) as Promise<Made>

/** What the flow holds of the drawing and the window. */
const seen = (page: Page, ids: readonly string[]) =>
  page.evaluate((shapes) => {
    const { useDoc, useUI, bridge, layerMotion } = window.__app
    const { doc, past } = useDoc.getState()
    const { position, quaternion } = bridge.root.camera
    return {
      layers: shapes.map((id) => doc.nodes[id].layerId as string),
      stack: doc.layers.map((layer: { id: string }) => layer.id) as string[],
      undo: past.length as number,
      drawing: JSON.stringify(doc),
      inHand: useUI.getState().activeLayerId as string,
      onTheirWay: layerMotion.active() as boolean,
      camera: [...position.toArray(), ...quaternion.toArray()].map((n: number) => Math.round(n * 1000) / 1000),
    }
  }, ids)

/** Presses the zone and carries it over the sheet of the layer beside, where it is held. */
async function carryOver(page: Page, { press, over }: Made): Promise<void> {
  await page.mouse.move(press.x, press.y)
  await page.mouse.down()
  await page.mouse.move((press.x + over.x) / 2, (press.y + over.y) / 2, { steps: 4 })
  await page.mouse.move(over.x, over.y, { steps: 4 })
}

test('a zone dragged onto the sheet of the layer beside joins it with its shapes; Escape, Undo and the key that keeps the layer', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  const made = await splitWithAZone(page)
  await settled(page)
  const things = [made.zone, ...made.inside]
  const before = await seen(page, things)
  expect(before.layers).toEqual([made.home, made.home, made.home])

  // Held over the other sheet: the zone and what stands in it are on that layer, and nothing else has moved or been said.
  await carryOver(page, made)
  await expect.poll(async () => (await seen(page, things)).layers, { message: 'the zone and its shapes are on the layer beside while held' }).toEqual([made.beside, made.beside, made.beside])
  const held = await seen(page, things)
  expect([held.undo, held.inHand, held.onTheirWay, held.camera, held.stack]).toEqual([before.undo, before.inHand, false, before.camera, before.stack])

  // Escape puts places and layers back.
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect.poll(async () => (await seen(page, things)).drawing, { message: 'Escape: the drawing of before' }).toBe(before.drawing)

  // Let go there: one step of Undo, the layer beside is the one in hand, and the camera stays.
  await carryOver(page, made)
  await page.mouse.up()
  await expect.poll(async () => (await seen(page, things)).undo).toBe(before.undo + 1)
  const landed = await seen(page, things)
  expect([landed.layers, landed.inHand, landed.camera]).toEqual([[made.beside, made.beside, made.beside], made.beside, before.camera])
  const paneShows = (await ui<boolean>(page, 'showUI')) && (await ui<{ layers: boolean }>(page, 'panels')).layers
  const sentence = page.getByText('Moved 3 shapes to “Services 2”.', { exact: true })
  if (paneShows) await expect(sentence).toHaveCount(0)
  else await expect(sentence).toBeVisible()

  // One Undo takes it back whole.
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await seen(page, things)).drawing, { message: 'one Undo: the drawing of before' }).toBe(before.drawing)

  // With the key that turns snapping off held, the zone stays on its layer however far it goes.
  await page.evaluate((zone) => window.__app.useUI.getState().select({ nodeIds: [zone], edgeIds: [] }), made.zone)
  await page.mouse.move(made.press.x, made.press.y)
  await page.mouse.down()
  await page.mouse.move((made.press.x + made.over.x) / 2, (made.press.y + made.over.y) / 2, { steps: 4 })
  await page.keyboard.down(MOD)
  await page.mouse.move(made.over.x, made.over.y, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.up(MOD)
  await expect.poll(async () => (await seen(page, things)).undo).toBe(before.undo + 1)
  const kept = await seen(page, things)
  expect([kept.layers, kept.inHand]).toEqual([[made.home, made.home, made.home], before.inHand])
  expect(kept.drawing).not.toBe(before.drawing)
  expect(errors).toEqual([])
})

test('while the zone is held over the sheet of the layer beside the bar says which layer it is on and the key that keeps it; with that key held, that it stays', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  const made = await splitWithAZone(page)
  await settled(page)
  const bar = page.locator('.chrome-status__hint')
  const onTheLayerBeside = `On “Services 2” now. Hold ${MOD_WORD} to keep it on “Services”. Esc puts it back.`

  await carryOver(page, made)
  await expect(bar).toHaveText(onTheLayerBeside)
  await page.keyboard.down(MOD)
  await expect(bar).toHaveText(`Stays on “Services” while ${MOD_WORD} is held.`)
  await page.keyboard.up(MOD)
  await expect(bar).toHaveText(onTheLayerBeside)

  // Called off: the bar says nothing of the two layers.
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(bar).not.toContainText('“Services 2”')
  expect(errors).toEqual([])
})
