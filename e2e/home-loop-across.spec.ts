import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { HIDE, SHOW } from '../src/factory/words/leanLines.ts'
import { homeLoopCount, homeLoopTravellers, openApp, settled, viewAtRest } from './helpers.ts'
import { PLAY_KEY, pressChord } from './keys.ts'

/**
 * A shape that a loop passes is moved to another layer, on the example of loops that pass a third shape: the loop
 * still goes through it. In the 2D view its line stays where it was. In the 3D view the trip that stands comes
 * down on the top of the shape on its new layer and rises again from there, and where the dashed line on the floor
 * passes such a shape an upright piece stands at each side of it. What is read is what the stage draws: the
 * pieces of a loop, by its id in the stage's own table.
 */

const INTERFACES = { advanced: 'app=basic&sample=loops-through', simple: 'app=basic&sample=loops-through&shell=lean' }

type Point = [x: number, y: number, z: number]
type Piece = [from: Point, to: Point]
type Flat = { x: number; z: number }
type Box = Flat & { width: number; depth: number; base: number; top: number; layer: number }

interface Drawn {
  geometry: { attributes: { instanceStart: { data: { array: Float32Array } } } }
}
interface DrawnLoops {
  getObjectByName(name: string): Drawn | undefined
  userData: { homeLoopsDrawn?: Map<string, { sheaf: string; firstPiece: number; pieces: number; firstShadow: number; shadows: number }> }
}

/** What the stage draws of a loop right now: the pieces of its solid line and of its dashed line, each by its two ends. */
const loopDrawn = (page: Page, id: string): Promise<{ solid: Piece[]; dashed: Piece[] }> =>
  page.evaluate((loopId) => {
    const loops = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): DrawnLoops | undefined }).getObjectByName('home-loops')
    const stands = loops?.userData.homeLoopsDrawn?.get(loopId)
    const pieces = (name: string, first: number, count: number): Piece[] => {
      const all = stands && loops?.getObjectByName(`${name}:${stands.sheaf}`)?.geometry.attributes.instanceStart.data.array
      const found: Piece[] = []
      // A piece is six numbers: where it begins and where it ends.
      for (let at = first * 6; all && at < (first + count) * 6; at += 6) found.push([[all[at], all[at + 1], all[at + 2]], [all[at + 3], all[at + 4], all[at + 5]]])
      return found
    }
    return stands ? { solid: pieces('home-loop-lines', stands.firstPiece, stands.pieces), dashed: pieces('home-loop-shadows', stands.firstShadow, stands.shadows) } : { solid: [], dashed: [] }
  }, id)

/** What the stage draws of a loop once two looks in a row find the same: the count of what a frame draws stands still. */
async function drawnAtRest(page: Page, id: string): Promise<{ solid: Piece[]; dashed: Piece[] }> {
  let was = ''
  for (let look = 0; look < 200; look++) {
    const now = await loopDrawn(page, id)
    const said = JSON.stringify(now)
    if (said === was && now.solid.length > 0) return now
    was = said
    await settled(page)
  }
  throw new Error(`What the stage draws of ${id} did not come to rest.`)
}

/**
 * A shape of the drawing by its id: where it stands, how large it is, how many layers lie under its own, and how
 * high its base and its top stand. No shape of this example is taller than the room between two layers, so a
 * layer stands the Spread of the drawing over the one under it.
 */
const boxOf = (page: Page, id: string): Promise<Box> =>
  page.evaluate((nodeId) => {
    const { nodes, layers, settings } = window.__app.useDoc.getState().doc as unknown as {
      nodes: Record<string, { position: Flat; size: { width: number; depth: number; height: number }; lift?: number; layerId: string }>
      layers: { id: string }[]
      settings: { layerSpacing: number }
    }
    const { position, size, lift, layerId } = nodes[nodeId]
    const layer = layers.findIndex((one) => one.id === layerId)
    const base = layer * settings.layerSpacing + (lift ?? 0)
    return { x: position.x, z: position.z, width: size.width, depth: size.depth, base, top: base + size.height, layer }
  }, id)

/** Where a place of the floor, or a point over it, is on the page. */
const onPage = (page: Page, at: Point): Promise<{ x: number; y: number }> =>
  page.evaluate(([x, y, z]) => {
    const { bridge } = window.__app
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(x, y, z).project(camera)
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }, at)

const middleOf = ([from, to]: Piece): Point => [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2]
/** Whether a point lies under a box, further in than 2 from its sides. */
const under = (box: Box, [x, , z]: Point): boolean => Math.abs(x - box.x) < box.width / 2 - 2 && Math.abs(z - box.z) < box.depth / 2 - 2
/** How far a point is outside the sides of a box: 0 on them and within. */
const outside = (box: Box, [x, , z]: Point): number => Math.hypot(Math.max(0, Math.abs(x - box.x) - box.width / 2), Math.max(0, Math.abs(z - box.z) - box.depth / 2))
const upright = ([from, to]: Piece): boolean => from[0] === to[0] && from[2] === to[2] && from[1] !== to[1]

/** Holds that a line is cut at a shape that stands in its way from west to east: no piece has an end or its middle under the shape, and on each side of it a piece ends within 2 of its outline. */
function cutAt(pieces: Piece[], box: Box): void {
  expect(pieces.length).toBeGreaterThan(8)
  for (const piece of pieces) expect([under(box, piece[0]), under(box, piece[1]), under(box, middleOf(piece))]).toEqual([false, false, false])
  const atOutline = pieces.flat().filter((end) => outside(box, end) <= 2)
  expect([atOutline.some(([x]) => x < box.x), atOutline.some(([x]) => x > box.x)]).toEqual([true, true])
}

/** A line as the lines that it is made of: a new one begins wherever a piece does not begin where the piece before it ended. */
function linesOf(pieces: Piece[]): Piece[][] {
  const lines: Piece[][] = []
  pieces.forEach((piece, at) => {
    if (at > 0 && piece[0].every((number, axis) => number === pieces[at - 1][1][axis])) lines[lines.length - 1].push(piece)
    else lines.push([piece])
  })
  return lines
}

/** The furthest that a number of these pieces is from the same number of those; more than any line is long where they are not as many. */
function apart(now: Piece[], was: Piece[]): number {
  if (now.length !== was.length) return Infinity
  return Math.max(...now.flatMap((piece, at) => piece.flatMap((end, which) => end.map((number, axis) => Math.abs(number - was[at][which][axis])))))
}

/**
 * Holds that a solid line is two hops over the shape that its trip passes: it has one gap; the two ends at the gap
 * stand at the height of the top of that shape, within 2 of its outline and one on each side of it; no piece lies
 * over the shape; each hop stands over the straight line between its two feet at its middle; and its far ends stand at
 * the height of the tops of the two shapes of the loop.
 */
function twoHops(solid: Piece[], home: Box, passed: Box, end: Box): void {
  const hops = linesOf(solid)
  expect(hops).toHaveLength(2)
  const [lands, leaves] = [hops[0][hops[0].length - 1][1], hops[1][0][0]]
  for (const foot of [lands, leaves]) {
    expect(Math.abs(foot[1] - passed.top)).toBeLessThan(0.01)
    expect(outside(passed, foot)).toBeLessThanOrEqual(2)
    expect(under(passed, foot)).toBe(false)
  }
  expect(Math.sign(lands[0] - passed.x)).toBe(-Math.sign(leaves[0] - passed.x))
  for (const piece of solid) expect(under(passed, middleOf(piece))).toBe(false)
  const [first, last] = [hops[0][0][0], hops[1][hops[1].length - 1][1]]
  expect([first[1], last[1]].map((y) => Math.round(y * 100) / 100).sort()).toEqual([home.top, end.top].sort())
  for (const hop of hops) {
    const heights = hop.flat().map(([, y]) => y)
    expect(heights[Math.floor(heights.length / 2)]).toBeGreaterThan((heights[0] + heights[heights.length - 1]) / 2 + 20)
  }
}

const layerOf = (page: Page, id: string): Promise<number> => boxOf(page, id).then(({ layer }) => layer)
const selected = (page: Page): Promise<string[]> => page.evaluate(() => (window.__app.useUI.getState() as unknown as { selection: { nodeIds: string[] } }).selection.nodeIds)

/** One press of the pointer on the top of a shape, which selects it. */
async function pressShape(page: Page, id: string): Promise<void> {
  const box = await boxOf(page, id)
  const at = await onPage(page, [box.x, box.top, box.z])
  await page.mouse.move(at.x - 30, at.y - 20, { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 4 })
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(() => selected(page)).toEqual([id])
}

/** The row of the upper layer in the list of layers of the simple UI, with the list opened where it is closed. */
async function upperRowOfList(page: Page) {
  const list = page.locator('.lean-layers')
  if ((await list.count()) === 0) await page.locator('[data-testid="lean-foot"] [data-testid="lean-layer"]').click()
  await expect(list).toBeVisible()
  return list.locator('.lean-layers__row').first()
}

const MERGE = { id: 'h_merge', passed: 'n_check', home: 'n_write', end: 'n_merge' }
const APPROVE = { id: 'h_approve', passed: 'n_estimate', home: 'n_plan', end: 'n_approve' }

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`a shape that a loop passes is moved to another layer and the loop still goes through it: in the 2D view the line stays, in the 3D view the arch comes down on the shape on its new layer; Undo brings the layer back; a hidden layer takes the shape out of the drawn loop and not out of the loop (the ${name} UI)`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const errors = await openApp(page, `${query}&mode=2d`)
    await viewAtRest(page)
    await expect.poll(() => homeLoopCount(page)).toBe(5)
    const flat = { merge: await drawnAtRest(page, MERGE.id), approve: await drawnAtRest(page, APPROVE.id) }
    const advanced = name === 'advanced'

    await test.step('in the 2D view "Check" goes to a layer above: five loops are still drawn and the line of its loop is where it was, bent to the shape and cut at it', async () => {
      if (advanced) {
        // The list of layers: a layer is added, and its menu takes the selection.
        await page.getByRole('button', { name: 'Add layer above' }).click()
        await pressShape(page, MERGE.passed)
        await page.getByRole('button', { name: 'Layer options' }).first().click()
        await page.getByRole('menuitem', { name: 'Move selection here' }).click()
      } else {
        // The simple UI has no such row: the key of "Move selection to the layer above" makes the layer and takes the shape there.
        await pressShape(page, MERGE.passed)
        await page.keyboard.press('Shift+BracketRight')
      }
      await expect.poll(() => layerOf(page, MERGE.passed)).toBe(1)
      await viewAtRest(page)
      await expect.poll(() => homeLoopCount(page)).toBe(5)
      const now = await drawnAtRest(page, MERGE.id)
      expect(apart(now.solid, flat.merge.solid)).toBeLessThan(0.01)
      cutAt(now.solid.filter(([from]) => from[2] < -45), await boxOf(page, MERGE.passed))
    })

    await test.step('the key 3: the trip that stands is two hops, the first lands on the top of "Check" a storey over the floor of "Write" and the second leaves from there', async () => {
      await pressChord(page, '3', 'windows')
      await viewAtRest(page)
      const [home, passed, end] = [await boxOf(page, MERGE.home), await boxOf(page, MERGE.passed), await boxOf(page, MERGE.end)]
      expect(passed.top - home.top).toBe(240)
      twoHops((await drawnAtRest(page, MERGE.id)).solid, home, passed, end)
    })

    await test.step('Play: a small arrowhead is seen over each of the two hops', async () => {
      const passed = await boxOf(page, MERGE.passed)
      const seen = { before: false, after: false }
      await page.keyboard.press(PLAY_KEY)
      await expect
        .poll(
          async () => {
            // The trip out of the loop from "Write" to "Merge" runs north of its two shapes, and no other loop does: over it a tip stands above the tops of the lower layer.
            for (const { x, y, z } of (await homeLoopTravellers(page)).tips) {
              if (z > -45 || x < 0 || x > 560 || y < 40) continue
              if (x < passed.x - passed.width / 2) seen.before = true
              if (x > passed.x + passed.width / 2) seen.after = true
            }
            return seen.before && seen.after
          },
          { timeout: 30_000, intervals: [50] },
        )
        .toBe(true)
      await page.keyboard.press(PLAY_KEY)
    })

    await test.step('one Undo: "Check" stands on its first layer again, the trip that stands is still two hops, with every foot at the height of the tops of that layer, and five loops are drawn', async () => {
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(() => layerOf(page, MERGE.passed)).toBe(0)
      await viewAtRest(page)
      const [home, passed, end] = [await boxOf(page, MERGE.home), await boxOf(page, MERGE.passed), await boxOf(page, MERGE.end)]
      expect([passed.top, end.top]).toEqual([home.top, home.top])
      twoHops((await drawnAtRest(page, MERGE.id)).solid, home, passed, end)
      await expect.poll(() => homeLoopCount(page)).toBe(5)
    })

    let lifted: Piece[] = []
    await test.step('"Estimate", which another loop passes on the trip that lies, goes to the layer above by its key: the dashed line is cut under it and an upright dashed piece stands at each side of it, from the floor to the height of its base', async () => {
      await pressShape(page, APPROVE.passed)
      await page.keyboard.press('Shift+BracketRight')
      await expect.poll(() => layerOf(page, APPROVE.passed)).toBe(1)
      await viewAtRest(page)
      const passed = await boxOf(page, APPROVE.passed)
      lifted = (await drawnAtRest(page, APPROVE.id)).dashed
      const lying = lifted.filter((piece) => !upright(piece))
      const floor = Math.min(...lying.flat().map(([, y]) => y))
      expect(lying.flat().every(([, y]) => y === floor)).toBe(true)
      cutAt(lying, passed)
      const pieces = lifted.filter(upright)
      expect(pieces).toHaveLength(2)
      for (const [from, to] of pieces) {
        expect([from[1], Math.round(to[1] * 100) / 100]).toEqual([floor, passed.base])
        expect(outside(passed, from)).toBeLessThanOrEqual(2)
      }
      expect(Math.sign(pieces[0][0][0] - passed.x)).toBe(-Math.sign(pieces[1][0][0] - passed.x))
    })

    await test.step('the layer of "Estimate" is hidden: five loops are still drawn and the dashed line has no upright piece and no gap; shown again, the line is that of a moment before', async () => {
      if (advanced) await page.getByRole('button', { name: /^Hide layer/ }).first().click()
      else await (await upperRowOfList(page)).getByRole('button', { name: HIDE, exact: true }).click()
      await viewAtRest(page)
      await expect.poll(() => homeLoopCount(page)).toBe(5)
      await expect.poll(async () => (await loopDrawn(page, APPROVE.id)).dashed.filter(upright).length).toBe(0)
      expect(linesOf((await drawnAtRest(page, APPROVE.id)).dashed)).toHaveLength(1)
      if (advanced) await page.getByRole('button', { name: /^Show layer/ }).first().click()
      else {
        await (await upperRowOfList(page)).getByRole('button', { name: SHOW, exact: true }).click()
        await page.keyboard.press('Escape')
      }
      await viewAtRest(page)
      await expect.poll(async () => (await loopDrawn(page, APPROVE.id)).dashed.filter(upright).length).toBe(2)
      expect((await drawnAtRest(page, APPROVE.id)).dashed).toEqual(lifted)
    })

    await test.step('the key 2: the two loops lie as they lay before the first move', async () => {
      await pressChord(page, '2', 'windows')
      await viewAtRest(page)
      expect(apart((await drawnAtRest(page, MERGE.id)).solid, flat.merge.solid)).toBeLessThan(0.01)
      expect(apart((await drawnAtRest(page, APPROVE.id)).solid, flat.approve.solid)).toBeLessThan(0.01)
    })
    expect(errors).toEqual([])
  })
}
