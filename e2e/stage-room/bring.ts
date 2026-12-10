import type { Page } from '@playwright/test'
import type { Cell } from '../../src/stageRoom/tries/axes.ts'
import { drawingOf, sizeOf } from '../../src/stageRoom/tries/axes.ts'
import type { Pressed } from '../../src/stageRoom/tries/faults.ts'
import { AS_OPENED } from '../../src/stageRoom/tries/shown.ts'
import type { Box, Room, Shape } from '../../src/stageRoom/tries/room.ts'
import { markerOn, openApp, viewAtRest } from '../helpers.ts'
import { microphoneLaid, microphoneOn, microphoneWorkspace } from './microphone.ts'
import { readRoom, withReader } from './read.ts'

/*
 * HOW A CELL IS BROUGHT UP, as a person would: the window, the drawing, the view, a diagram gone into, the
 * microphone where the build has the voice (./microphone.ts, laid with it), and which shape a road presses.
 * THE MARKER OF A SELECTION IS ON in every cell (`openApp` keeps it off for every other file: all eight faults
 * of the night were seen with it on).
 */

type Asked = Partial<Cell>

/** The view at rest, and at rest still after what a change of view starts a moment later (a fit, a dock). */
export async function settled(page: Page): Promise<void> {
  await viewAtRest(page)
  await page.waitForTimeout(600)
  await viewAtRest(page)
}

/** Opens the cell's drawing in its window, the marker on and the reader laid. */
export async function open(page: Page, cell: Asked, drawing: string = drawingOf({ ...AS_OPENED, ...cell })): Promise<string[]> {
  const at = { ...AS_OPENED, ...cell }
  await markerOn(page)
  await withReader(page)
  await page.setViewportSize(sizeOf(at.window))
  if (cell.microphone === 'on') await microphoneLaid(page)
  const errors = await openApp(page, `sample=${drawing}&mode=${cell['flat or 3D'] === '3D' ? '3d' : '2d'}&theme=dark`)
  await settled(page)
  return errors
}

/**
 * The rest of the cell, once the page stands: the view by its tab, the side panel. Answers the errors of a page
 * it opened anew.
 */
export async function arrange(page: Page, cell: Asked): Promise<string[]> {
  const errors = cell.microphone === 'on' ? await microphoneWorkspace(page, sizeOf({ ...AS_OPENED, ...cell }.window)) : []
  if (cell.view === 'Phases') await page.getByRole('tab', { name: 'Phases', exact: true }).click()
  if (cell['side panel'] === 'hidden') await page.keyboard.press('Alt+\\')
  await settled(page)
  if (cell.microphone !== 'on') return errors
  await microphoneOn(page, cell.view === 'Phases')
  await settled(page)
  return errors
}

/** Presses a phase of the phases' band (the radio at the stage's top that begins with its name). */
export async function toPhase(page: Page, name: string): Promise<void> {
  const { stage } = await readRoom(page)
  for (const radio of await page.getByRole('radio', { name: new RegExp(`^${name}`) }).all()) {
    const box = await radio.boundingBox()
    if (!box || box.y > stage.y + 80) continue
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await settled(page)
    return
  }
  throw new Error(`The phases' band has no phase "${name}" at the stage's top.`)
}

/** Opens the diagram inside a shape as a person does: a press on the shape, then Ctrl+Enter. */
export async function goInside(page: Page, name: string): Promise<void> {
  const [shape] = picked(await readRoom(page), { name })
  await page.mouse.click(shape.middle.x, shape.middle.y)
  await page.keyboard.press('Control+Enter')
  await page.waitForFunction(() => !!window.__app.useDoc.getState().doc.openDiagramId, null, { timeout: 8000 })
  await settled(page)
}

/**
 * A hand turns the wheel's notches no faster than this apart, in ms, as the app knows it (`WHEEL_NOTCH_GAP` of
 * src/scene/stage/input.ts): where the screen's factor is not 1 it takes a notch that follows sooner for a smooth
 * scroll, and zooms less.
 */
const NOTCH_APART_MS = 30

/**
 * Zooms in by notches of the wheel, the pointer in the middle of the stage. A notch is turned a hand's time after
 * the one before, by the page's own clock, which stamps the wheel's events: the view glides on, as under a hand.
 * It is a least time: a busy machine makes it longer and cannot miss it.
 */
export async function zoomIn(page: Page, notches: number): Promise<void> {
  const { stage } = await readRoom(page)
  await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2)
  for (let notch = 0; notch < notches; notch++) {
    await page.mouse.wheel(0, -120)
    const turned = await page.evaluate(() => performance.now())
    await page.waitForFunction(([since, apart]) => performance.now() - since >= apart, [turned, NOTCH_APART_MS] as const)
  }
  await settled(page)
}

/** A shape among others, not a zone that holds them: under a sixth of the stage. */
const single = (room: Room) => room.shapes.filter((shape) => shape.box.width * shape.box.height < (room.stage.width * room.stage.height) / 6)

/** How far under the lowest shape's middle a shape's may stand and still be of the lower row, in px. */
const ROW_TALL = 40
/** A case presses so many shapes at the most: six, each watched, read at rest and pressed twice, took 25 s of a case's 90. */
const MOST_PRESSED = 6

/** The shapes a road presses, in turn: the one of a name, or of those in sight that a press can reach the nearest a place of the stage, or the lowest row from the left (a case's part of it). */
export function picked(room: Room, pressed: Pressed): Shape[] {
  if ('name' in pressed) {
    const named = room.shapes.find((shape) => shape.name === pressed.name)
    if (!named) throw new Error(`No shape in sight is called "${pressed.name}": ${room.shapes.map((shape) => shape.name).join(', ')}.`)
    return [named]
  }
  // Never a zone: its middle is an empty place, or a shape or a line that stands in it.
  const reached = single(room).filter((shape) => !shape.zone && shape.under === null)
  if (reached.length === 0) throw new Error('No shape in sight takes a press.')
  if ('each' in pressed) {
    const lowest = Math.max(...reached.map((shape) => shape.middle.y))
    const row = reached.filter((shape) => shape.middle.y > lowest - ROW_TALL).sort((a, b) => a.middle.x - b.middle.x)
    const part = pressed.shapes === 'the shapes after the sixth' ? row.slice(MOST_PRESSED) : pressed.shapes === 'the first six shapes' ? row.slice(0, MOST_PRESSED) : row
    if (part.length === 0 || part.length > MOST_PRESSED) throw new Error(`The lower row has ${row.length} shapes and this row presses ${pressed.shapes}: a case presses one to ${MOST_PRESSED} (src/stageRoom/tries/faults.ts cuts the row).`)
    return part
  }
  const far = (shape: Shape): number => (pressed.nearest === 'the foot' ? -shape.middle.y : pressed.nearest === 'the top' ? shape.middle.y : Math.hypot(shape.middle.x - room.stage.x, shape.middle.y - room.stage.y))
  return [reached.reduce((best, shape) => (far(shape) < far(best) ? shape : best))]
}

/** The room, read once a message has come onto the page. */
async function withAMessage(page: Page): Promise<Room> {
  await page.locator('.chrome-toast').last().waitFor()
  await page.waitForTimeout(400)
  return readRoom(page)
}

/** A message, as the app says one: by the store's own `toast` (no key says a message for certain), read once it has come. */
export async function showMessage(page: Page): Promise<Room> {
  await page.evaluate(() => window.__app.useUI.getState().toast('The table of tries looks where a message stands.'))
  return withAMessage(page)
}

/**
 * Leaves the diagram inside by the link whose plate at the rim says `words` (a press on the name on the plate).
 * Answers the room as the arrival's message came (the view still on its way), the room once the view rests, or
 * null where the message has gone by then, and the shape arrived at.
 */
export async function arriveByLink(page: Page, words: string): Promise<{ came: Room; rested: Room | null; at: Shape }> {
  const plate = (await readRoom(page)).things.find((thing) => thing.words === words)
  if (!plate) throw new Error(`No plate at the rim says “${words}”.`)
  // The name on a plate stands after its ring's square (20 px) and ends 7 px before the plate does: where e2e/inside-links.spec.ts presses it.
  await page.mouse.move(plate.box.x + 20 + (plate.box.width - 27) / 2, plate.box.y + plate.box.height / 2, { steps: 4 })
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForFunction(() => !window.__app.useDoc.getState().doc.openDiagramId, null, { timeout: 8000 })
  const came = await withAMessage(page)
  await viewAtRest(page)
  const rested = await readRoom(page)
  const at = rested.shapes.find((shape) => shape.selected)
  if (!at) throw new Error(`The link “${words}” left the diagram and selected no shape in sight.`)
  return { came, rested: rested.things.some((thing) => thing.id === 'messages') ? rested : null, at }
}

/** Takes the pointer off the drawing's shapes, to the stage's top left corner, so that no card of a resting pointer comes. */
export async function pointerAway(page: Page, room: Room): Promise<void> {
  await page.mouse.move(room.stage.x + 4, room.stage.y + 4, { steps: 4 })
}

type Point = { x: number; y: number }

/** A frame drawn from one corner to the other (Ctrl held: a plain drag on an empty place pans). */
async function frame(page: Page, from: Point, to: Point): Promise<void> {
  await page.keyboard.down('Control')
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 3 })
  await page.mouse.move(to.x, to.y, { steps: 3 })
  await page.mouse.up()
  await page.keyboard.up('Control')
}

/** So many frames are tried before the road gives up. */
const FRAMES_TRIED = 5

/** What is selected, shapes and connectors, as one word. */
const selectedNow = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const { nodeIds, edgeIds } = window.__app.useUI.getState().selection
    return [...nodeIds, ...edgeIds].sort().join(' ')
  })

/**
 * Several shapes selected by a frame dragged UPWARD and let go WHERE THE BAR OVER THAT SELECTION WISHES TO STAND
 * (once the bar arrived under the pointer that rested there). Where it wishes is learnt, not
 * reckoned: a frame of the SAME press that is let go UNDER that place (on the row, the first time) leaves the bar
 * its own place; the frame is then drawn again and let go inside it. A frame that ends elsewhere may take other
 * things, so the next is tried, until a frame's end lies in the place of the bar of what that frame selects AND
 * that frame takes what the frame that learnt the place took. Answers where the pointer was let go, and that place.
 */
export async function frameLetGoWhereTheBarWishes(page: Page): Promise<{ end: Point; wish: Box }> {
  const room = await readRoom(page)
  const middle = { x: room.stage.x + room.stage.width / 2, y: room.stage.y + room.stage.height / 2 }
  const near = (shape: Shape): number => Math.hypot(shape.middle.x - middle.x, shape.middle.y - middle.y)
  const [first, second] = single(room)
    .filter((shape) => !shape.zone)
    .sort((a, b) => near(a) - near(b))
  const two = [first.box, second.box]
  const under = { x: Math.min(...two.map((box) => box.x)) - 12, y: Math.max(...two.map((box) => box.y + box.height)) + 12 }
  let end = { x: Math.max(...two.map((box) => box.x + box.width)) + 12, y: Math.min(...two.map((box) => box.y)) - 12 }
  let learnsAt = (first.middle.y + second.middle.y) / 2 - 10
  const tries: string[] = []
  for (let tried = 0; tried < FRAMES_TRIED; tried++) {
    await frame(page, under, { x: end.x, y: learnsAt })
    await settled(page)
    const learnt = await selectedNow(page)
    const wish = (await readRoom(page)).things.find((thing) => thing.id === 'selection-bar')?.box
    await page.keyboard.press('Escape')
    await settled(page)
    if (!wish) throw new Error(`The frame from ${Math.round(under.x)},${Math.round(under.y)} to ${Math.round(end.x)},${Math.round(learnsAt)} selected nothing that wears the bar over a selection.`)
    tries.push(`a frame from ${Math.round(under.x)},${Math.round(under.y)} to ${Math.round(end.x)},${Math.round(learnsAt)} takes ${learnt.split(' ').length} things, whose bar stands at ${Math.round(wish.x)},${Math.round(wish.y)} ${Math.round(wish.width)} x ${Math.round(wish.height)}`)
    if (end.x > wish.x && end.x < wish.x + wish.width && end.y > wish.y && end.y < wish.y + wish.height) {
      await frame(page, under, end)
      const took = await selectedNow(page)
      if (took === learnt) return { end, wish }
      tries.push(`let go at ${Math.round(end.x)},${Math.round(end.y)} it takes ${took.split(' ').length} things`)
      await page.keyboard.press('Escape')
      await settled(page)
    }
    // As far right as it was, where the bar's place reaches so far: the frame goes on taking the shapes it took.
    end = { x: Math.min(Math.max(end.x, wish.x + 8), wish.x + wish.width - 8), y: wish.y + wish.height / 2 }
    learnsAt = wish.y + wish.height + 4
  }
  throw new Error(`Of ${FRAMES_TRIED} frames none ends where the bar of what it selects wishes to stand: the road cannot prove what its look saw: ${tries.join('; ')}.`)
}
