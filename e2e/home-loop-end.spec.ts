import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { glide } from './dotPull.ts'
import { handle, homeLoopReach, nodeCount, openApp, settled, ui, viewAtRest } from './helpers.ts'
import type { OnPage } from './helpers.ts'

/**
 * The two ends of a picked loop, on the example of a loop through three shapes: each wears a round handle, and a
 * drag of one onto another shape moves that end of the loop there, in the 2D view and in the 3D view, in both
 * interfaces. By a real pointer and real keys; what is read is what the stage draws, the loops by their ids in the
 * stage's own table.
 */

const INTERFACES = { advanced: 'app=basic&sample=loops-through', simple: 'app=basic&sample=loops-through&shell=lean' }

type Point = [x: number, y: number, z: number]
type Piece = [from: Point, to: Point]
type Flat = { x: number; z: number }
type Box = Flat & { width: number; depth: number; top: number }

interface Drawn {
  geometry: { attributes: { instanceStart: { data: { array: Float32Array } } } }
}
interface DrawnLoops {
  getObjectByName(name: string): Drawn | undefined
  userData: { homeLoopsDrawn?: Map<string, { sheaf: string; firstPiece: number; pieces: number; firstShadow: number; shadows: number }> }
}

test.use({ viewport: { width: 1280, height: 800 } })

/** The ids of the loops that the stage draws, from its own table, in the order of the alphabet. */
const loopIds = (page: Page): Promise<string[]> =>
  page.evaluate(() => [...((window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): DrawnLoops | undefined }).getObjectByName('home-loops')?.userData.homeLoopsDrawn?.keys() ?? [])].sort())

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

/** A shape of the drawing by the name on it: its id, where it stands and how large it is. Every shape of this example stands on the one layer, whose plane is at 0. */
const shapeNamed = (page: Page, name: string): Promise<Box & { id: string }> =>
  page.evaluate((label) => {
    const nodes = Object.values(window.__app.useDoc.getState().doc.nodes) as { id: string; label: string; position: Flat; size: { width: number; depth: number; height: number }; lift?: number }[]
    const { id, position, size, lift } = nodes.find((one) => one.label === label)!
    return { id, x: position.x, z: position.z, width: size.width, depth: size.depth, top: (lift ?? 0) + size.height }
  }, name)

/** Where a place of the floor, or a point over it, is on the page. */
const onPage = (page: Page, at: Flat | Point): Promise<OnPage> =>
  page.evaluate((place) => {
    const [x, y, z] = Array.isArray(place) ? place : [place.x, 0, place.z]
    const { bridge } = window.__app
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(x, y, z).project(camera)
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }, at)

const topOf = (box: Box): Point => [box.x, box.top, box.z]
/** How far a point is outside the sides of a box, seen from above: 0 on them and within. */
const outside = (box: Box, [x, , z]: Point): number => Math.hypot(Math.max(0, Math.abs(x - box.x) - box.width / 2), Math.max(0, Math.abs(z - box.z) - box.depth / 2))
/** Whether a line comes to a shape: one of its pieces ends within 3 of the outline of the shape. */
const comesTo = (pieces: Piece[], box: Box): boolean => pieces.flat().some((end) => outside(box, end) <= 3)
const hint = (page: Page) => page.locator('.chrome-status__hint')
/** A message of the app: a card in the advanced UI, the line at the foot in the simple UI. */
const said = (page: Page, text: string) => page.locator('.chrome-toast__text, .lean-said__words', { hasText: text }).first()
const steps = (page: Page): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().past.length)

/** Picks a loop by a click on its line (`dashed`: on its dashed line on the floor), at the piece of it that `far` puts first, away from every shape. */
async function pickByItsLine(page: Page, id: string, far: (point: Point) => number, dashed = false): Promise<void> {
  const drawn = await drawnAtRest(page, id)
  const middles = (dashed ? drawn.dashed : drawn.solid).map(([from, to]): Point => [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2])
  const at = await onPage(page, middles.reduce((best, point) => (far(point) > far(best) ? point : best)))
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => ui<string | null>(page, 'pickedHomeLoopId')).toBe(id)
}

/** Where the handle on an end of the picked loop is on the page, once it is drawn. */
async function gripOf(page: Page, end: 'home' | 'end'): Promise<OnPage> {
  await expect.poll(() => handle(page, `loopEnd:${end}`)).not.toBeNull()
  return (await handle(page, `loopEnd:${end}`)) as OnPage
}

/** Presses the handle on the end of the picked loop and carries it to a place of the page, the pointer still down. */
async function carryEndTo(page: Page, to: OnPage): Promise<void> {
  const from = await gripOf(page, 'end')
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await glide(page, from, to)
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`${name} UI: the end of a picked loop is dragged by its handle onto another shape: the same loop runs there, the status line says so before the release, Undo puts it back; Esc and a release on empty space leave it as it was`, async ({ page }) => {
    const errors = await openApp(page, `${query}&mode=2d`)
    await viewAtRest(page)
    const [approve, answer, ask, check, write, build] = await Promise.all(['Approve', 'Answer', 'Ask', 'Check', 'Write', 'Build'].map((label) => shapeNamed(page, label)))
    const ids = await loopIds(page)
    const shapes = await nodeCount(page)

    // The loop of two shapes is picked by a click on its line, east of both, and wears a handle on each end, on the outline of its shape.
    await pickByItsLine(page, 'h_between', ([x]) => x)
    for (const [end, shape] of [['home', approve], ['end', answer]] as const) {
      const grip = await gripOf(page, end)
      const corners = await Promise.all([onPage(page, { x: shape.x - shape.width / 2, z: shape.z - shape.depth / 2 }), onPage(page, { x: shape.x + shape.width / 2, z: shape.z + shape.depth / 2 })])
      const beyond = Math.max(corners[0].x - grip.x, grip.x - corners[1].x, corners[0].y - grip.y, grip.y - corners[1].y)
      expect(Math.abs(beyond)).toBeLessThanOrEqual(3)
    }
    const before = await homeLoopReach(page, 'h_between')

    // Carried over a shape that takes it: the status line says so, nothing is written, and the loop as it stood is not drawn meanwhile.
    await carryEndTo(page, await onPage(page, ask))
    await expect(hint(page)).toHaveText('Release to end the loop at "Ask". Esc cancels.')
    expect(await steps(page)).toBe(0)
    await expect.poll(() => loopIds(page)).toEqual(ids.filter((id) => id !== 'h_between'))
    await page.mouse.up()

    // Let go there: the same loop, still picked, comes to the new shape and no longer to the old.
    await expect.poll(() => loopIds(page)).toEqual(ids)
    await expect(hint(page)).toContainText('Loop from "Approve" to "Ask".')
    const moved = await drawnAtRest(page, 'h_between')
    expect([comesTo(moved.solid, approve), comesTo(moved.solid, ask), comesTo(moved.solid, answer)]).toEqual([true, true, false])
    const reach = await homeLoopReach(page, 'h_between')
    expect(reach?.width).toBeGreaterThan((before?.width ?? 0) + 100)
    expect([await ui(page, 'pickedHomeLoopId'), await nodeCount(page), await steps(page)]).toEqual(['h_between', shapes, 1])

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => homeLoopReach(page, 'h_between')).toEqual(before)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(() => homeLoopReach(page, 'h_between')).toEqual(reach)

    // Esc with the pointer down: as before the drag, and no step of it: one Undo then takes back the move before it.
    await carryEndTo(page, await onPage(page, answer))
    await expect(hint(page)).toHaveText('Release to end the loop at "Answer". Esc cancels.')
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await expect.poll(() => homeLoopReach(page, 'h_between')).toEqual(reach)
    expect(await steps(page)).toBe(1)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => homeLoopReach(page, 'h_between')).toEqual(before)

    // Let go on empty space, between two shapes of the west column: as before, and one message says why.
    await carryEndTo(page, await onPage(page, { x: (write.x + build.x) / 2, z: (write.z + build.z) / 2 }))
    await expect(hint(page)).toHaveText('Release on another shape to end the loop there. Esc cancels.')
    await page.mouse.up()
    await expect(said(page, 'An end needs a shape: it went back to where it was.')).toBeVisible()
    await expect.poll(() => homeLoopReach(page, 'h_between')).toEqual(before)
    expect(await steps(page)).toBe(0)

    // The loop that passes a shape, let go on that shape: it ends there and passes it no longer; Undo brings its line through the shape back.
    await pickByItsLine(page, 'h_merge', ([, , z]) => z)
    const through = await homeLoopReach(page, 'h_merge')
    await carryEndTo(page, await onPage(page, check))
    await expect(hint(page)).toHaveText('Release to end the loop at "Check". Esc cancels.')
    await page.mouse.up()
    await expect(said(page, 'The loop no longer passes "Check".')).toBeVisible()
    await expect(hint(page)).toContainText('Loop from "Write" to "Check".')
    await expect.poll(() => loopIds(page)).toEqual(ids)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(hint(page)).toContainText('Loop from "Write" to "Merge".')
    await expect.poll(() => homeLoopReach(page, 'h_merge')).toEqual(through)

    // A zone takes the end where no shape is under the pointer: laid south of the drawing, clear of every shape.
    const zone = { x: (write.x + approve.x) / 2, z: build.z + 420 }
    await page.evaluate(({ x, z }) => {
      const { useDoc, runCommand } = window.__app
      const store = useDoc.getState()
      store.addNode({ id: 'n_team', kind: 'zone', layerId: store.doc.layers[0].id, x, z, size: { width: 520, depth: 260 }, label: 'Team' })
      runCommand('view.fit')
    }, zone)
    await viewAtRest(page)
    await pickByItsLine(page, 'h_between', ([x]) => x)
    await carryEndTo(page, await onPage(page, zone))
    await expect(hint(page)).toHaveText('Release to end the loop at "Team". Esc cancels.')
    await page.mouse.up()
    await expect(hint(page)).toContainText('Loop from "Approve" to "Team".')
    await expect.poll(() => loopIds(page)).toEqual(ids)

    expect(errors).toEqual([])
  })

  test(`${name} UI: in the 3D view the end of a picked loop is dragged onto another shape and its arch and its dashed line stand between the new pair`, async ({ page }) => {
    const errors = await openApp(page, `${query}&mode=3d`)
    await viewAtRest(page)
    const [approve, answer, ask] = await Promise.all(['Approve', 'Answer', 'Ask'].map((label) => shapeNamed(page, label)))
    const ids = await loopIds(page)
    const before = await drawnAtRest(page, 'h_between')

    // Picked by a click on its dashed line on the floor, west of both shapes: its short arch is seen before the shape that it leaves.
    await pickByItsLine(page, 'h_between', ([x]) => -x, true)
    await carryEndTo(page, await onPage(page, topOf(ask)))
    await expect(hint(page)).toHaveText('Release to end the loop at "Ask". Esc cancels.')
    await page.mouse.up()

    await expect.poll(() => loopIds(page)).toEqual(ids)
    await expect(hint(page)).toContainText('Loop from "Approve" to "Ask".')
    const moved = await drawnAtRest(page, 'h_between')
    // Its arch stands between the two shapes of the new pair, higher than both, and its dashed line lies on the floor between them.
    expect([comesTo(moved.solid, approve), comesTo(moved.solid, ask), comesTo(moved.solid, answer)]).toEqual([true, true, false])
    expect(Math.max(...moved.solid.flat().map(([, y]) => y))).toBeGreaterThan(Math.max(approve.top, ask.top))
    expect([comesTo(moved.dashed, approve), comesTo(moved.dashed, ask), comesTo(moved.dashed, answer)]).toEqual([true, true, false])
    expect(Math.max(...moved.dashed.flat().map(([, y]) => y))).toBeLessThan(Math.min(approve.top, ask.top))
    expect(await ui(page, 'pickedHomeLoopId')).toBe('h_between')

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => drawnAtRest(page, 'h_between')).toEqual(before)
    expect(errors).toEqual([])
  })
}
