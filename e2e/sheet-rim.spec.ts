import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A sheet with an outline of its own on the rest of the stage, with a real pointer on "Layered system" (bottom to
 * top Data, Services and Experience): what a solid round sheet lets through at the corners of its box, and a
 * drag of its rim.
 */

const EXAMPLE = 'sample=layered-system&mode=3d'

type Side = 'minX' | 'maxX' | 'minZ' | 'maxZ'

/** The sheet of a layer as the stage has drawn it: its box, its height and the side that is drawn wide. */
const sheetOf = (page: Page, layer: string) =>
  page.evaluate((name) => {
    const { bridge, useDoc } = window.__app
    const id = useDoc.getState().doc.layers.find((l: { name: string }) => l.name === name).id
    const found: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; y: number; surface: string; wide: Side | null }> = []
    // oxlint-disable-next-line typescript/no-explicit-any
    bridge.root.scene.traverse((o: any) => {
      if (o.name !== 'layer-sheet' || o.userData.layerId !== id) return
      const fill = o.getObjectByName('sheet-fill')
      const middle = fill.getWorldPosition(fill.position.clone())
      found.push({
        minX: middle.x - fill.scale.x / 2,
        maxX: middle.x + fill.scale.x / 2,
        minZ: middle.z - fill.scale.y / 2,
        maxZ: middle.z + fill.scale.y / 2,
        y: middle.y,
        surface: fill.geometry.type,
        wide: o.getObjectByName('sheet-side')?.userData.side ?? null,
      })
    })
    return found[0]
  }, layer)

/** Where a place of the stage is on the page. */
const toPage = (page: Page, at: { x: number; y: number; z: number }): Promise<{ x: number; y: number }> =>
  page.evaluate(({ x, y, z }) => {
    const { camera, gl } = window.__app.bridge.root
    camera.updateMatrixWorld()
    const box = gl.domElement.getBoundingClientRect()
    const seen = camera.position.clone().set(x, y, z).project(camera)
    return { x: box.left + ((seen.x + 1) / 2) * box.width, y: box.top + ((1 - seen.y) / 2) * box.height }
  }, at)

/** Gives the sheet of Services the outline of a circle, and what else is said of it; Services is the layer in hand. */
const roundServices = (page: Page, more: { solid?: number } = {}) =>
  page.evaluate((said) => {
    const { useDoc, useUI } = window.__app
    useDoc.getState().apply((doc: { layers: Array<{ id: string; name: string; sheetShape?: string; solid?: number }> }) => {
      const layer = doc.layers.find((l) => l.name === 'Services')!
      layer.sheetShape = 'circle'
      Object.assign(layer, said)
    })
    useUI.setState({ activeLayerId: useDoc.getState().doc.layers.find((l: { name: string }) => l.name === 'Services').id })
  }, more)

/** Looks at the stage from straight above its middle, from as far as the camera stood. */
async function fromAbove(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const camera = window.__app.bridge.camera
    const pose = camera.getPose()
    const [tx, ty, tz] = pose.target
    const [px, py, pz] = pose.position
    const far = Math.hypot(px - tx, py - ty, pz - tz)
    await camera.setPose({ ...pose, position: [tx, ty + far, tz + far * 0.01] }, { animate: false })
  })
  await viewAtRest(page)
}

const selected = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])

test('a shape of a lower layer under a bare corner of the box of a solid round sheet is seen and takes a press; under the sheet it takes none', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  await roundServices(page, { solid: 1 })
  await expect.poll(async () => (await sheetOf(page, 'Services')).surface, { message: 'the sheet of Services is drawn round' }).toBe('ShapeGeometry')
  const round = await sheetOf(page, 'Services')
  const ground = await sheetOf(page, 'Data')
  // One shape of Data goes under a corner of that box, well outside the rim; another under the middle of the sheet.
  const [corner, middle] = await page.evaluate(
    ({ at, under }) => {
      const { useDoc } = window.__app
      const data = useDoc.getState().doc.layers.find((l: { name: string }) => l.name === 'Data').id
      const ids = (Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; layerId: string }>).filter((shape) => shape.layerId === data).map((shape) => shape.id)
      useDoc.getState().apply((doc: { nodes: Record<string, { position: { x: number; z: number } }> }) => {
        doc.nodes[ids[0]].position = at
        doc.nodes[ids[1]].position = under
      })
      return ids
    },
    { at: { x: round.maxX - 40, z: round.maxZ - 40 }, under: { x: (round.minX + round.maxX) / 2, z: (round.minZ + round.maxZ) / 2 } },
  )
  await fromAbove(page)

  const seen = await toPage(page, { x: round.maxX - 40, y: ground.y + 1, z: round.maxZ - 40 })
  await page.mouse.move(seen.x - 3, seen.y - 3, { steps: 2 })
  await page.mouse.click(seen.x, seen.y)
  await expect.poll(() => selected(page), { message: 'the shape under the bare corner is selected by a press on it' }).toEqual([corner])

  await page.keyboard.press('Escape')
  await expect.poll(() => selected(page)).toEqual([])
  const hidden = await toPage(page, { x: (round.minX + round.maxX) / 2, y: ground.y + 1, z: (round.minZ + round.maxZ) / 2 })
  await page.mouse.click(hidden.x, hidden.y)
  await viewAtRest(page)
  expect(await selected(page), 'the shape under the sheet itself takes no press').not.toContain(middle)
  expect(errors).toEqual([])
})

test('a drag of the rim of a round sheet in hand sizes it: the nearest side of its box follows, in one step of Undo', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  await roundServices(page)
  await expect.poll(async () => (await sheetOf(page, 'Services')).surface, { message: 'the sheet of Services is drawn round' }).toBe('ShapeGeometry')
  await viewAtRest(page)
  const stood = await sheetOf(page, 'Services')
  const undo = await page.evaluate(() => window.__app.useDoc.getState().past.length as number)
  // A point of the rim a twelfth of the way round from its east end: no side of the box passes there.
  const turn = Math.PI / 6
  const onRim = (out: number) => ({
    x: (stood.minX + stood.maxX) / 2 + ((stood.maxX - stood.minX) / 2) * Math.cos(turn) + out,
    y: stood.y,
    z: (stood.minZ + stood.maxZ) / 2 + ((stood.maxZ - stood.minZ) / 2) * Math.sin(turn),
  })
  const at = await toPage(page, onRim(0))
  await page.mouse.move(at.x - 3, at.y - 3, { steps: 2 })
  await page.mouse.move(at.x, at.y, { steps: 2 })
  await expect.poll(async () => (await sheetOf(page, 'Services')).wide, { message: 'the right side is drawn wide under a pointer on the rim' }).toBe('maxX')

  const to = await toPage(page, onRim(200))
  await page.mouse.down()
  await page.mouse.move((at.x + to.x) / 2, (at.y + to.y) / 2, { steps: 2 })
  await page.mouse.move(to.x, to.y, { steps: 2 })
  await expect.poll(async () => (await sheetOf(page, 'Services')).maxX, { message: 'the right side has gone out with the pointer' }).toBeGreaterThan(stood.maxX + 100)
  await page.mouse.up()
  const sized = await sheetOf(page, 'Services')
  expect([sized.minX, sized.minZ, sized.maxZ], 'the other three sides stand where they stood').toEqual([stood.minX, stood.minZ, stood.maxZ])
  expect(await page.evaluate(() => window.__app.useDoc.getState().past.length as number)).toBe(undo + 1)
  expect(errors).toEqual([])
})
