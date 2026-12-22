import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * What a drag over the sheet of the layer beside leaves as it is (src/scene/layerAcross, src/scene/layerMotion):
 * the view, while the key that keeps the layer is pressed and let go under a still pointer, and a group of which
 * the drag holds one shape. A real pointer in the 3D view, on a drawing whose layer was split in two.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=layered-system&mode=3d'
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control'
const GROUP_COMMAND = 'arrange.group'
/** How far the zone reaches past the shapes in it, in units of the drawing. */
const ROOM = 40

interface Made {
  /** The zone, which stands on "Services" with the shapes furthest east in it. */
  zone: string
  /** The shapes in the zone, and the shape nearest to it that stays on its layer outside it. */
  inside: string[]
  outside: string
  /** The layer of the zone, and the layer beside it. */
  home: string
  beside: string
  /** The box of the zone in plan. */
  box: { west: number; east: number; north: number; south: number }
}

interface Point {
  x: number
  y: number
}

/**
 * Splits "Services" in two side by side (its three shapes furthest west go to the new layer), lays a zone about
 * the `holds` shapes furthest east that stay, and selects the zone.
 */
const splitWithAZone = (page: Page, holds: number) =>
  page.evaluate(
    ([count, room]) => {
      const { useDoc, useUI } = window.__app
      type Shape = { id: string; kind: string; layerId: string; position: { x: number; z: number }; size: { width: number; depth: number } }
      const store = useDoc.getState()
      const home: { id: string } = store.doc.layers.find((layer: { name: string }) => layer.name === 'Services')
      const onIt = (Object.values(store.doc.nodes) as Shape[]).filter((shape) => shape.layerId === home.id && shape.kind !== 'zone').sort((a, b) => a.position.x - b.position.x)
      const beside: string = store.splitLayer(home.id, onIt.slice(0, 3).map((shape) => shape.id))
      const inside = onIt.slice(-count)
      const box = {
        west: Math.min(...inside.map((shape) => shape.position.x - shape.size.width / 2)) - room,
        east: Math.max(...inside.map((shape) => shape.position.x + shape.size.width / 2)) + room,
        north: Math.min(...inside.map((shape) => shape.position.z - shape.size.depth / 2)) - room,
        south: Math.max(...inside.map((shape) => shape.position.z + shape.size.depth / 2)) + room,
      }
      const zone: string = store.addNode({ kind: 'zone', layerId: home.id, x: (box.west + box.east) / 2, z: (box.north + box.south) / 2, size: { width: box.east - box.west, depth: box.south - box.north } })
      useUI.getState().select({ nodeIds: [zone], edgeIds: [] })
      return { zone, inside: inside.map((shape) => shape.id), outside: onIt[onIt.length - count - 1].id, home: home.id, beside, box }
    },
    [holds, ROOM],
  ) as Promise<Made>

/**
 * Where the pointer presses the zone (in a corner near the eye, where no shape stands before it: `side` says
 * which) and where it then holds the zone with its middle over the middle of the sheet beside, on the page as
 * the view is now; and whether the zone held there stands whole in the view.
 */
const places = (page: Page, made: Made, side: 'west' | 'east') =>
  page.evaluate(
    ([{ home, beside, box }, corner, room]) => {
      const { useDoc, bridge } = window.__app
      // How high the floor of the two layers lies, as the stage has drawn the sheet of one of them.
      let floor = 0
      // oxlint-disable-next-line typescript/no-explicit-any
      bridge.root.scene.traverse((o: any) => {
        if (o.name === 'layer-sheet' && o.userData.layerId === home) floor = o.getWorldPosition(o.position.clone()).y
      })
      const camera = bridge.root.camera
      camera.updateMatrixWorld()
      const rect = bridge.root.gl.domElement.getBoundingClientRect()
      const onPage = (x: number, z: number) => {
        const at = camera.position.clone().set(x, floor, z).project(camera)
        return { x: rect.left + ((at.x + 1) / 2) * rect.width, y: rect.top + ((1 - at.y) / 2) * rect.height }
      }
      const inView = (at: { x: number; y: number }) => at.x >= rect.left && at.x <= rect.right && at.y >= rect.top && at.y <= rect.bottom
      const mate: { sheetX: number; sheetZ: number } = useDoc.getState().doc.layers.find((layer: { id: string }) => layer.id === beside)
      const by = { x: mate.sheetX - (box.west + box.east) / 2, z: mate.sheetZ - (box.north + box.south) / 2 }
      const pressed = { x: corner === 'west' ? box.west + room / 2 : box.east - room / 2, z: box.south - room / 2 }
      const corners = [box.west, box.east].flatMap((x) => [box.north, box.south].map((z) => onPage(x + by.x, z + by.z)))
      return { press: onPage(pressed.x, pressed.z), over: onPage(pressed.x + by.x, pressed.z + by.z), wholeThere: corners.every(inView) }
    },
    [made, side, ROOM] as const,
  ) as Promise<{ press: Point; over: Point; wholeThere: boolean }>

/** What the cases hold of the drawing and the window. */
const seen = (page: Page, { zone, inside, outside }: Made) =>
  page.evaluate(
    ([zoneId, insideId, outsideId]) => {
      const { useDoc, bridge } = window.__app
      const { doc, past } = useDoc.getState()
      const { position, quaternion, zoom } = bridge.root.camera
      const word = (id: string): string | undefined => doc.nodes[id].groupId
      return {
        layers: [zoneId, insideId, outsideId].map((id) => doc.nodes[id].layerId as string),
        places: [zoneId, outsideId].map((id) => [doc.nodes[id].position.x, doc.nodes[id].position.z] as number[]),
        oneGroup: word(insideId) !== undefined && word(insideId) === word(outsideId),
        undo: past.length as number,
        camera: [...position.toArray(), ...quaternion.toArray(), zoom].map((n: number) => Math.round(n * 1000) / 1000),
      }
    },
    [zone, inside[0], outside],
  )

/** So many frames go by: time enough for a view that was sent after something to be seen on its way. */
const framesGoBy = (page: Page, frames: number) =>
  page.evaluate(
    (count) =>
      new Promise<void>((done) => {
        let left = count
        const next = () => (left-- > 0 ? requestAnimationFrame(next) : done())
        next()
      }),
    frames,
  )

/** Presses at one place of the page and carries the pointer to another, where it is held. */
async function carry(page: Page, from: Point, to: Point): Promise<void> {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 })
  await page.mouse.move(to.x, to.y, { steps: 4 })
}

test('the view rests while the key that keeps the layer is pressed and let go three times, a zone held over the sheet beside with the pointer still', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  const made = await splitWithAZone(page, 2)
  await viewAtRest(page)

  // Nearer by the wheel, the pointer east of the zone, until the zone held over the sheet beside is cut by the side of the view.
  let at = await places(page, made, 'east')
  for (let turn = 0; turn < 12 && at.wholeThere; turn++) {
    await page.mouse.move(Math.min(at.press.x + 150, 1200), at.press.y)
    await page.mouse.wheel(0, -240)
    await viewAtRest(page)
    at = await places(page, made, 'east')
  }
  expect(at.wholeThere, 'the zone held over the sheet beside does not stand whole in the view').toBe(false)

  await carry(page, at.press, at.over)
  await expect.poll(async () => (await seen(page, made)).layers[0], { message: 'the zone is on the layer beside while held' }).toBe(made.beside)
  await viewAtRest(page)
  const rests = (await seen(page, made)).camera

  for (const press of [1, 2, 3]) {
    await page.keyboard.down(MOD)
    await expect.poll(async () => (await seen(page, made)).layers[0], { message: `press ${press}: the key keeps the zone on its own layer` }).toBe(made.home)
    await framesGoBy(page, 30)
    expect((await seen(page, made)).camera, `press ${press}: the view as it rested`).toEqual(rests)
    await page.keyboard.up(MOD)
    await framesGoBy(page, 30)
    expect((await seen(page, made)).camera, `press ${press}, the key let go: the view as it rested`).toEqual(rests)
  }
  await page.mouse.up()
  expect(errors).toEqual([])
})

test('a zone that holds one shape of a group of two stays on its layer over the sheet beside, and the group stands when the zone is let go', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  const made = await splitWithAZone(page, 1)
  await page.evaluate(
    ([pair, zone, command]) => {
      const { useUI, runCommand } = window.__app
      useUI.getState().select({ nodeIds: pair, edgeIds: [] })
      runCommand(command)
      useUI.getState().select({ nodeIds: [zone], edgeIds: [] })
    },
    [[made.inside[0], made.outside], made.zone, GROUP_COMMAND] as const,
  )
  await viewAtRest(page)
  const before = await seen(page, made)
  expect([before.oneGroup, before.layers]).toEqual([true, [made.home, made.home, made.home]])

  // Held over the sheet beside: the zone has gone there with the pointer and is on its own layer, and the group is one group.
  const at = await places(page, made, 'west')
  await carry(page, at.press, at.over)
  await expect.poll(async () => (await seen(page, made)).places[0], { message: 'the zone goes with the pointer' }).not.toEqual(before.places[0])
  const held = await seen(page, made)
  expect([held.oneGroup, held.layers, held.places[1]]).toEqual([true, before.layers, before.places[1]])

  // Back over its own sheet, beside where it was pressed, and let go there: one step, the group as it was, nothing said of a move.
  await page.mouse.move(at.press.x + 30, at.press.y, { steps: 4 })
  await page.mouse.up()
  await expect.poll(async () => (await seen(page, made)).undo).toBe(before.undo + 1)
  const landed = await seen(page, made)
  expect([landed.oneGroup, landed.layers]).toEqual([true, before.layers])
  await expect(page.getByText(/^Moved \d+ shapes? to /)).toHaveCount(0)
  expect(errors).toEqual([])
})
