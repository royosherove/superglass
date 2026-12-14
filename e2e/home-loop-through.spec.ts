import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, homeLoopCount, openApp, settled, ui, viewAtRest, wayBackAsArch } from './helpers.ts'
import { PLAY_KEY, pressChord } from './keys.ts'

/**
 * A loop that passes a third shape, on the example made for it: its line is drawn through the shape in the 2D view
 * and on the floor in the 3D view, follows the shape when it is dragged, plays through it, and a click on the bent
 * line picks it. In the 3D view the trip that stands comes down on the top of the shape and rises again: two hops,
 * which a click finds, Play runs over and the switch between the views turns. What is read is what the stage
 * draws: the pieces of a loop, by its id in the stage's own table.
 */

const INTERFACES = { advanced: 'app=basic&sample=loops-through', simple: 'app=basic&sample=loops-through&shell=lean' }

type Point = [x: number, y: number, z: number]
type Piece = [from: Point, to: Point]
type Flat = { x: number; z: number }
type Box = Flat & { width: number; depth: number; top: number }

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
    const { position, size, lift } = window.__app.useDoc.getState().doc.nodes[nodeId] as { position: Flat; size: { width: number; depth: number; height: number }; lift?: number }
    // Every shape of this example stands on the one layer, whose plane is at 0.
    return { x: position.x, z: position.z, width: size.width, depth: size.depth, top: (lift ?? 0) + size.height }
  }, id)

/** Where a place of the floor, or a point over it, is on the page. */
const onPage = (page: Page, at: Flat | Point): Promise<{ x: number; y: number }> =>
  page.evaluate((place) => {
    const [x, y, z] = Array.isArray(place) ? place : [place.x, 0, place.z]
    const { bridge } = window.__app
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(x, y, z).project(camera)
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

/** A solid line as the lines that it is made of: a new one begins wherever a piece does not begin where the piece before it ended. */
function linesOf(solid: Piece[]): Piece[][] {
  const lines: Piece[][] = []
  solid.forEach((piece, at) => {
    if (at > 0 && piece[0].every((number, axis) => number === solid[at - 1][1][axis])) lines[lines.length - 1].push(piece)
    else lines.push([piece])
  })
  return lines
}

const highestOf = (line: Piece[]): Point => line.flat().reduce((highest, point) => (point[1] > highest[1] ? point : highest))

/**
 * The highest point of a line that is seen clear of every shape, or null: the sight through it meets no shape,
 * each taken as a box that is 4 wider on every side. A press where a shape is seen is that shape's, before the
 * line or behind it, so a line is picked where it is seen clear. A low hop that runs toward the eye is seen
 * before the shape that it leaves for most of its way.
 */
const highestSeenClear = (page: Page, line: Piece[]): Promise<Point | null> =>
  page.evaluate((points) => {
    const camera = window.__app.bridge.root!.camera
    camera.updateMatrixWorld()
    const nodes = Object.values(window.__app.useDoc.getState().doc.nodes) as { position: Flat; size: { width: number; depth: number; height: number }; lift?: number }[]
    const boxes = nodes.map(({ position, size, lift }) => ({
      least: [position.x - size.width / 2 - 4, (lift ?? 0) - 4, position.z - size.depth / 2 - 4],
      most: [position.x + size.width / 2 + 4, (lift ?? 0) + size.height + 4, position.z + size.depth / 2 + 4],
    }))
    const clear = points.filter(([x, y, z]) => {
      // The sight through the point, from the near side of what the camera sees to the far side.
      const seen = camera.position.clone().set(x, y, z).project(camera)
      const [from, to] = [-1, 1].map((depth) => seen.clone().setZ(depth).unproject(camera).toArray())
      return boxes.every(({ least, most }) => {
        let [enters, leaves] = [0, 1]
        for (let axis = 0; axis < 3; axis++) {
          const run = to[axis] - from[axis]
          const [one, other] = [(least[axis] - from[axis]) / run, (most[axis] - from[axis]) / run]
          enters = Math.max(enters, Math.min(one, other))
          leaves = Math.min(leaves, Math.max(one, other))
        }
        return enters > leaves
      })
    })
    return clear.length > 0 ? clear.reduce((highest, point) => (point[1] > highest[1] ? point : highest)) : null
  }, line.flat())
/** Whether a number lies between two others, or within 45 of them: a little over half a shape. */
const between = (value: number, one: number, other: number): boolean => value > Math.min(one, other) - 45 && value < Math.max(one, other) + 45

/** Holds that a line is one arch between two shapes: it rises once and comes down once, and its highest point is over the floor between the two. */
function oneArch(line: Piece[], floor: number, from: Box, to: Box): void {
  const points = line.flat()
  const top = highestOf(line)
  expect(top[1]).toBeGreaterThan(floor + 30)
  expect([between(top[0], from.x, to.x), between(top[2], from.z, to.z)]).toEqual([true, true])
  let fell = false
  for (let at = 1; at < points.length; at++) {
    const rise = points[at][1] - points[at - 1][1]
    if (rise < -0.01) fell = true
    expect(fell && rise > 0.01).toBe(false)
  }
}

/**
 * Holds that a solid line is two hops over the shape that its trip passes: it has one gap; the two ends at the gap
 * stand at the height of the top of that shape, within 2 of its outline and one on each side of it; no piece lies
 * over the shape; and each hop is one arch between its own two shapes.
 */
function twoHops(solid: Piece[], floor: number, home: Box, passed: Box, end: Box): void {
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
  // The trip runs from one of its two shapes to the other: whichever the first hop leaves, the second lands on the other.
  const first = Math.abs(hops[0][0][0][0] - home.x) < Math.abs(hops[0][0][0][0] - end.x) ? home : end
  oneArch(hops[0], floor, first, passed)
  oneArch(hops[1], floor, passed, first === home ? end : home)
}

interface Passing {
  id: string
  passed: string
  home: string
  end: string
}

/**
 * In the 3D view: the loop `lying` passes its shape on the trip that lies, so its dashed line on the floor is cut at
 * that shape and its standing trip is one arch; the loop `hopping` passes its shape on the trip that stands, which
 * is two hops, and its dashed line has no gap; and the loop of two shapes is one arch.
 */
async function floorCutAndHops(page: Page, lying: Passing, hopping: Passing): Promise<void> {
  const { solid, dashed } = await drawnAtRest(page, lying.id)
  const floor = Math.min(...dashed.flat().map(([, y]) => y))
  expect(dashed.flat().every(([, y]) => y === floor)).toBe(true)
  cutAt(dashed, await boxOf(page, lying.passed))
  expect(linesOf(solid)).toHaveLength(1)
  oneArch(solid, floor, await boxOf(page, lying.home), await boxOf(page, lying.end))
  const other = await drawnAtRest(page, hopping.id)
  twoHops(other.solid, floor, await boxOf(page, hopping.home), await boxOf(page, hopping.passed), await boxOf(page, hopping.end))
  for (let at = 1; at < other.dashed.length; at++) expect(other.dashed[at][0]).toEqual(other.dashed[at - 1][1])
  const two = await drawnAtRest(page, 'h_between')
  expect(linesOf(two.solid)).toHaveLength(1)
  oneArch(two.solid, floor, await boxOf(page, 'n_approve'), await boxOf(page, 'n_answer'))
}

interface HopFrame {
  tops: number[]
  over: number
}

/**
 * Notes, in the page, what every frame that the stage draws from now on holds of the solid line of a loop, read
 * right after the frame is drawn: the highest point of each of its lines, and how many of its pieces have their
 * middle over this shape. `notedFrames` ends it.
 */
const noteFrames = (page: Page, id: string, passed: Box): Promise<void> =>
  page.evaluate(
    ([loopId, box]) => {
      const root = window.__app.bridge.root!
      const frames: HopFrame[] = []
      const draw = root.gl.render
      root.gl.render = function (this: typeof root.gl, ...frame: Parameters<typeof draw>) {
        draw.apply(this, frame)
        const loops = (root.scene as unknown as { getObjectByName(name: string): DrawnLoops | undefined }).getObjectByName('home-loops')
        const stands = loops?.userData.homeLoopsDrawn?.get(loopId)
        const all = stands && loops?.getObjectByName(`home-loop-lines:${stands.sheaf}`)?.geometry.attributes.instanceStart.data.array
        if (!stands || !all) return
        const noted: HopFrame = { tops: [], over: 0 }
        for (let piece = 0; piece < stands.pieces; piece++) {
          const at = (stands.firstPiece + piece) * 6
          const goesOn = piece > 0 && all[at] === all[at - 3] && all[at + 1] === all[at - 2] && all[at + 2] === all[at - 1]
          if (!goesOn) noted.tops.push(-Infinity)
          noted.tops[noted.tops.length - 1] = Math.max(noted.tops[noted.tops.length - 1], all[at + 1], all[at + 4])
          const [x, z] = [(all[at] + all[at + 3]) / 2, (all[at + 2] + all[at + 5]) / 2]
          if (Math.abs(x - box.x) < box.width / 2 - 2 && Math.abs(z - box.z) < box.depth / 2 - 2) noted.over++
        }
        frames.push(noted)
      }
      ;(window as unknown as { __hopFrames: () => HopFrame[] }).__hopFrames = () => {
        root.gl.render = draw
        return frames
      }
    },
    [id, passed] as const,
  )

const notedFrames = (page: Page): Promise<HopFrame[]> => page.evaluate(() => (window as unknown as { __hopFrames: () => HopFrame[] }).__hopFrames())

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

    await test.step('in the 3D view as the app opens, with the way out as the arch: the dashed line of a way back is cut at the shape it passes, a way out that passes a shape is two hops that come down on its top, and a trip that passes none is one arch', async () => {
      await pressChord(page, '3', 'windows')
      await viewAtRest(page)
      await floorCutAndHops(page, APPROVE, MERGE)
    })
    expect(errors).toEqual([])

    await test.step('with the way back kept as the arch: the dashed line of a way out is cut at the shape it passes, a way back that passes a shape is two hops that come down on its top, and a trip that passes none is one arch', async () => {
      await wayBackAsArch(page)
      const again = await openApp(page, `${query}&mode=3d`)
      await viewAtRest(page)
      await expect.poll(() => homeLoopCount(page)).toBe(5)
      await floorCutAndHops(page, MERGE, APPROVE)
      expect(again).toEqual([])
    })
  })

  test(`in the 3D view the arch of a loop that passes a third shape hops from shape to shape: a click on either hop picks the loop, Play goes over both hops and rests on neither, and the keys 2 and 3 turn the hops between the views (the ${name} UI)`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const errors = await openApp(page, `${query}&mode=3d`)
    await viewAtRest(page)
    await expect.poll(() => homeLoopCount(page)).toBe(5)
    const picked = (id: string | null) => expect.poll(() => ui<string | null>(page, 'pickedHomeLoopId')).toBe(id)
    const atRest = await drawnAtRest(page, MERGE.id)
    const passed = await boxOf(page, MERGE.passed)
    const floor = Math.min(...atRest.dashed.flat().map(([, y]) => y))
    const hops = linesOf(atRest.solid)
    expect(hops).toHaveLength(2)

    await test.step('a click on the highest point of the first hop picks the loop and Escape lets it go, the same on the second hop at its highest point that is seen clear of every shape, and a click 40 pixels beside a highest point picks nothing', async () => {
      // The first hop is seen clear at its very top. The short second hop is low and wider than it is high.
      expect(await highestSeenClear(page, hops[0])).toEqual(highestOf(hops[0]))
      const [low, wide] = [highestOf(hops[1])[1] - passed.top, Math.hypot(hops[1][hops[1].length - 1][1][0] - hops[1][0][0][0], hops[1][hops[1].length - 1][1][2] - hops[1][0][0][2])]
      expect(low).toBeGreaterThan(0.3 * wide)
      expect(low).toBeLessThan(0.5 * wide)
      for (const hop of hops) {
        const clear = await highestSeenClear(page, hop)
        if (!clear) throw new Error('No point of a hop is seen clear of every shape.')
        expect(clear[1]).toBeGreaterThan(passed.top + 5)
        const at = await onPage(page, clear)
        await picked(null)
        await page.mouse.click(at.x, at.y)
        await picked(MERGE.id)
        await page.keyboard.press('Escape')
        await picked(null)
      }
      const beside = await onPage(page, highestOf(hops[0]))
      await page.mouse.click(beside.x, beside.y - 40)
      await settled(page)
      await picked(null)
    })

    await test.step('Play: a small arrowhead is seen above the floor over the stretch before the passed shape and over the stretch after it, never over the top of that shape, and none stands still over twenty frames', async () => {
      await page.keyboard.press(PLAY_KEY)
      const seen = await page.evaluate(
        ([box, floorAt]) =>
          new Promise<{ before: number; after: number; over: number; stood: number; frames: number }>((resolve) => {
            const loops = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): DrawnLoops | undefined }).getObjectByName('home-loops')!
            const seen = { before: 0, after: 0, over: 0, stood: 0, frames: 0 }
            // For each small arrowhead that is drawn: where its tip was in each of its last frames in a row.
            const runs = new Map<string, Point[]>()
            const look = (): void => {
              const now = new Set<string>()
              for (const mesh of loops.children) {
                if (!mesh.name.startsWith('home-loop-travellers:') || !mesh.visible) continue
                const placed = mesh.instanceMatrix.array
                for (let first = 0; first < mesh.count * 16; first += 16) {
                  if (Math.hypot(placed[first + 4], placed[first + 5], placed[first + 6]) === 0) continue
                  const [x, y, z] = [placed[first + 12], placed[first + 13], placed[first + 14]]
                  const which = `${mesh.name}:${first}`
                  now.add(which)
                  const run = [...(runs.get(which) ?? []), [x, y, z] as Point].slice(-21)
                  runs.set(which, run)
                  if (run.length === 21 && Math.hypot(x - run[0][0], y - run[0][1], z - run[0][2]) < 0.5) seen.stood++
                  if (Math.abs(x - box.x) < box.width / 2 - 1 && Math.abs(z - box.z) < box.depth / 2 - 1) seen.over++
                  // The trip out of the loop from "Write" to "Merge" runs north of its two shapes, and no other loop does: over it a tip stands above the floor.
                  if (z > -45 || x < 0 || x > 560 || y < floorAt + 10) continue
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
        [passed, floor] as const,
      )
      expect(seen.before).toBeGreaterThanOrEqual(20)
      expect(seen.after).toBeGreaterThanOrEqual(20)
      expect([seen.over, seen.stood]).toEqual([0, 0])
      await page.keyboard.press(PLAY_KEY)
    })

    await test.step('the key 2 lays the hops down and the key 3 stands them up again: in every frame the highest point of each hop goes one way only and no piece lies over the passed shape, and at rest the loop is what it was, to the number', async () => {
      await viewAtRest(page)
      const through = async (key: string): Promise<HopFrame[]> => {
        await noteFrames(page, MERGE.id, passed)
        await pressChord(page, key, 'windows')
        await viewAtRest(page)
        await drawnAtRest(page, MERGE.id)
        await settled(page)
        return notedFrames(page)
      }
      /** The frames in which the two hops are drawn, each by the highest points of the two. */
      const turning = (frames: HopFrame[]): number[][] => frames.filter(({ tops }) => tops.length === 2 && Math.max(...tops) > floor + 0.01).map(({ tops }) => tops)
      const down = await through('2')
      const lying = turning(down)
      expect(lying.length).toBeGreaterThan(3)
      expect(down.every(({ over }) => over === 0)).toBe(true)
      for (let at = 1; at < lying.length; at++) expect([lying[at][0] <= lying[at - 1][0] + 0.01, lying[at][1] <= lying[at - 1][1] + 0.01]).toEqual([true, true])
      // In the 2D view the whole line lies on the floor.
      expect(Math.max(...down[down.length - 1].tops)).toBeCloseTo(floor, 3)
      const up = await through('3')
      const standing = turning(up)
      expect(standing.length).toBeGreaterThan(3)
      expect(up.every(({ over }) => over === 0)).toBe(true)
      for (let at = 1; at < standing.length; at++) expect([standing[at][0] >= standing[at - 1][0] - 0.01, standing[at][1] >= standing[at - 1][1] - 0.01]).toEqual([true, true])
      expect(await drawnAtRest(page, MERGE.id)).toEqual(atRest)
    })
    expect(errors).toEqual([])
  })
}
