import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A shape that stands in another place from a later phase on: while that phase is shown the stage draws it
 * there, as an export of the phase does, and nothing there writes another place. On the example "Ticket to pull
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

type Place = { x: number; z: number }
const phase = (page: Page, name: string) => page.getByTestId('phase-bar').getByRole('radio', { name, exact: true })
const text = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
const stepsOfUndo = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState() as unknown as { past: unknown[] }).past.length)
const selected = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)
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

/** A press on a phase, and the stage at rest after it. */
async function show(page: Page, name: string): Promise<void> {
  await phase(page, name).click()
  await expect(phase(page, name)).toBeChecked()
  await viewAtRest(page)
}

/**
 * The example with classic shapes, in which the file says that "Review" stands south of its row from "Pilot"
 * on, opened by File, Open diagram. Answers the id of "Review", where the file has it, where it stands
 * from "Pilot" on and the ids of its connectors.
 */
async function openTheFile(page: Page, query: string): Promise<{ errors: string[]; review: string; home: Place; south: Place; lines: string[] }> {
  const errors = await openApp(page, query)
  const file = await page.evaluate((south) => {
    const store = window.__app.useDoc.getState() as unknown as { setShapeTheme(id: string): void }
    store.setShapeTheme('classic')
    const doc = JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as {
      phases: Array<{ id: string; name: string }>
      nodes: Record<string, { id: string; label: string; position: { x: number; z: number }; later?: unknown }>
      edges: Record<string, { id: string; source: { nodeId: string }; target: { nodeId: string } }>
    }
    const review = Object.values(doc.nodes).find((shape) => shape.label === 'Review')!
    const home = { ...review.position }
    const place = { x: home.x, z: home.z + south }
    review.later = [{ from: doc.phases.find((one) => one.name === 'Pilot')!.id, position: place }]
    const lines = Object.values(doc.edges).filter((line) => line.source.nodeId === review.id || line.target.nodeId === review.id)
    return { text: JSON.stringify({ ...doc, id: 'd_review_moves', name: 'Review stands elsewhere later' }), review: review.id, home, south: place, lines: lines.map((line) => line.id) }
  }, SOUTH)
  const chooser = page.waitForEvent('filechooser')
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+o')
  await (await chooser).setFiles({ name: 'review-moves.superglass.json', mimeType: 'application/json', buffer: Buffer.from(file.text) })
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.name), { timeout: 60_000 }).toBe('Review stands elsewhere later')
  await expect(page.getByTestId('phase-bar')).toBeVisible()
  await viewAtRest(page)
  return { errors, review: file.review, home: file.home, south: file.south, lines: file.lines }
}

for (const [ui, shell] of INTERFACES) {
  test(`in ${ui} a shape whose file says where it stands from a later phase on is drawn there while that phase is shown, with its frame and its lines, and in the SVG of that phase; a drag, an arrow key and a handle change nothing there and say why`, async ({ page }) => {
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

    // A drag of the body where it is drawn: it is picked, the frame stands there, and nothing moves.
    await saidSince(page)
    await drag(page, south)
    await expect.poll(() => selected(page)).toEqual([review])
    expect(await saidSince(page)).toEqual([refused('move')])
    // An arrow key.
    await page.keyboard.press('ArrowRight')
    expect(await saidSince(page)).toEqual([refused('move')])
    // The handle at a corner of the frame, which stands on the body that is drawn.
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
}
