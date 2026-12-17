import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { chordOf, openApp, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'
import { openUnder, shapeMenu } from './shape-menu.ts'

/**
 * A shape that stands in another place from a later phase on: while that phase is shown the stage draws it
 * there, as an export of the phase does; a drag and the arrow keys move it from that phase on, and a handle that
 * resizes writes nothing there. On the example "Ticket to pull
 * request in three phases" with classic shapes, in which a file says that "Review" stands south of its row from
 * "Pilot" on; opened by File, Open diagram, in the view "Phases", in both interfaces, with a real pointer and
 * real keys. What the stage draws is read from the scene.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=ticket-in-three-phases&view=phases&mode=2d'
const INTERFACES = [
  ['the classic UI', ''],
  ['the simple UI', '&shell=lean'],
] as const
/** How far south of its row "Review" stands from "Pilot" on: in sight in both interfaces, and clear of the dot under its name. */
const SOUTH = 132
/** The reviewer as a classic shape: half its width and half its depth. */
const HALF = { width: 32, depth: 36 }
const refused = (act: string): string => `From “Pilot” on this shape stands in another place. Show an earlier phase to ${act} it.`
/** How far north of the row the bend points lie that a file lays on the connector from "Review" to "Manual deploy": the reach of the line tells them. */
const NORTH = 120
const ROUTED_AFRESH = 'From “Pilot” on an end of this connector stands elsewhere. Show an earlier phase to bend it.'
const TIDY_REFUSED = 'From “Pilot” on an end of a connector stands elsewhere. Show an earlier phase to tidy them.'
/** The line of the options of "Review" under "About it", and the button beside it. */
const MOVED_LINE = 'From “Pilot” on: moved.'
const TAKE_IT_BACK = 'Take it back'
/** The key of Undo as the page says it, on the keyboard of the machine that the browser runs on. */
const UNDO_KEY = process.platform === 'darwin' ? '⌘Z' : 'Ctrl+Z'

type Place = { x: number; z: number }
const phase = (page: Page, name: string) => page.getByTestId('phase-bar').getByRole('radio', { name, exact: true })
const text = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
const stepsOfUndo = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState() as unknown as { past: unknown[] }).past.length)
const selected = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)
const selectedLines = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.edgeIds)
/** The sentence at the left of the status bar, in both interfaces. */
const statusLine = (page: Page) => page.locator('.chrome-status__hint')
/** The name of a command, as the list of commands has it. */
const titleOf = (page: Page, command: string) => page.evaluate((id) => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === id)!.title, command)
/** What the app said since it was last asked: each sentence, and the list is emptied. */
const saidSince = (page: Page) =>
  page.evaluate(() => {
    const said = (window.__app.useUI.getState() as unknown as { toasts: Array<{ message: string }> }).toasts.map((toast) => toast.message)
    window.__app.useUI.setState({ toasts: [] } as never)
    return said
  })
/** Where the file has a shape. */
const inFile = (page: Page, id: string): Promise<Place> =>
  page.evaluate((nodeId) => {
    const { x, z } = (window.__app.useDoc.getState().doc.nodes[nodeId] as { position: Place }).position
    return { x, z }
  }, id)

type Scene = {
  getObjectByName(name: string): { position: Place; traverse(visit: (child: { geometry?: { attributes?: { instanceStart?: { data: { array: Float32Array } } } } }) => void): void } | undefined
}
/** Where the stage draws the body of a shape, with the name on it and its frame. */
const drawnAt = (page: Page, id: string): Promise<Place | null> =>
  page.evaluate((nodeId) => {
    const group = (window.__app.bridge.root!.scene as unknown as Scene).getObjectByName(`node:${nodeId}`)
    return group ? { x: Math.round(group.position.x), z: Math.round(group.position.z) } : null
  }, id)

interface Reach {
  west: number
  east: number
  north: number
  south: number
}
/** How far the line of a connector reaches as the stage draws it. */
const lineReach = (page: Page, id: string): Promise<Reach | null> =>
  page.evaluate((edgeId) => {
    const group = (window.__app.bridge.root!.scene as unknown as Scene).getObjectByName(`edge:${edgeId}`)
    const east: number[] = []
    const south: number[] = []
    group?.traverse((child) => {
      const held = child.geometry?.attributes?.instanceStart?.data.array
      for (let at = 0; held && at < held.length; at += 3) {
        east.push(held[at])
        south.push(held[at + 2])
      }
    })
    return east.length === 0 ? null : { west: Math.min(...east), east: Math.max(...east), north: Math.min(...south), south: Math.max(...south) }
  }, id)
/** The middle of the longest straight piece of a connector's line as the stage draws it. */
const middleOf = (page: Page, id: string): Promise<Place | null> =>
  page.evaluate((edgeId) => {
    const group = (window.__app.bridge.root!.scene as unknown as Scene).getObjectByName(`edge:${edgeId}`)
    let longest: { length: number; middle: Place } | null = null
    group?.traverse((child) => {
      const held = child.geometry?.attributes?.instanceStart?.data.array
      for (let at = 0; held && at + 5 < held.length; at += 6) {
        const length = Math.hypot(held[at + 3] - held[at], held[at + 5] - held[at + 2])
        if (!longest || length > longest.length) longest = { length, middle: { x: (held[at] + held[at + 3]) / 2, z: (held[at + 2] + held[at + 5]) / 2 } }
      }
    })
    return (longest as { middle: Place } | null)?.middle ?? null
  }, id)
/** Where an SVG draws a shape: the place that its group is moved to. */
function placeInSvg(svg: string, id: string): Place {
  const [, x, z] = new RegExp(`data-id="${id}"[^>]*transform="translate\\((-?[\\d.]+) (-?[\\d.]+)\\)"`).exec(svg) ?? []
  return { x: Number(x), z: Number(z) }
}
/** What an SVG says of a connector: how far its line reaches. */
function reachInSvg(svg: string, id: string): Reach {
  const numbers = (new RegExp(`data-id="${id}"[^>]*>\\s*<path d="([^"]*)"`).exec(svg)?.[1].match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
  const east = numbers.filter((_, at) => at % 2 === 0)
  const south = numbers.filter((_, at) => at % 2 === 1)
  return { west: Math.min(...east), east: Math.max(...east), north: Math.min(...south), south: Math.max(...south) }
}

/** Where a place of the open diagram is on the page. */
const onPage = (page: Page, at: Place) =>
  page.evaluate(([east, south]) => {
    const { bridge } = window.__app
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(east, 0, south).project(camera)
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }, [at.x, at.z] as const)

/** A press at one place of the diagram, dragged a little way to the south-east and let go. */
async function drag(page: Page, from: Place): Promise<void> {
  const held = await onPage(page, from)
  await page.mouse.move(held.x, held.y)
  await page.mouse.down()
  await page.mouse.move(held.x + 30, held.y + 40, { steps: 4 })
  await page.mouse.up()
}

type Box = { x: number; y: number; width: number; height: number }
type Spot = { x: number; y: number }
/**
 * What the page records of the readable names, in pixels of the page: the box of a shape among the shapes that
 * the names are laid out against, and the box of its name where it shows whole (null where there is none, or
 * while it still comes).
 */
const namedAt = (page: Page, id: string): Promise<{ shape: Box | null; name: Box | null }> =>
  page.evaluate((nodeId) => {
    const root = window.__app.bridge.root!
    const stage = root.gl.domElement.getBoundingClientRect()
    const onPage = (box: Box | undefined): Box | null => (box ? { ...box, x: stage.left + box.x, y: stage.top + box.y } : null)
    const names = root.scene.getObjectByName('shape-names')
    const plate = names?.getObjectByName(`name:${nodeId}`)
    const shapes = (names?.userData.shapes as Array<{ id: string; box: Box }> | undefined) ?? []
    return {
      shape: onPage(shapes.find((one) => one.id === nodeId)?.box),
      name: plate?.visible && plate.userData.shown >= 1 ? onPage(plate.userData.box as Box | undefined) : null,
    }
  }, id)
/** Both boxes, once the name shows whole. */
async function namedWhole(page: Page, id: string): Promise<{ shape: Box; name: Box }> {
  await expect.poll(async () => (await namedAt(page, id)).name, { message: 'the readable name shows whole' }).not.toBeNull()
  const { shape, name } = await namedAt(page, id)
  return { shape: shape!, name: name! }
}
const holds = (box: Box, at: Spot): boolean => at.x >= box.x && at.x <= box.x + box.width && at.y >= box.y && at.y <= box.y + box.height
/** How far apart two boxes are, in pixels: 0 where they meet. */
const apart = (a: Box, b: Box): number => Math.max(0, a.x - (b.x + b.width), b.x - (a.x + a.width), a.y - (b.y + b.height), b.y - (a.y + a.height))
/** A name that stands by its shape is nearer to it than this, in pixels: under it, over it or beside it. */
const BY_ITS_SHAPE = 12
/** How a name lies by its shape: from the middle of the shape's lower edge to the middle of the name's upper edge. */
const liesBy = ({ shape, name }: { shape: Box; name: Box }): Spot => ({ x: name.x + name.width / 2 - (shape.x + shape.width / 2), y: name.y - (shape.y + shape.height) })
/** What the scene holds, as far as a dot is read from it. */
interface Drawn {
  children: Drawn[]
  parent: Drawn | null
  visible: boolean
  geometry?: { type?: string }
  getWorldPosition(into: unknown): { project(camera: unknown): Spot }
}
/** The middles of the connection dots that the stage draws, on the page: each is a pair of discs, a rim and the dot on it. */
const dotsOnPage = (page: Page): Promise<Spot[]> =>
  page.evaluate(() => {
    const root = window.__app.bridge.root!
    const camera = root.camera
    const stage = root.gl.domElement.getBoundingClientRect()
    const isDisc = (child: Drawn): boolean => child.geometry?.type === 'CircleGeometry'
    const found: Spot[] = []
    root.scene.traverse((pair: Drawn) => {
      if (pair.children.length !== 2 || !pair.children.every(isDisc)) return
      for (let up: Drawn | null = pair; up; up = up.parent) if (!up.visible) return
      const seen = pair.getWorldPosition(camera.position.clone()).project(camera)
      found.push({ x: stage.left + ((seen.x + 1) / 2) * stage.width, y: stage.top + ((1 - seen.y) / 2) * stage.height })
    })
    return found
  })

/** A press on a phase, and the stage at rest after it. */
async function show(page: Page, name: string): Promise<void> {
  await phase(page, name).click()
  await expect(phase(page, name)).toBeChecked()
  await viewAtRest(page)
}

/** A press on a shape where it is drawn, Enter for its options, and the tab "About it". */
async function openAbout(page: Page, id: string, at: Place): Promise<void> {
  const body = await onPage(page, at)
  await page.mouse.click(body.x, body.y)
  await expect.poll(() => selected(page)).toEqual([id])
  await page.keyboard.press('Enter')
  // The window may still find its place when it is first pressed: the press is made until the tab is the one shown.
  const tab = page.getByRole('dialog').getByRole('tab', { name: 'About it' })
  await expect(async () => {
    await tab.click()
    await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 1_000 })
  }).toPass()
}

/**
 * The example with classic shapes, in which the file says that "Review" stands south of its row from "Pilot"
 * on, opened by File, Open diagram. Answers the id of "Review", where the file has it, where it stands
 * from "Pilot" on and the ids of its connectors. With `bends` the file also lays two bend points north of the
 * row on the connector from "Review" to "Manual deploy", which "Today" and "Pilot" both draw: its id is `bent`.
 */
async function openTheFile(page: Page, query: string, bends = false): Promise<{ errors: string[]; review: string; home: Place; south: Place; lines: string[]; bent: string }> {
  const errors = await openApp(page, query)
  const file = await page.evaluate(([south, north]) => {
    const store = window.__app.useDoc.getState() as unknown as { setShapeTheme(id: string): void }
    store.setShapeTheme('classic')
    const doc = JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as {
      phases: Array<{ id: string; name: string }>
      nodes: Record<string, { id: string; label: string; position: { x: number; z: number }; later?: unknown }>
      edges: Record<string, { id: string; source: { nodeId: string }; target: { nodeId: string }; waypoints?: Array<{ x: number; z: number }> }>
    }
    const review = Object.values(doc.nodes).find((shape) => shape.label === 'Review')!
    const home = { ...review.position }
    const place = { x: home.x, z: home.z + south }
    review.later = [{ from: doc.phases.find((one) => one.name === 'Pilot')!.id, position: place }]
    const lines = Object.values(doc.edges).filter((line) => line.source.nodeId === review.id || line.target.nodeId === review.id)
    const bent = lines.find((line) => doc.nodes[line.target.nodeId].label === 'Manual deploy')!
    if (north > 0) bent.waypoints = [home.x + 60, doc.nodes[bent.target.nodeId].position.x - 60].map((x) => ({ x, z: home.z - north }))
    return { text: JSON.stringify({ ...doc, id: 'd_review_moves', name: 'Review stands elsewhere later' }), review: review.id, home, south: place, lines: lines.map((line) => line.id), bent: bent.id }
  }, [SOUTH, bends ? NORTH : 0] as const)
  const chooser = page.waitForEvent('filechooser')
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+o')
  await (await chooser).setFiles({ name: 'review-moves.superglass.json', mimeType: 'application/json', buffer: Buffer.from(file.text) })
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.name), { timeout: 60_000 }).toBe('Review stands elsewhere later')
  await expect(page.getByTestId('phase-bar')).toBeVisible()
  await viewAtRest(page)
  return { errors, review: file.review, home: file.home, south: file.south, lines: file.lines, bent: file.bent }
}

for (const [ui, shell] of INTERFACES) {
  test(`in ${ui} a shape whose file says where it stands from a later phase on is drawn there while that phase is shown, with its frame and its lines, and in the SVG of that phase; a drag and an arrow key move it from that phase on, and a handle that resizes changes nothing there and says why`, async ({ page }) => {
    const { errors, review, home, south, lines } = await openTheFile(page, `${EXAMPLE}${shell}`)
    const before = await text(page)

    // "Today": where the file has it. "Pilot" and "Scale": at the place of the entry. Nothing is written by a press on a phase.
    await show(page, 'Today')
    await expect.poll(() => drawnAt(page, review)).toEqual(home)
    await show(page, 'Pilot')
    await expect.poll(() => drawnAt(page, review)).toEqual(south)
    await show(page, 'Scale')
    await expect.poll(() => drawnAt(page, review)).toEqual(south)
    await show(page, 'Today')
    await expect.poll(() => drawnAt(page, review)).toEqual(home)
    await show(page, 'Pilot')
    await expect.poll(() => drawnAt(page, review)).toEqual(south)
    expect(await text(page)).toBe(before)
    expect(await stepsOfUndo(page)).toBe(0)

    // The SVG of "Pilot" and the stage agree: on the body, and on how far each of its connectors reaches.
    const svg = await page.evaluate(async () => (await window.__app.exportApi.exportDiagram('svg', {})).blob.text())
    expect(placeInSvg(svg, review)).toEqual(await drawnAt(page, review))
    const there = lines.filter((id) => svg.includes(`data-id="${id}"`))
    expect(there.length).toBeGreaterThan(0)
    for (const id of there) {
      const exported = reachInSvg(svg, id)
      // A line that came in with the phase is drawn from its start to its end: it is read once it has arrived.
      const apart = async (): Promise<number> => {
        const onStage = await lineReach(page, id)
        return onStage === null ? Number.POSITIVE_INFINITY : Math.max(...(['west', 'east', 'north', 'south'] as const).map((side) => Math.abs(onStage[side] - exported[side])))
      }
      await expect.poll(apart, { message: id }).toBeLessThan(3)
      // The line comes down to the row where the shape stands now.
      expect(exported.south).toBeGreaterThan(south.z - HALF.depth - 3)
    }

    // A drag of the body where it is drawn: it is picked and moves from "Pilot" on, in one step of Undo. The file keeps its place.
    await saidSince(page)
    await drag(page, south)
    await expect.poll(() => selected(page)).toEqual([review])
    await expect.poll(async () => (await drawnAt(page, review))!.z).toBeGreaterThan(south.z)
    expect(await saidSince(page)).toEqual([])
    expect(await inFile(page, review)).toEqual(home)
    expect(await stepsOfUndo(page)).toBe(1)
    // An arrow key moves it a step further there, and "Today" still draws it where the file has it.
    const dropped = (await drawnAt(page, review))!
    await page.keyboard.press('ArrowRight')
    await expect.poll(async () => (await drawnAt(page, review))!.x).toBeGreaterThan(dropped.x)
    expect(await saidSince(page)).toEqual([])
    expect(await inFile(page, review)).toEqual(home)
    await show(page, 'Today')
    await expect.poll(() => drawnAt(page, review)).toEqual(home)
    await show(page, 'Pilot')
    // Undo takes the key's step back, then the drag: the file is the text of before.
    await page.keyboard.press('ControlOrMeta+z')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => text(page)).toBe(before)
    await expect.poll(() => drawnAt(page, review)).toEqual(south)
    // The handle at a corner of the frame, which stands on the body that is drawn: it resizes nothing and says why.
    const body = await onPage(page, south)
    await page.mouse.click(body.x, body.y)
    await expect.poll(() => selected(page)).toEqual([review])
    await saidSince(page)
    await drag(page, { x: south.x + HALF.width, z: south.z + HALF.depth })
    expect(await saidSince(page)).toEqual([refused('resize')])
    await expect.poll(() => drawnAt(page, review)).toEqual(south)
    expect(await text(page)).toBe(before)
    expect(await stepsOfUndo(page)).toBe(0)

    // With "Pilot" in hand a copy stands beside the shape as it is drawn, and comes in with "Pilot".
    await page.keyboard.press('ControlOrMeta+d')
    await expect.poll(async () => (await selected(page))[0]).not.toBe(review)
    const [copy] = await selected(page)
    const laid = await inFile(page, copy)
    expect(Math.abs(laid.x - south.x) + Math.abs(laid.z - south.z)).toBeLessThan(200)
    await expect.poll(() => drawnAt(page, copy)).toEqual({ x: Math.round(laid.x), z: Math.round(laid.z) })
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => text(page)).toBe(before)

    // With "Today" shown the same drag moves the shape, in one step of Undo.
    await show(page, 'Today')
    await page.keyboard.press('Escape')
    await saidSince(page)
    const steps = await stepsOfUndo(page)
    await drag(page, home)
    await expect.poll(async () => (await inFile(page, review)).z).toBeGreaterThan(home.z)
    expect(await stepsOfUndo(page)).toBe(steps + 1)
    expect(await saidSince(page)).not.toContain(refused('move'))
    expect(errors).toEqual([])
  })

  test(`in ${ui} at a small zoom the readable name of a shape stands by the shape where the phase shown draws it, and the dot under the name stands with it`, async ({ page }) => {
    const { errors, review, home, south } = await openTheFile(page, `${EXAMPLE}${shell}`)
    const before = await text(page)
    const edge = (await page.evaluate(() => window.__app.bridge.root!.gl.domElement.getBoundingClientRect().left)) + 8

    // Zoomed out by the key until the name on "Review" is too small to read and is drawn once more at a readable size.
    const further = await chordOf(page, 'view.zoomOut')
    for (let press = 0; press < 12 && (await namedAt(page, review)).name === null; press++) {
      await pressChord(page, further, 'windows')
      await viewAtRest(page)
    }

    /** The shape stands among the shapes at one place and not at the other, and its name by it. Answers both boxes. */
    const standsAt = async (at: Place, left: Place): Promise<{ shape: Box; name: Box }> => {
      const places = async () => {
        const { shape } = await namedWhole(page, review)
        return [holds(shape, await onPage(page, at)), holds(shape, await onPage(page, left))]
      }
      await expect.poll(places).toEqual([true, false])
      const now = await namedWhole(page, review)
      expect(apart(now.shape, now.name), 'the name stands by its shape').toBeLessThan(BY_ITS_SHAPE)
      return now
    }

    // "Today": the shape among the shapes where the file has it, and its name by it.
    await show(page, 'Today')
    const today = await standsAt(home, south)

    // "Pilot": the shape where the entry says, and the name by it as it lay by it before: none is left at the place of "Today".
    await show(page, 'Pilot')
    const pilot = await standsAt(south, home)
    expect(Math.abs(liesBy(pilot).x - liesBy(today).x)).toBeLessThan(2.5)
    expect(Math.abs(liesBy(pilot).y - liesBy(today).y)).toBeLessThan(2.5)
    expect(await text(page)).toBe(before)
    expect(await stepsOfUndo(page)).toBe(0)

    // "Scale" says no other place: the name stays by the shape there. "Today": it lies by the shape as it began.
    await show(page, 'Scale')
    await standsAt(south, home)
    await show(page, 'Today')
    const again = await standsAt(home, south)
    expect(Math.abs(liesBy(again).x - liesBy(today).x)).toBeLessThan(2.5)
    expect(Math.abs(liesBy(again).y - liesBy(today).y)).toBeLessThan(2.5)

    // The pointer at rest on the body as "Pilot" draws it: the south dot stands under the name, clear of the body.
    await show(page, 'Pilot')
    await standsAt(south, home)
    const body = await onPage(page, south)
    await page.mouse.move(edge, body.y)
    await page.mouse.move(body.x, body.y, { steps: 6 })
    await expect.poll(async () => (await dotsOnPage(page)).length, { message: 'the four dots of the shape under the pointer' }).toBe(4)
    await viewAtRest(page)
    const named = await namedWhole(page, review)
    const dot = (await dotsOnPage(page)).reduce((lowest, one) => (one.y > lowest.y ? one : lowest))
    expect(Math.abs(dot.x - (named.name.x + named.name.width / 2))).toBeLessThan(2.5)
    expect(dot.y).toBeGreaterThan(named.name.y + named.name.height)
    expect(dot.y).toBeLessThan(named.name.y + named.name.height + 30)
    expect(dot.y).toBeGreaterThan(named.shape.y + named.shape.height)

    // A press on the middle of the body picks the shape and begins no connector.
    await page.mouse.click(body.x, body.y)
    await expect.poll(() => selected(page)).toEqual([review])
    expect(await text(page)).toBe(before)
    expect(await stepsOfUndo(page)).toBe(0)
    expect(errors).toEqual([])
  })

  test(`in ${ui} a connector that was bent by hand takes the route of the app while the phase shown draws its shape elsewhere, in the SVG of that phase too; a pull on it there bends nothing and says why; the file keeps its bend points`, async ({ page }) => {
    const { errors, home, south, bent } = await openTheFile(page, `${EXAMPLE}${shell}`, true)
    const before = await text(page)
    const svgNow = () => page.evaluate(async () => (await window.__app.exportApi.exportDiagram('svg', {})).blob.text())
    const north = async (): Promise<number | undefined> => (await lineReach(page, bent))?.north
    /** A press on the middle of the line as it is drawn, dragged a little way and let go. */
    const pull = async (): Promise<void> => drag(page, (await middleOf(page, bent))!)

    // "Today": the line goes through its bend points, on the stage and in the SVG.
    await show(page, 'Today')
    await expect.poll(north).toBeLessThan(home.z - NORTH + 3)
    expect(reachInSvg(await svgNow(), bent).north).toBeLessThan(home.z - NORTH + 3)

    // "Pilot": it reaches them no more and comes to the shape where it is drawn, as the SVG of "Pilot" has it. Nothing is written.
    await show(page, 'Pilot')
    await expect.poll(north).toBeGreaterThan(home.z - NORTH / 2)
    const exported = reachInSvg(await svgNow(), bent)
    const apart = async (): Promise<number> => {
      const onStage = await lineReach(page, bent)
      return onStage === null ? Number.POSITIVE_INFINITY : Math.max(...(['west', 'east', 'north', 'south'] as const).map((side) => Math.abs(onStage[side] - exported[side])))
    }
    await expect.poll(apart).toBeLessThan(3)
    expect(exported.south).toBeGreaterThan(south.z - HALF.depth - 3)
    expect(await text(page)).toBe(before)
    expect(await stepsOfUndo(page)).toBe(0)

    // A click on the line selects it. A pull on it bends nothing and says why, once.
    const middle = await onPage(page, (await middleOf(page, bent))!)
    await page.mouse.click(middle.x, middle.y)
    await expect.poll(() => selectedLines(page)).toEqual([bent])
    await viewAtRest(page)
    await saidSince(page)
    await pull()
    expect(await saidSince(page)).toEqual([ROUTED_AFRESH])
    expect(await text(page)).toBe(before)
    expect(await stepsOfUndo(page)).toBe(0)

    // "Today": the bend points are drawn again, in the SVG too, and the same pull bends the line in one step of Undo.
    await show(page, 'Today')
    await expect.poll(north).toBeLessThan(home.z - NORTH + 3)
    expect(reachInSvg(await svgNow(), bent).north).toBeLessThan(home.z - NORTH + 3)
    await pull()
    await expect.poll(() => text(page)).not.toBe(before)
    expect(await stepsOfUndo(page)).toBe(1)
    expect(await saidSince(page)).not.toContain(ROUTED_AFRESH)
    expect(errors).toEqual([])
  })

  test(`in ${ui} while a phase draws a bent connector on the route of the app, Remove all bend points is not offered for it, Tidy the connectors changes nothing and says which phase to show, and the status line says why the line shows no bend point; the file keeps its bend points`, async ({ page }) => {
    const { errors, home, bent } = await openTheFile(page, `${EXAMPLE}${shell}`, true)
    const before = await text(page)
    const north = async (): Promise<number | undefined> => (await lineReach(page, bent))?.north
    const remove = await titleOf(page, 'edge.clearBends')
    const onTheBar = page.getByRole('button', { name: remove, exact: true })
    const middle = async () => onPage(page, (await middleOf(page, bent))!)
    const unchanged = async (): Promise<void> => {
      expect(await text(page)).toBe(before)
      expect(await stepsOfUndo(page)).toBe(0)
    }

    // "Today": a click selects the bent line, and the bar of the connector offers the command by its name.
    await show(page, 'Today')
    await expect.poll(north).toBeLessThan(home.z - NORTH + 3)
    const picked = await middle()
    await page.mouse.click(picked.x, picked.y)
    await expect.poll(() => selectedLines(page)).toEqual([bent])
    await expect(onTheBar).toBeVisible()

    // "Pilot": the bar offers it no more, and the status line says why the line shows no bend point, whole.
    await show(page, 'Pilot')
    await expect.poll(north).toBeGreaterThan(home.z - NORTH / 2)
    expect(await selectedLines(page)).toEqual([bent])
    await expect(onTheBar).toHaveCount(0)
    await expect(statusLine(page)).toHaveText(ROUTED_AFRESH)
    if (shell === '') expect(await statusLine(page).evaluate((line) => line.scrollWidth - line.clientWidth)).toBeLessThanOrEqual(0)

    // The key of the command takes nothing.
    await pressChord(page, await chordOf(page, 'edge.clearBends'), 'windows')
    await unchanged()

    // The right-click menu on the line has its row of the tidy and none of the command.
    const at = await middle()
    await page.mouse.click(at.x, at.y, { button: 'right' })
    const rows = page.locator('.k-menu [role^="menuitem"]')
    await expect(rows.filter({ hasText: /^Tidy this connector/ })).toHaveCount(1)
    await expect(rows.filter({ hasText: remove })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.locator('.k-menu')).toHaveCount(0)
    expect(await selectedLines(page)).toEqual([bent])

    // The key of "Tidy the connectors" with the line selected: it says once which phase to show and writes nothing.
    await saidSince(page)
    await pressChord(page, await chordOf(page, 'arrange.tidyConnectors'), 'windows')
    expect(await saidSince(page)).toEqual([TIDY_REFUSED])
    await unchanged()

    // A press on the line that travels 40 px bends nothing, and the status line teaches no bend while the button is down.
    await viewAtRest(page)
    const held = await middle()
    await page.mouse.move(held.x, held.y)
    await page.mouse.down()
    await page.mouse.move(held.x + 24, held.y + 32, { steps: 4 })
    await expect(statusLine(page)).toHaveText(ROUTED_AFRESH)
    await expect(statusLine(page)).not.toContainText('Drag a bend')
    await page.mouse.up()
    expect(await saidSince(page)).toEqual([ROUTED_AFRESH])
    await unchanged()

    // "Today": the line reaches its bend points again, the bar offers the command, and its press takes them in one step of Undo.
    await show(page, 'Today')
    await expect.poll(north).toBeLessThan(home.z - NORTH + 3)
    await expect(onTheBar).toBeVisible()
    await onTheBar.click()
    await expect.poll(() => stepsOfUndo(page)).toBe(1)
    expect((JSON.parse(await text(page)) as { edges: Record<string, { waypoints?: unknown }> }).edges[bent].waypoints).toBeUndefined()
    expect(errors).toEqual([])
  })

  test(`in ${ui} with a later phase shown Align left and Space evenly move the shapes from that phase on, and X and Y in the options show and set the place of that phase; Today keeps every shape where it was; one Undo takes each back`, async ({ page }) => {
    const { errors, review, home, south } = await openTheFile(page, `${EXAMPLE}${shell}`)
    const shapes = await page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { id: string; label: string; size: { width: number } }>).map(({ id, label, size }) => ({ id, label, half: size.width / 2 })))
    const three = ['Review', 'Build', 'Ticket'].map((label) => shapes.find((shape) => shape.label === label)!)
    const places = () => Promise.all(three.map(({ id }) => drawnAt(page, id)))
    /** How far apart the left edges of the three stand on the page. */
    const leftEdgesApart = async (): Promise<number> => {
      const edges = await Promise.all(three.map(async ({ id, half }) => (await onPage(page, { x: (await drawnAt(page, id))!.x - half, z: 0 })).x))
      return Math.max(...edges) - Math.min(...edges)
    }
    const undo = async (): Promise<void> => {
      await page.keyboard.press('ControlOrMeta+z')
      await viewAtRest(page)
    }

    await show(page, 'Today')
    const today = await places()
    await show(page, 'Pilot')
    const pilot = await places()
    expect(pilot[0]).toEqual(south)

    // "Review" and two shapes of "Today" beside it, selected by the pointer; the keys of Align left line them up as they are seen.
    for (const [nth, { id }] of three.entries()) {
      const at = await onPage(page, (await drawnAt(page, id))!)
      if (nth > 0) await page.keyboard.down('Shift')
      await page.mouse.click(at.x, at.y)
      if (nth > 0) await page.keyboard.up('Shift')
    }
    await expect.poll(async () => [...(await selected(page))].sort()).toEqual(three.map(({ id }) => id).sort())
    await saidSince(page)
    await pressChord(page, await chordOf(page, 'arrange.alignLeft'), 'windows')
    await expect.poll(() => stepsOfUndo(page)).toBe(1)
    await viewAtRest(page)
    expect(await leftEdgesApart()).toBeLessThanOrEqual(2)
    expect((await saidSince(page)).filter((sentence) => sentence.includes('earlier phase to'))).toEqual([])
    // "Today" keeps each where it stood at the opening, and one Undo gives "Pilot" back.
    await show(page, 'Today')
    await expect.poll(places).toEqual(today)
    await show(page, 'Pilot')
    await undo()
    await expect.poll(places).toEqual(pilot)
    expect(await stepsOfUndo(page)).toBe(0)

    // Space evenly top to bottom, from the list of commands: the one between the outer two moves, in "Pilot" alone.
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type(await titleOf(page, 'arrange.distributeZ'))
    await page.keyboard.press('Enter')
    await expect.poll(() => stepsOfUndo(page)).toBe(1)
    await viewAtRest(page)
    expect(await places()).not.toEqual(pilot)
    await show(page, 'Today')
    await expect.poll(places).toEqual(today)
    await show(page, 'Pilot')
    await undo()
    await expect.poll(places).toEqual(pilot)

    // "Review" alone, its options, the tab "Place": Y shows where the phase shown draws it, and a number typed moves it there alone.
    const options = page.getByRole('dialog')
    const y = options.getByLabel('Y position')
    /** A press on "Review" where it is drawn, Enter for its options, and the tab "Place". */
    const openPlace = async (at: Place): Promise<void> => {
      const body = await onPage(page, at)
      await page.mouse.click(body.x, body.y)
      await expect.poll(() => selected(page)).toEqual([review])
      await page.keyboard.press('Enter')
      await options.getByRole('tab', { name: 'Place' }).click()
    }
    const close = async (): Promise<void> => {
      await page.keyboard.press('Escape')
      await expect(options).toHaveCount(0)
    }
    await openPlace(south)
    await expect(y).toHaveValue(String(south.z))
    await close()
    await show(page, 'Today')
    await openPlace(home)
    await expect(y).toHaveValue(String(home.z))
    await close()
    await show(page, 'Pilot')
    await openPlace(south)
    await y.fill(String(south.z + 40))
    await y.press('Tab')
    await expect.poll(() => drawnAt(page, review)).toEqual({ x: south.x, z: south.z + 40 })
    expect(await inFile(page, review)).toEqual(home)
    await expect(y).toHaveValue(String(south.z + 40))
    await close()
    await show(page, 'Today')
    await expect.poll(() => drawnAt(page, review)).toEqual(home)
    await show(page, 'Pilot')
    await undo()
    await expect.poll(() => drawnAt(page, review)).toEqual(south)
    expect(errors).toEqual([])
  })

  test(`in ${ui} the options of a shape that stands elsewhere from a later phase on say so under About it, with Take it back; a press puts the shape where the phase before draws it, in one step of Undo, and the line goes`, async ({ page }) => {
    const { errors, review, home, south } = await openTheFile(page, `${EXAMPLE}${shell}`)
    const opening = await text(page)
    const options = page.getByRole('dialog')
    const line = options.locator('.ph-later__line')
    const button = options.getByRole('button', { name: TAKE_IT_BACK, exact: true })
    const close = async (): Promise<void> => {
      await page.keyboard.press('Escape')
      await expect(options).toHaveCount(0)
    }

    // "Pilot": one line under the two rows, to the letter, and its button.
    await show(page, 'Pilot')
    await expect.poll(() => drawnAt(page, review)).toEqual(south)
    await openAbout(page, review, south)
    await expect(line.locator('p')).toHaveText([MOVED_LINE])
    await expect(button).toBeVisible()
    expect(await options.locator('.ph-mark-comes-in, .ph-mark-gone-from, .ph-later').evaluateAll((rows) => rows.map((row) => row.className.split(' ').at(-1)))).toEqual(['ph-mark-comes-in', 'ph-mark-gone-from', 'ph-later'])
    await close()
    // "Today" draws the shape where the file has it, and its options say the same line.
    await show(page, 'Today')
    await openAbout(page, review, home)
    await expect(line.locator('p')).toHaveText([MOVED_LINE])
    await close()

    // The button, taken by Tab and pressed by Enter.
    await show(page, 'Pilot')
    await openAbout(page, review, south)
    await saidSince(page)
    for (let presses = 0; presses < 60 && !(await button.evaluate((el) => el === document.activeElement)); presses++) await page.keyboard.press('Tab')
    await expect(button).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(line).toHaveCount(0)
    await expect(button).toHaveCount(0)
    expect(await options.evaluate((dialog) => document.activeElement !== document.body && dialog.contains(document.activeElement)), 'the keyboard is on a control of the window').toBe(true)
    expect(await saidSince(page)).toEqual([`Review is the same in every phase again. ${UNDO_KEY} turns it back.`])
    expect(await stepsOfUndo(page)).toBe(1)
    await close()
    await viewAtRest(page)
    await expect.poll(() => drawnAt(page, review)).toEqual(home)
    expect(await inFile(page, review)).toEqual(home)
    await show(page, 'Today')
    await expect.poll(() => drawnAt(page, review)).toEqual(home)
    await show(page, 'Pilot')
    await expect.poll(() => drawnAt(page, review)).toEqual(home)

    // One Undo: "Review" stands south again under "Pilot", the document is the one that was opened, and the line is back.
    await page.keyboard.press('ControlOrMeta+z')
    await viewAtRest(page)
    await expect.poll(() => drawnAt(page, review)).toEqual(south)
    expect(await text(page)).toBe(opening)
    await openAbout(page, review, south)
    await expect(line.locator('p')).toHaveText([MOVED_LINE])
    await close()
    expect(errors).toEqual([])
  })

  test(`in ${ui} Take back what changes in this phase and the command that draws the selected shapes the same in every phase stand under More of the right click only on a shape that changes in a later phase; each is one step of Undo and says what it did`, async ({ page }) => {
    const { errors, review, home, south } = await openTheFile(page, `${EXAMPLE}${shell}`)
    const opening = await text(page)
    const [takeBack, same] = [await titleOf(page, 'phase.takeBack'), await titleOf(page, 'phase.same')]
    // A shape that is the same in every phase: the one at the far end of a connector of "Review".
    const other = await page.evaluate(() => {
      const shape = Object.values(window.__app.useDoc.getState().doc.nodes as unknown as Record<string, { id: string; label: string; position: Place }>).find((one) => one.label === 'Manual deploy')!
      return { id: shape.id, at: { x: shape.position.x, z: shape.position.z } }
    })
    /** A right click on a shape where it is drawn, then "More": which of the two rows stand there. The menu is closed again. */
    const rowsOf = async (id: string, at: Place): Promise<string[]> => {
      await viewAtRest(page)
      const body = await onPage(page, at)
      await page.mouse.click(body.x, body.y, { button: 'right' })
      await expect.poll(() => selected(page)).toEqual([id])
      const more = await openUnder(page, 'More')
      const there = (await more.getByRole('menuitem').allTextContents()).map((words) => [takeBack, same].find((title) => words.includes(title))).filter((title) => title !== undefined)
      for (let presses = 0; presses < 3 && (await shapeMenu(page).count()) > 0; presses++) await page.keyboard.press('Escape')
      await expect(shapeMenu(page)).toHaveCount(0)
      return there
    }

    // "Today": no row on a shape that is the same in every phase, the second alone on "Review".
    await show(page, 'Today')
    expect(await rowsOf(other.id, other.at)).toEqual([])
    expect(await rowsOf(review, home)).toEqual([same])

    // "Pilot": both rows on "Review". A press on the first puts it where the file has it, in one step of Undo.
    await show(page, 'Pilot')
    await expect.poll(() => drawnAt(page, review)).toEqual(south)
    expect(await rowsOf(review, south)).toEqual([takeBack, same])
    const body = await onPage(page, south)
    await page.mouse.click(body.x, body.y, { button: 'right' })
    await saidSince(page)
    await (await openUnder(page, 'More')).getByRole('menuitem', { name: takeBack, exact: true }).click()
    await viewAtRest(page)
    await expect.poll(() => drawnAt(page, review)).toEqual(home)
    expect(await saidSince(page)).toEqual([`Review is the same in every phase again. ${UNDO_KEY} turns it back.`])
    expect(await stepsOfUndo(page)).toBe(1)
    await page.keyboard.press('ControlOrMeta+z')
    await viewAtRest(page)
    await expect.poll(() => drawnAt(page, review)).toEqual(south)
    expect(await text(page)).toBe(opening)

    // Still under "Pilot", the second by the list of commands: "Review" stays where it stands, and the message names the phase.
    await page.mouse.click(body.x, body.y)
    await expect.poll(() => selected(page)).toEqual([review])
    await pressChord(page, 'Mod+K', 'windows')
    await expect(page.locator('.palette__field input')).toBeFocused()
    await page.keyboard.type(same)
    await expect(page.locator('.palette [aria-selected="true"]')).toContainText(same)
    await page.keyboard.press('Enter')
    await viewAtRest(page)
    expect(await saidSince(page)).toEqual([`Review is now drawn in every phase as “Pilot” shows it. ${UNDO_KEY} turns it back.`])
    await expect.poll(() => drawnAt(page, review)).toEqual(south)
    expect(await stepsOfUndo(page)).toBe(1)

    // "Today" draws it south too, its options say no line of a later phase, and neither row is left on it.
    await show(page, 'Today')
    await expect.poll(() => drawnAt(page, review)).toEqual(south)
    expect(await inFile(page, review)).toEqual(south)
    await openAbout(page, review, south)
    await expect(page.getByRole('dialog').locator('.ph-later__line')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await rowsOf(review, south)).toEqual([])

    // One Undo: the document is the one that was opened.
    await page.keyboard.press('ControlOrMeta+z')
    await viewAtRest(page)
    expect(await text(page)).toBe(opening)
    expect(errors).toEqual([])
  })
}

/** Whether a line and its button stand whole inside a part of the page: boxes read from the page. */
const lineFits = (part: Locator) =>
  part.evaluate((within) => {
    const line = within.querySelector('.ph-later__line')!
    const [sentence, button] = [line.querySelector('p')!, line.querySelector('button')!]
    const [room, said, pressed] = [within.getBoundingClientRect(), sentence.getBoundingClientRect(), button.getBoundingClientRect()]
    const inside = (box: DOMRect): boolean => box.width > 0 && box.left >= room.left - 1 && box.right <= room.right + 1
    return {
      sentenceInside: inside(said),
      buttonInside: inside(pressed),
      noLetterCut: sentence.scrollWidth <= sentence.clientWidth + 1 && sentence.scrollHeight <= sentence.clientHeight + 1,
      // The words of the button are not cut sideways, and lie inside it to two pixels: at the largest text the words of every small button are a pixel taller than the button.
      buttonWhole: button.scrollWidth <= button.clientWidth + 1 && [button.querySelector('.k-btn__label')!.getBoundingClientRect()].every((words) => words.left >= pressed.left - 2 && words.right <= pressed.right + 2 && words.top >= pressed.top - 2 && words.bottom <= pressed.bottom + 2),
      sentenceClearOfButton: said.right <= pressed.left + 1 || said.bottom <= pressed.top + 1,
      noSidewaysScroll: within.scrollWidth <= within.clientWidth + 1,
    }
  })
const FITS = { sentenceInside: true, buttonInside: true, noLetterCut: true, buttonWhole: true, sentenceClearOfButton: true, noSidewaysScroll: true }

test('at the largest text the line and its button stand whole in the options, with a long name of a phase', async ({ page }) => {
  // The largest text, kept before the page loads.
  await page.addInitScript(([key, step]) => {
    if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, JSON.stringify({ step }))
  }, ['superglass.textSize', TEXT_STEPS.at(-1)!.step] as const)
  const { errors, review, south } = await openTheFile(page, EXAMPLE)
  await show(page, 'Pilot')
  const long = 'W'.repeat(40)
  await page.evaluate((name) => {
    const store = window.__app.useDoc.getState() as unknown as { doc: { phases: Array<{ id: string; name: string }> }; setPhases(inputs: Array<{ id: string; name: string }>): unknown }
    store.setPhases([{ id: store.doc.phases.find((one) => one.name === 'Pilot')!.id, name }])
  }, long)
  await viewAtRest(page)
  const said = `From “${long}” on: moved.`

  // In the window of the options, on the tab "About it".
  await openAbout(page, review, south)
  const options = page.getByRole('dialog')
  await expect(options.locator('.ph-later__line p')).toHaveText([said])
  await options.getByRole('button', { name: TAKE_IT_BACK, exact: true }).scrollIntoViewIfNeeded()
  expect(await lineFits(options.locator('.k-dialog__body'))).toEqual(FITS)
  await options.getByRole('button', { name: TAKE_IT_BACK, exact: true }).click({ trial: true })
  await page.keyboard.press('Escape')
  await expect(options).toHaveCount(0)

  // In the right bar, under "About it".
  const bar = page.locator('.side')
  const fold = bar.locator('[data-build-fold="shape-about"] .bf-fold__toggle')
  if ((await fold.getAttribute('aria-expanded')) === 'false') await fold.click()
  await expect(bar.locator('.ph-later__line p')).toHaveText([said])
  await bar.getByRole('button', { name: TAKE_IT_BACK, exact: true }).scrollIntoViewIfNeeded()
  expect(await lineFits(bar)).toEqual(FITS)
  await bar.getByRole('button', { name: TAKE_IT_BACK, exact: true }).click({ trial: true })
  expect(errors).toEqual([])
})

/** Whether the rows with these words stand whole on one line inside their menu, and the menu inside the window: boxes read from the page. */
const rowsFit = (menu: Locator, titles: string[]) =>
  menu.evaluate((list, words) => {
    const room = list.getBoundingClientRect()
    const menuInWindow = room.left >= 0 && room.top >= 0 && room.right <= window.innerWidth && room.bottom <= window.innerHeight
    return words.map((title) => {
      const row = [...list.querySelectorAll<HTMLElement>('.k-menu__item')].find((item) => item.textContent?.includes(title))
      if (!row) return { there: false }
      const label = [...row.querySelectorAll<HTMLElement>('*')].find((part) => part.children.length === 0 && part.textContent === title) ?? row
      const [box, said] = [row.getBoundingClientRect(), label.getBoundingClientRect()]
      return {
        there: true,
        insideMenu: box.left >= room.left - 1 && box.right <= room.right + 1 && box.top >= room.top - 1 && box.bottom <= room.bottom + 1,
        wordsInsideRow: said.left >= box.left - 1 && said.right <= box.right + 1,
        oneLine: said.height < parseFloat(getComputedStyle(label).fontSize) * 2,
        noLetterCut: row.scrollWidth <= row.clientWidth + 1 && (label === row || label.clientWidth === 0 || label.scrollWidth <= label.clientWidth + 1),
        menuInWindow,
      }
    })
  }, titles)
const ROW_FITS = { there: true, insideMenu: true, wordsInsideRow: true, oneLine: true, noLetterCut: true, menuInWindow: true }

test('at the largest text the two rows of a shape that changes in a later phase stand whole under More, and the list of commands says each title and its explanation whole', async ({ page }) => {
  // The largest text, kept before the page loads.
  await page.addInitScript(([key, step]) => {
    if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, JSON.stringify({ step }))
  }, ['superglass.textSize', TEXT_STEPS.at(-1)!.step] as const)
  const { errors, review, south } = await openTheFile(page, EXAMPLE)
  const titles = [await titleOf(page, 'phase.takeBack'), await titleOf(page, 'phase.same')]
  await show(page, 'Pilot')
  await expect.poll(() => drawnAt(page, review)).toEqual(south)

  // The right click on "Review", then "More".
  const body = await onPage(page, south)
  await page.mouse.click(body.x, body.y, { button: 'right' })
  const more = await openUnder(page, 'More')
  const [first, second] = await rowsFit(more, titles)
  expect(first).toEqual(ROW_FITS)
  // The longer title may take a second line at the largest text, as a long name does in every menu: it is whole on its lines.
  expect({ ...second, oneLine: true }).toEqual(ROW_FITS)
  for (let presses = 0; presses < 3 && (await shapeMenu(page).count()) > 0; presses++) await page.keyboard.press('Escape')
  await expect(shapeMenu(page)).toHaveCount(0)

  // The list of commands, each title typed out: the title is whole in its row, and the line under the list says the explanation of the row whole.
  for (const title of titles) {
    await pressChord(page, 'Mod+K', 'windows')
    await expect(page.locator('.palette__field input')).toBeFocused()
    await page.keyboard.type(title)
    const row = page.locator('.palette__row.is-active')
    await expect(row).toContainText(title)
    const whole = (part: HTMLElement): boolean => part.scrollWidth <= part.clientWidth + 1 && part.scrollHeight <= part.clientHeight + 1 && part.getBoundingClientRect().width > 0
    expect(await row.locator('.palette__title').evaluate(whole)).toBe(true)
    const about = page.locator('.palette__about')
    await expect(about).toHaveText(await row.locator('.palette__hint').getAttribute('title') ?? '')
    expect(await about.evaluate(whole)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(page.locator('.palette__field input')).toHaveCount(0)
  }
  expect(errors).toEqual([])
})
