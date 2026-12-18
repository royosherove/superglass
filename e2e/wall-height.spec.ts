import { expect, test } from '@playwright/test'
import type { Page, TestInfo } from '@playwright/test'
import { handle, openApp, ui, viewAtRest } from './helpers.ts'
import { tellPlatform } from './keys.ts'

/**
 * The height of a connector's end on the wall of a shape that stands tall (ARCHITECTURE.md 4.14): real drags with
 * a real pointer on a drawing of this file's own. "Depot" is a box 200 wide, 120 deep and 120 high at the middle
 * of the stage; "Kiosk" and "Booth" are low boxes before it; a connector runs from "Kiosk" to the south wall of
 * "Depot", half way between the middle of the wall and its east corner.
 */

interface Spot {
  x: number
  y: number
}

interface End {
  nodeId: string
  side: string
  offset?: number
  rise?: number
}

interface Drawing {
  depot: string
  kiosk: string
  booth: string
  line: string
}

const DEPOT = { width: 200, depth: 120, height: 120 }
/** How far east of the middle of the wall the connector ends, in units of the drawing. */
const ALONG = 49
/** How far over the sheet a connector without a rise meets a shape this tall, in units of the drawing (`EDGE_ATTACH_HEIGHT`). */
const FOOT = 12
/** How far outside the middle of a side its dot is drawn, in pixels (`DOT_OFFSET_PX`). */
const DOT_OUT = 14

test.use({ viewport: { width: 1280, height: 800 } })

async function lay(page: Page): Promise<Drawing> {
  return page.evaluate((size) => {
    const { useDoc, useUI, runCommand } = window.__app
    useDoc.getState().newDocument('Wall heights')
    const { doc, addNode, addEdge } = useDoc.getState()
    const layerId = doc.layers[0].id
    const depot = addNode({ kind: 'box', layerId, label: 'Depot', x: 0, z: 0, size })
    const kiosk = addNode({ kind: 'box', layerId, label: 'Kiosk', x: -340, z: 240 })
    const booth = addNode({ kind: 'box', layerId, label: 'Booth', x: 340, z: 240 })
    const line = addEdge({ source: kiosk, target: depot, targetSide: 's', targetOffset: 0.5 })
    runCommand('view.fit')
    useUI.getState().select({ nodeIds: [], edgeIds: [line] })
    return { depot, kiosk, booth, line }
  }, DEPOT)
}

/** Where a point of a shape's box is on the page: `x` and `z` from its middle on the plan, `y` over its sheet. */
const seen = (page: Page, id: string, x: number, y: number, z: number): Promise<Spot> =>
  page.evaluate(
    ([nodeId, x, y, z]) => {
      const { useDoc, bridge } = window.__app
      const doc = useDoc.getState().doc
      const node = doc.nodes[nodeId]
      const sheet = doc.layers.find((layer: { id: string }) => layer.id === node.layerId)?.elevation ?? 0
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const box = bridge.root!.gl.domElement.getBoundingClientRect()
      const p = camera.position.clone().set(node.position.x + x, sheet + y, node.position.z + z).project(camera)
      return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
    },
    [id, x, y, z] as const,
  )

/** Where the south wall of "Depot" is on the page, `along` units east of its middle and `height` over its foot. */
const onWall = (page: Page, drawing: Drawing, height: number, along = ALONG) => seen(page, drawing.depot, along, height, DEPOT.depth / 2)

const targetOf = (page: Page, edgeId: string) => page.evaluate((id) => ({ ...window.__app.useDoc.getState().doc.edges[id].target }), edgeId) as Promise<End>

/** Resolves once the view rests, no gesture is under way and the document is the same in two frames running. */
async function standsStill(page: Page): Promise<void> {
  await viewAtRest(page)
  await page.waitForFunction(() => {
    const kept = window as unknown as { wallHeightSeen?: unknown }
    const now = window.__app.useDoc.getState().doc
    const same = kept.wallHeightSeen === now
    kept.wallHeightSeen = now
    return same && window.__app.useUI.getState().gesture === null
  })
}

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y)

/** Carries the end of the selected connector that stands on "Depot" to a place of the page and lets it go there. */
async function carryEnd(page: Page, to: Spot, how: { mod?: boolean; inHand?: () => Promise<void> } = {}): Promise<void> {
  const from = await handle(page, 'end:target')
  expect(from, 'the handle on the end of the selected connector').not.toBeNull()
  await page.mouse.move(from!.x, from!.y)
  await page.mouse.down()
  await page.mouse.move((from!.x + to.x) / 2, (from!.y + to.y) / 2, { steps: 6 })
  if (how.mod) await page.keyboard.down('Control')
  await page.mouse.move(to.x, to.y, { steps: 6 })
  await how.inHand?.()
  await page.mouse.up()
  if (how.mod) await page.keyboard.up('Control')
  await standsStill(page)
}

async function undo(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+z')
  await standsStill(page)
}

async function redo(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await standsStill(page)
}

const picture = (page: Page, testInfo: TestInfo, name: string) => page.screenshot({ path: testInfo.outputPath(`${name}.png`) })

test('an end let go on the wall of a tall shape stays at that height; the foot, the middle and the top hold it; undo, redo and a reload keep it; seen from above nothing changes', async ({ page }, testInfo) => {
  await tellPlatform(page, 'windows')
  const errors = await openApp(page, 'app=basic&mode=3d&theme=dark')
  await viewAtRest(page)
  const drawing = await lay(page)
  await standsStill(page)
  const end = () => targetOf(page, drawing.line)
  const atFoot = await end()
  expect(atFoot).toEqual({ nodeId: drawing.depot, side: 's', offset: 0.5 })

  // To the middle of the wall: while it is in hand the handle stands there already, and let go it stays.
  const middle = await onWall(page, drawing, DEPOT.height / 2)
  await carryEnd(page, middle, {
    inHand: async () => {
      await expect.poll(async () => apart((await handle(page, 'end:target'))!, middle)).toBeLessThan(4)
      await picture(page, testInfo, '1-in-hand-half-way-up')
    },
  })
  const atMiddle = await end()
  expect(atMiddle).toEqual({ ...atFoot, rise: 0.5 })
  expect(apart((await handle(page, 'end:target'))!, middle), 'px from the end of the line to the middle of the wall').toBeLessThan(4)
  await picture(page, testInfo, '2-let-go-at-the-middle')
  await undo(page)
  expect(await end()).toEqual(atFoot)
  await redo(page)
  expect(await end()).toEqual(atMiddle)

  // Near the top of the wall: on the top.
  await carryEnd(page, await onWall(page, drawing, DEPOT.height - 7))
  const atTop = await end()
  expect(atTop).toEqual({ ...atFoot, rise: 1 })
  expect(apart((await handle(page, 'end:target'))!, await onWall(page, drawing, DEPOT.height))).toBeLessThan(4)
  await picture(page, testInfo, '3-let-go-at-the-top')
  await undo(page)
  expect(await end()).toEqual(atMiddle)
  await redo(page)
  expect(await end()).toEqual(atTop)

  // A third of the way up with Ctrl held: no place holds, the end stays where it is let go.
  const third = await onWall(page, drawing, DEPOT.height / 3)
  await carryEnd(page, third, { mod: true })
  const atThird = await end()
  expect(atThird.rise).toBeGreaterThan(0.3)
  expect(atThird.rise).toBeLessThan(0.37)
  expect(apart((await handle(page, 'end:target'))!, third)).toBeLessThan(4)
  await undo(page)
  expect(await end()).toEqual(atTop)
  await redo(page)
  expect(await end()).toEqual(atThird)

  // Back at the foot the end says no height.
  await carryEnd(page, await onWall(page, drawing, FOOT))
  expect(await end()).toEqual(atFoot)
  await picture(page, testInfo, '4-let-go-at-the-foot')
  await undo(page)
  expect(await end()).toEqual(atThird)
  await redo(page)
  expect(await end()).toEqual(atFoot)

  // A few pixels over the top edge, on the top face, the end stands at the top as it does a few pixels under it.
  const edge = await onWall(page, drawing, DEPOT.height)
  await carryEnd(page, { x: edge.x, y: edge.y - 5 })
  expect(await end()).toMatchObject({ nodeId: drawing.depot, side: 's', rise: 1 })
  await undo(page)
  expect(await end()).toEqual(atFoot)
  await carryEnd(page, { x: edge.x, y: edge.y + 5 })
  expect(await end()).toMatchObject({ nodeId: drawing.depot, side: 's', rise: 1 })
  await undo(page)
  expect(await end()).toEqual(atFoot)

  // What the browser kept comes back with the height.
  await carryEnd(page, await onWall(page, drawing, DEPOT.height / 2))
  expect(await end()).toEqual(atMiddle)
  await page.waitForTimeout(1500)
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await standsStill(page)
  expect(await end()).toEqual(atMiddle)

  // A new connector pulled out of the west dot of "Booth" and let go half way up the wall is made at that height.
  const lines = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.edges).length)
  const low = await page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].size, drawing.booth)
  const top = await seen(page, drawing.booth, 0, low.height, 0)
  const west = await seen(page, drawing.booth, -low.width / 2, low.height, 0)
  const out = apart(west, top)
  const dot = { x: west.x + (DOT_OUT * (west.x - top.x)) / out, y: west.y + (DOT_OUT * (west.y - top.y)) / out }
  await page.mouse.move(top.x, top.y, { steps: 6 })
  await page.mouse.move(dot.x, dot.y, { steps: 8 })
  await page.mouse.down()
  await expect.poll(() => ui<string | null>(page, 'gesture')).toBe('connect')
  const wall = await onWall(page, drawing, DEPOT.height / 2, -ALONG)
  await page.mouse.move((dot.x + wall.x) / 2, (dot.y + wall.y) / 2, { steps: 6 })
  await page.mouse.move(wall.x, wall.y, { steps: 6 })
  await picture(page, testInfo, '5-new-connector-in-hand')
  await page.mouse.up()
  await standsStill(page)
  const made = await page.evaluate((known) => Object.keys(window.__app.useDoc.getState().doc.edges).find((id) => id !== known)!, drawing.line)
  expect(await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.edges).length)).toBe(lines + 1)
  expect(await targetOf(page, made)).toMatchObject({ nodeId: drawing.depot, side: 's', rise: 0.5 })
  await picture(page, testInfo, '6-new-connector-made')

  // Seen from above no wall is seen: the end keeps its height along its own shape, and has none on another.
  await page.evaluate((line) => {
    window.__app.useUI.getState().setViewMode('2d')
    window.__app.runCommand('view.fit')
    window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [line] })
  }, drawing.line)
  await standsStill(page)
  await picture(page, testInfo, '7-flat-view')
  await carryEnd(page, await seen(page, drawing.depot, ALONG / 2, 0, DEPOT.depth / 2 - 4))
  const moved = await end()
  expect(moved).toMatchObject({ nodeId: drawing.depot, side: 's', rise: 0.5 })
  expect(moved.offset).toBeLessThan(0.4)
  await carryEnd(page, await seen(page, drawing.booth, 0, 0, 0))
  const away = await end()
  expect(away.nodeId).toBe(drawing.booth)
  expect('rise' in away).toBe(false)
  expect(errors).toEqual([])
})
