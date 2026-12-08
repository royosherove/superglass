import type { Page } from '@playwright/test'
import type { FaultRow } from '../../src/stageRoom/tries/faults.ts'
import type { Finding, LeftOut, Rule10 } from '../../src/stageRoom/tries/judge.ts'
import { TOLERANCE, hiddenUnsaid, notAtRest, notReached, notWhereSaid, onEachOther, onThePressed, outsideTheStage, saidOfNothing, saysLeftOut, shapesUnderThings, shapesUnderWhatWasSent, undeclared } from '../../src/stageRoom/tries/judge.ts'
import type { Room, Shape } from '../../src/stageRoom/tries/room.ts'
import { nodeCount } from '../helpers.ts'
import { arrange, arriveByLink, frameLetGoWhereTheBarWishes, goInside, open, picked, pointerAway, settled, showMessage, toPhase, zoomIn } from './bring.ts'
import { pressTwice, pressWatched, underThePointer } from './reach.ts'
import { readRoom } from './read.ts'
import { REST_MS, readFor } from './rest.ts'

/*
 * THE FAULT ROWS' OWN ROADS: each walks the steps that met its fault (src/stageRoom/tries/faults.ts says it as steps) and
 * holds the cell against rules 1 to 7, 9 and 10 of the table, and against rule 8 as far as the page says of
 * itself what floats; a row with nothing selected also reads whether every shape in sight takes a press.
 */

interface Walked {
  findings: Finding[]
  /** What the road pressed or selected. */
  saw: string
  /** What rule 10's exception left out, in one line (a middle under a thing that keeps no room); null where it left out none. */
  leftOut: string | null
  /** How many frames the two seconds of rest were read in. */
  frames: number
  /** Every box as it stood at rest. */
  room: Room
}

/** The room read at rest for two seconds, then as it stands: rules 1, 2, 3, 6, 7 and 8. */
async function atRest(page: Page): Promise<{ findings: Finding[]; frames: number; room: Room }> {
  const stood = await readFor(page, REST_MS, TOLERANCE)
  const room = await readRoom(page)
  return { findings: [...notWhereSaid(room), ...onEachOther(room), ...outsideTheStage(room), ...notReached(room), ...notAtRest(stood), ...undeclared(room)], frames: stood.frames, room }
}

type AtRest = Awaited<ReturnType<typeof atRest>>

/** Rule 10's findings, with what its exception left out kept for the row to say. */
const heldByRule10 = (answer: Rule10, leftOut: LeftOut[]): Finding[] => {
  leftOut.push(...answer.leftOut)
  return answer.findings
}

/**
 * One shape pressed and watched for 700 ms, read at rest (the room, and what lies where the pointer pressed), then
 * pressed twice: rules 2 to 8 of it are added to `findings`. A press on the drawing that does not select its shape
 * is rule 5's (the document is not what it was: on main's build such a press made a shape) and ends the row: `went`
 * is false, and nothing more is judged on a drawing the press changed.
 */
async function pressedAtRest(page: Page, shape: Shape, message: boolean, findings: Finding[], leftOut: LeftOut[]): Promise<AtRest & { went: boolean }> {
  const held = await nodeCount(page)
  const watched = await pressWatched(page, shape)
  const pressed = await readRoom(page)
  // A thing the room hides is said in the status line for as long as it is hidden, and no longer: looked for at the press too, not only after the rest.
  findings.push(...hiddenUnsaid(pressed), ...saidOfNothing(pressed))
  await pointerAway(page, pressed)
  await settled(page)
  // A message passes: it is read while it shows, before the two seconds of rest.
  if (message) {
    const passing = await showMessage(page)
    findings.push(...onEachOther(passing), ...onThePressed(passing, passing.shapes.find((other) => other.id === shape.id) ?? shape))
  }
  const rest = await atRest(page)
  const now = rest.room.shapes.find((other) => other.id === shape.id) ?? shape
  if (shape.under === null && !now.selected) {
    const made = (await nodeCount(page)) - held
    findings.push({ rule: 5, a: 'a press', b: `"${shape.name}"`, says: `the press on "${shape.name}" (${Math.round(shape.middle.x)},${Math.round(shape.middle.y)}) met the drawing and did not select the shape${made > 0 ? `: the drawing holds ${made} more than before it` : ''}${watched.length > 0 ? `; ${watched[0].b} came under the pointer` : ''}` })
    return { ...rest, went: false }
  }
  findings.push(...watched, ...rest.findings, ...onThePressed(rest.room, now), ...heldByRule10(shapesUnderWhatWasSent(rest.room), leftOut), ...(await underThePointer(page, shape.middle, `pressed "${shape.name}"`)), ...(await pressTwice(page, now)))
  return { ...rest, went: true }
}

/**
 * Out of the diagram by a link: the arrival's message is held, ONCE THE VIEW RESTS,
 * against every thing of the room (rule 2) and against the shape arrived at and its pin (rule 4). What the same
 * rules find while the view is still on its way is no finding (the table judges a cell at rest: what happens
 * between two rests is for a review by eye): it is said in what the row saw. Answers that.
 */
async function arrival(page: Page, words: string, findings: Finding[]): Promise<string> {
  const { came, rested, at } = await arriveByLink(page, words)
  if (!rested) throw new Error(`The arrival’s message by the link “${words}” had gone when the view came to rest: the row cannot prove what its look saw.`)
  const found = (room: Room): Finding[] => [...onEachOther(room), ...onThePressed(room, room.shapes.find((shape) => shape.id === at.id) ?? at)]
  findings.push(...found(rested))
  const onItsWay = found(came).map((one) => one.says)
  return `; then out by the link “${words}” to "${at.name}": the arrival’s message read with the view at rest${onItsWay.length > 0 ? `; while the view was on its way: ${onItsWay.join('; ')}` : ''}`
}

export async function walk(page: Page, fault: FaultRow): Promise<Walked> {
  const { cell, road } = fault
  const errors = await open(page, cell, road.drawing)
  errors.push(...(await arrange(page, cell)))
  if (road.key) await page.keyboard.press(road.key)
  await settled(page)
  for (const phase of road.phases ?? []) await toPhase(page, phase)
  if (road.inside) await goInside(page, road.inside)
  if (road.notches) await zoomIn(page, road.notches)
  await settled(page)
  const findings: Finding[] = []
  const leftOut: LeftOut[] = []
  const message = cell['a message'] === 'one showing'
  let saw = 'nothing pressed'
  let rest: AtRest

  if (road.press) {
    const shapes = picked(await readRoom(page), road.press)
    let last = await pressedAtRest(page, shapes[0], message, findings, leftOut)
    let pressed = 1
    for (const shape of shapes.slice(1)) {
      if (!last.went) break
      await page.keyboard.press('Escape')
      await settled(page)
      last = await pressedAtRest(page, shape, message, findings, leftOut)
      pressed += 1
    }
    rest = last
    saw = `${shapes.slice(0, pressed).map((shape) => `"${shape.name}"`).join(', ')} pressed${pressed < shapes.length ? `; the row ended there, ${shapes.length - pressed} more not pressed` : ''}`
    if (road.link && last.went) saw += await arrival(page, road.link, findings)
  } else if (road.frame) {
    const { end, wish } = await frameLetGoWhereTheBarWishes(page)
    await settled(page)
    rest = await atRest(page)
    saw = `${rest.room.shapes.filter((shape) => shape.selected).length} shapes selected by a frame let go at ${Math.round(end.x)},${Math.round(end.y)}: inside the place the bar takes for them where the same frame is let go under them (${Math.round(wish.x)},${Math.round(wish.y)} ${Math.round(wish.width)} x ${Math.round(wish.height)})`
    findings.push(...rest.findings, ...heldByRule10(shapesUnderWhatWasSent(rest.room), leftOut), ...(await underThePointer(page, end, 'let the frame go')))
  } else {
    if (message) findings.push(...onEachOther(await showMessage(page)))
    rest = await atRest(page)
    findings.push(...rest.findings, ...heldByRule10(shapesUnderThings(rest.room), leftOut))
  }
  findings.push(...errors.map((error) => ({ rule: 9, a: 'the page', b: 'an error', says: `the page said: ${error}` })))
  // What is found while a message passes and again at rest is said once.
  const once = findings.filter((found, i) => findings.findIndex((other) => other.says === found.says) === i)
  return { findings: once, saw, leftOut: saysLeftOut(leftOut), frames: rest.frames, room: rest.room }
}
