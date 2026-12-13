import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, homeLoopCount, openApp, settled, ui, viewAtRest, wayBackAsArch } from './helpers.ts'
import { PLAY_KEY, pressChord } from './keys.ts'

/**
 * A loop that passes a third shape, on the example made for it: its line is drawn through the shape in the 2D view
 * and on the floor in the 3D view, follows the shape when it is dragged, plays through it, and a click on the bent
 * line picks it. What is read is what the stage draws: the pieces of a loop, by its id in the stage's own table.
 */

const INTERFACES = { advanced: 'app=basic&sample=loops-through', simple: 'app=basic&sample=loops-through&shell=lean' }

type Point = [x: number, y: number, z: number]
type Piece = [from: Point, to: Point]
type Flat = { x: number; z: number }
type Box = Flat & { width: number; depth: number }

interface Drawn {
  name: string
  geometry: { attributes: { instanceStart: { data: { array: Float32Array } } } }
  instanceMatrix: { array: Float32Array }
  count: number
  visible: boolean
}
interface DrawnLoops {
  children: Drawn[]
  getObjectByName(name: string): Drawn | undefined
  userData: { homeLoopsDrawn?: Map<string, { sheaf: string; firstPiece: number; pieces: number; firstShadow: number; shadows: number }> }
}

/** The ids of the loops that the stage draws, from its own table. */
const loopIds = (page: Page): Promise<string[]> =>
  page.evaluate(() => [...((window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): DrawnLoops | undefined }).getObjectByName('home-loops')?.userData.homeLoopsDrawn?.keys() ?? [])])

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
  for (let look = 0; look < 100; look++) {
    const now = await loopDrawn(page, id)
    const said = JSON.stringify(now)
    if (said === was && now.solid.length > 0) return now
    was = said
    await settled(page)
  }
  throw new Error(`What the stage draws of ${id} did not come to rest.`)
}

/** A shape of the drawing by its id: where it stands and how large it is. */
const boxOf = (page: Page, id: string): Promise<Box> =>
  page.evaluate((nodeId) => {
    const { position, size } = window.__app.useDoc.getState().doc.nodes[nodeId] as { position: Flat; size: { width: number; depth: number } }
    return { x: position.x, z: position.z, width: size.width, depth: size.depth }
  }, id)

/** Where a place of the floor is on the page. */
const onPage = (page: Page, at: Flat): Promise<{ x: number; y: number }> =>
  page.evaluate(({ x, z }) => {
    const { bridge } = window.__app
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(x, 0, z).project(camera)
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }, at)

const middleOf = ([from, to]: Piece): Point => [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2]
/** Whether a point lies under a box, further in than `inside` from its sides. */
const under = (box: Box, [x, , z]: Point, inside = 2): boolean => Math.abs(x - box.x) < box.width / 2 - inside && Math.abs(z - box.z) < box.depth / 2 - inside
/** How far a point is outside the sides of a box: 0 on them and within. */
const outside = (box: Box, [x, , z]: Point): number => Math.hypot(Math.max(0, Math.abs(x - box.x) - box.width / 2), Math.max(0, Math.abs(z - box.z) - box.depth / 2))

/** Holds that a line is cut at a shape that stands in its way from west to east: no piece has an end or its middle under the shape, and on each side of it a piece ends within 2 of its outline. */
function cutAt(pieces: Piece[], box: Box): void {
  expect(pieces.length).toBeGreaterThan(8)
  for (const piece of pieces) expect([under(box, piece[0]), under(box, piece[1]), under(box, middleOf(piece))]).toEqual([false, false, false])
  const atOutline = pieces.flat().filter((end) => outside(box, end) <= 2)
  expect([atOutline.some(([x]) => x < box.x), atOutline.some(([x]) => x > box.x)]).toEqual([true, true])
}

/** Holds that a solid line is one arch between two shapes: it rises once and comes down once, and its highest point is over the floor between the two. */
function oneArch(solid: Piece[], floor: number, home: Box, end: Box): void {
  const points = solid.flat()
  const top = points.reduce((highest, point) => (point[1] > highest[1] ? point : highest))
  expect(top[1]).toBeGreaterThan(floor + 30)
  expect(top[0]).toBeGreaterThan(Math.min(home.x, end.x))
  expect(top[0]).toBeLessThan(Math.max(home.x, end.x))
  let fell = false
  for (let at = 1; at < points.length; at++) {
    const rise = points[at][1] - points[at - 1][1]
    if (rise < -0.01) fell = true
    expect(fell && rise > 0.01).toBe(false)
  }
}

/** In the 3D view: the loop `lying` has its dashed line on the floor cut at the shape `passed`, and its other half and the standing half of the loop `over` are each one arch. */
async function floorCutAndOneArch(page: Page, lying: { id: string; passed: string; home: string; end: string }, over: { id: string; home: string; end: string }): Promise<void> {
  const { solid, dashed } = await drawnAtRest(page, lying.id)
  const floor = Math.min(...dashed.flat().map(([, y]) => y))
  expect(dashed.flat().every(([, y]) => y === floor)).toBe(true)
  cutAt(dashed, await boxOf(page, lying.passed))
  oneArch(solid, floor, await boxOf(page, lying.home), await boxOf(page, lying.end))
  const other = await drawnAtRest(page, over.id)
  oneArch(other.solid, floor, await boxOf(page, over.home), await boxOf(page, over.end))
  // The half of that loop that lies passes no shape: its dashed line has no gap.
  for (let at = 1; at < other.dashed.length; at++) expect(other.dashed[at][0]).toEqual(other.dashed[at - 1][1])
}

const MERGE = { id: 'h_merge', passed: 'n_check', home: 'n_write', end: 'n_merge' }
const APPROVE = { id: 'h_approve', passed: 'n_estimate', home: 'n_plan', end: 'n_approve' }

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`a loop that passes a third shape is drawn through it in the 2D view and on the floor in 3D; the line follows the shape when it is dragged; Play runs through it; a click on the bent line picks the loop (the ${name} UI)`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const errors = await openApp(page, `${query}&mode=2d`)
    await viewAtRest(page)
    await expect.poll(() => homeLoopCount(page)).toBe(5)
    expect((await loopIds(page)).sort()).toEqual(['h_answer', 'h_approve', 'h_between', 'h_merge', 'h_ship'])
    const picked = (id: string | null) => expect.poll(() => ui<string | null>(page, 'pickedHomeLoopId')).toBe(id)

    const before = await drawnAtRest(page, MERGE.id)
    const two = await drawnAtRest(page, 'h_between')
    const stood = await boxOf(page, MERGE.passed)
    await test.step('in the 2D view the line is drawn up to the outline of the third shape and on from its far side, and no piece of it lies under the shape', async () => {
      cutAt(before.solid, stood)
      // On the trip back the same loop passes no shape: that half has no gap.
      const back = before.solid.filter((piece) => middleOf(piece)[2] > 45)
      for (let at = 1; at < back.length; at++) expect(back[at][0]).toEqual(back[at - 1][1])
    })

    let bent = before
    await test.step('the third shape is dragged 120 across the loop: the line is at its outline again on both sides, and a loop of two of the same drawing has not moved by a number', async () => {
      await drag(page, await onPage(page, stood), await onPage(page, { x: stood.x, z: stood.z - 120 }))
      await viewAtRest(page)
      const moved = await boxOf(page, MERGE.passed)
      expect(Math.abs(moved.x - stood.x)).toBeLessThan(15)
      expect(Math.abs(moved.z - (stood.z - 120))).toBeLessThan(15)
      bent = await drawnAtRest(page, MERGE.id)
      cutAt(bent.solid, moved)
      expect(await drawnAtRest(page, 'h_between')).toEqual(two)
    })

    await test.step('a click on a piece of the bent line that lies further than 20 from the line of before picks the loop, and Escape lets it go', async () => {
      // The dragged shape is let go first, so that nothing of its selection lies over the line.
      await page.keyboard.press('Escape')
      const moved = await boxOf(page, MERGE.passed)
      const was = before.solid.flat()
      const far = bent.solid.map(middleOf).filter((point) => outside(moved, point) > 40 && Math.min(...was.map(([x, , z]) => Math.hypot(point[0] - x, point[2] - z))) > 20)
      expect(far.length).toBeGreaterThan(0)
      const [x, , z] = far.reduce((best, point) => (outside(moved, point) > outside(moved, best) ? point : best))
      const at = await onPage(page, { x, z })
      await picked(null)
      await page.mouse.click(at.x, at.y)
      await picked(MERGE.id)
      await page.keyboard.press('Escape')
      await picked(null)
    })

    await test.step('one Undo: the line of before', async () => {
      await page.keyboard.press('ControlOrMeta+z')
      await viewAtRest(page)
      expect(await boxOf(page, MERGE.passed)).toEqual(stood)
      expect(await drawnAtRest(page, MERGE.id)).toEqual(before)
    })

    await test.step('Play: a small arrowhead is seen on the stretch before the third shape and on the stretch after it, never under it, and none stands still over twenty frames', async () => {
      await page.keyboard.press(PLAY_KEY)
      const seen = await page.evaluate(
        (box) =>
          new Promise<{ before: number; after: number; under: number; stood: number; frames: number }>((resolve) => {
            const loops = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): DrawnLoops | undefined }).getObjectByName('home-loops')!
            const seen = { before: 0, after: 0, under: 0, stood: 0, frames: 0 }
            // For each small arrowhead that is drawn: where it was in each of its last frames in a row.
            const runs = new Map<string, Flat[]>()
            const look = (): void => {
              const now = new Set<string>()
              for (const mesh of loops.children) {
                if (!mesh.name.startsWith('home-loop-travellers:') || !mesh.visible) continue
                const placed = mesh.instanceMatrix.array
                for (let first = 0; first < mesh.count * 16; first += 16) {
                  if (Math.hypot(placed[first + 4], placed[first + 5], placed[first + 6]) === 0) continue
                  const [x, z] = [placed[first + 12], placed[first + 14]]
                  const which = `${mesh.name}:${first}`
                  now.add(which)
                  const run = [...(runs.get(which) ?? []), { x, z }].slice(-21)
                  runs.set(which, run)
                  if (run.length === 21 && Math.hypot(x - run[0].x, z - run[0].z) < 0.5) seen.stood++
                  if (Math.abs(x - box.x) < box.width / 2 - 1 && Math.abs(z - box.z) < box.depth / 2 - 1) seen.under++
                  // The trip out of the loop from "Write" to "Merge" runs north of its two shapes, and no other loop does.
                  if (z > -45 || x < 0 || x > 560) continue
                  if (x < box.x - box.width / 2) seen.before++
                  if (x > box.x + box.width / 2) seen.after++
                }
              }
              for (const which of [...runs.keys()]) if (!now.has(which)) runs.delete(which)
              if (++seen.frames < 900 && (seen.before < 20 || seen.after < 20)) requestAnimationFrame(look)
              else resolve(seen)
            }
            requestAnimationFrame(look)
          }),
        stood,
      )
      expect(seen.before).toBeGreaterThanOrEqual(20)
      expect(seen.after).toBeGreaterThanOrEqual(20)
      expect([seen.under, seen.stood]).toEqual([0, 0])
      await page.keyboard.press(PLAY_KEY)
    })

    await test.step('in the 3D view as the app opens, with the way out as the arch: the dashed line of a way back is cut at the shape it passes, and each standing half is one arch', async () => {
      await pressChord(page, '3', 'windows')
      await viewAtRest(page)
      await floorCutAndOneArch(page, APPROVE, MERGE)
    })
    expect(errors).toEqual([])

    await test.step('with the way back kept as the arch: the dashed line of a way out is cut at the shape it passes, and each standing half is one arch', async () => {
      await wayBackAsArch(page)
      const again = await openApp(page, `${query}&mode=3d`)
      await viewAtRest(page)
      await expect.poll(() => homeLoopCount(page)).toBe(5)
      await floorCutAndOneArch(page, MERGE, APPROVE)
      expect(again).toEqual([])
    })
  })
}
