import type { ReadId } from '../ranks.ts'
import { barPasses } from '../ranks.ts'
import type { Box, Room, Said, Shape, Stood, Thing } from './room.ts'

/*
 * THE RULES OF A CELL, as boxes can say them (the brief's "What each cell asserts"; the numbers are its). Pure:
 * each takes what the one reader read (e2e/stage-room/read.ts) and answers what it found, in a person's words
 * and in px.
 */

/** Two boxes lie on each other by more than this both ways (`lieOn` of e2e/phases-view.spec.ts). */
export const TOLERANCE = 0.5
/**
 * The marker's pin hops this far over its shape: its rest is read with that room. `HOP_PX` of
 * src/hereMarker/place.ts, said a second time: a browser file reads these rules, and that file does not type-check
 * in the browser files' project (its imports name no extension). ./judge.test.ts holds the two equal.
 */
export const PIN_HOPS = 8

export interface Finding {
  rule: number
  /** The two things, by their ids. */
  a: string
  b: string
  /** How far, in px, where the rule measures: how deep two things lie on each other (the smaller side of what they share), how far outside the stage, how far from rest. */
  px?: number
  /** The sentence a red cell says. */
  says: string
}

const px = (n: number): string => `${Math.round(n * 10) / 10}`
/** A box in words: where it stands and how large, to a tenth of a px. */
export const at = (box: Box): string => `${px(box.x)},${px(box.y)} ${px(box.width)} x ${px(box.height)}`

/** How far two boxes lie on each other, or null where they do not by more than the tolerance both ways. */
export function lieOn(a: Box, b: Box): { width: number; height: number } | null {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  return width > TOLERANCE && height > TOLERANCE ? { width, height } : null
}

const deep = (on: { width: number; height: number }): number => Math.min(on.width, on.height)
export const holds = (box: Box, point: { x: number; y: number }): boolean => point.x > box.x && point.x < box.x + box.width && point.y > box.y && point.y < box.y + box.height

/** The drawing's own words: they give way by their own rules and no rule of the room is asked of them. */
export const ofTheDrawing = (thing: Pick<Thing, 'id' | 'of'>): boolean => thing.of === 'drawing' && thing.id !== 'rim-plate' && thing.id !== PIN
const PIN = 'here-marker'
const NAMES = 'shape-names'
const STATUS_LINE = 'the status line'
/** The page writes a place to a tenth of a px (`data-room-at`): so far the room's last pass may stand from it. */
const WRITTEN_TO = 0.1
const furthest = (a: Box, b: Box): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.width - b.width), Math.abs(a.height - b.height))

/** The room did not leave it at its first wish: it was sent elsewhere, sent and made smaller, or folded to its one button. */
export const sentElsewhere = (said: Pick<Said, 'gave' | 'folded'>): boolean => said.gave === 'sent' || said.gave === 'shrink' || said.folded

/**
 * Rule 1: the page is where the function said. Each thing the room placed stands, measured, where the page says
 * the room put it, and the room's last pass says the same place and the same answer; a thing the room hid is
 * not on the page. (A thing that only says what it is, and is given no place, is held by no rule here: a fixed bar.)
 */
export function notWhereSaid(room: Room): Finding[] {
  return room.said.flatMap((said) => {
    const thing = room.things.find((one) => one.id === said.id && (said.key === undefined ? one.of === 'page' : one.of === 'drawing' && one.key === said.key))
    const name = thing?.name ?? said.id
    const found = (b: string, says: string, far?: number): Finding => ({ rule: 1, a: said.id, b, ...(far === undefined ? {} : { px: far }), says })
    if (said.at === null) return thing && said.gave === 'hide' ? [found('its place', `${name} (${at(thing.box)}) is on the page, and the page says the room hid it`)] : []
    if (!thing) return [found('its place', `the page says the room put ${name} at ${at(said.at)}, and no such thing is read in sight on the stage`)]
    const off = furthest(thing.box, said.at)
    const door = said.door
    const differs = door === null ? 'holds no place for it' : door.gave !== said.gave ? `says it gave "${door.gave}" where the page says "${said.gave}"` : door.at === null ? 'says it is hidden' : furthest(door.at, said.at) > WRITTEN_TO ? `says ${at(door.at)}` : null
    return [
      ...(off > TOLERANCE ? [found('its place', `${name} stands at ${at(thing.box)} and the page says the room put it at ${at(said.at)}: ${px(off)} px apart`, off)] : []),
      ...(differs ? [found("the room's last pass", `the page says the room put ${name} at ${at(said.at)}, and the room's last pass ${differs}`)] : []),
    ]
  })
}

/**
 * How the sentence of no room begins: `noRoomWords` of src/ui/stageRoom/noRoomWords.ts, said a second time (a pure
 * folder imports nothing of the window). ./judge.test.ts holds it against that file's text.
 */
export const NO_ROOM_BEGINS = 'No room here for'

const saysNoRoom = (room: Room): boolean => room.statusLine.includes(NO_ROOM_BEGINS)
const hides = (said: Said): boolean => said.gave === 'hide'

/** Rule 3, as the answer says: a thing the room hid for want of room is SAID, by the sentence of no room and no other, where that sentence stands: in the status line, not in a message on the stage. */
export function hiddenUnsaid(room: Room): Finding[] {
  return saysNoRoom(room) ? [] : room.said.filter(hides).map((said) => ({ rule: 3, a: said.id, b: STATUS_LINE, says: `the room hid "${said.id}" for want of room, and the status line does not say so` }))
}

/** The same rule from its other side: the sentence is said for as long as a thing is hidden and no longer. Where the tools stand, whole or folded to their one button, it is not said. */
export function saidOfNothing(room: Room): Finding[] {
  return saysNoRoom(room) && !room.said.some(hides) ? [{ rule: 3, a: STATUS_LINE, b: 'the room', says: 'the status line says there is no room here, and the room hid nothing' }] : []
}

const BAR = 'selection-bar'
/** The bar over a selection passes over a read thing that takes no press, where its row says so (main's bar never kept off it). On one that takes a press it is a finding still: main's own, written as known when a row meets it. */
const barPassesOver = (a: Thing, b: Thing): boolean => [a, b].some((bar, i) => bar.id === BAR && !(i === 0 ? b : a).pressable && barPasses((i === 0 ? b : a).id as ReadId))

/** Rule 2: no thing that takes a press lies under another thing of the room, nor two such on each other. */
export function onEachOther(room: Room): Finding[] {
  const things = room.things.filter((thing) => !ofTheDrawing(thing) && thing.id !== PIN)
  return things.flatMap((a, i) =>
    things.slice(i + 1).flatMap((b) => {
      const on = (a.pressable || b.pressable) && !barPassesOver(a, b) ? lieOn(a.box, b.box) : null
      return on ? [{ rule: 2, a: a.id, b: b.id, px: deep(on), says: `${a.name} (${at(a.box)}) and ${b.name} (${at(b.box)}) lie on each other by ${px(on.width)} x ${px(on.height)} px` }] : []
    }),
  )
}

/** Rule 3: every thing of the page, and every link's plate, is whole inside the stage. */
export function outsideTheStage(room: Room): Finding[] {
  return room.things
    .filter((thing) => !ofTheDrawing(thing) && thing.id !== PIN)
    .flatMap((thing) => {
      const out = Math.max(room.stage.x - thing.box.x, room.stage.y - thing.box.y, thing.box.x + thing.box.width - room.stage.x - room.stage.width, thing.box.y + thing.box.height - room.stage.y - room.stage.height)
      return out > TOLERANCE ? [{ rule: 3, a: thing.id, b: 'the stage', px: out, says: `${thing.name} (${at(thing.box)}) stands ${px(out)} px outside the stage (${at(room.stage)})` }] : []
    })
}

/**
 * Rule 4: nothing on the shape just pressed, nor on its marker's pin. Flat: the shape's box. In 3D the box of
 * eight corners counts too much: the shape's middle and its own name (the scene says whose a name is). A thing
 * the room laid ON the shape, because the shape leaves the stage no room beside it, says so in its answer and may
 * lie there; the pin is kept clear of it all the same.
 */
const laidOnTheShape = (room: Room, thing: Thing): boolean => thing.of === 'page' && room.said.some((said) => said.id === thing.id && said.gave === 'onShape')

export function onThePressed(room: Room, pressed: Shape): Finding[] {
  const pin = room.things.find((thing) => thing.id === PIN)
  const name = room.flat ? undefined : room.things.find((thing) => thing.id === NAMES && thing.shape === pressed.id)
  return room.things
    .filter((thing) => !ofTheDrawing(thing) && thing.id !== PIN)
    .flatMap((thing) => {
      const onShape = laidOnTheShape(room, thing) ? null : room.flat ? lieOn(thing.box, pressed.box) : holds(thing.box, pressed.middle) ? { width: 0, height: 0 } : null
      const onName = name && !laidOnTheShape(room, thing) ? lieOn(thing.box, name.box) : null
      const onPin = pin ? lieOn(thing.box, pin.box) : null
      const lies = `${thing.name} (${at(thing.box)}) lies on`
      const by = (on: { width: number; height: number }): string => `by ${px(on.width)} x ${px(on.height)} px`
      return [
        ...(onShape ? [{ rule: 4, a: thing.id, b: 'selection-shape', ...(room.flat ? { px: deep(onShape) } : {}), says: `${lies} the pressed shape "${pressed.name}" (${at(pressed.box)})${room.flat ? ` ${by(onShape)}` : ': on its middle'}` }] : []),
        ...(onName ? [{ rule: 4, a: thing.id, b: NAMES, px: deep(onName), says: `${lies} the name of the pressed shape "${pressed.name}" (${at(name!.box)}) ${by(onName)}` }] : []),
        ...(onPin ? [{ rule: 4, a: thing.id, b: PIN, px: deep(onPin), says: `${lies} the pin of "${pressed.name}" (${at(pin!.box)}) ${by(onPin)}` }] : []),
      ]
    })
}

/** Rule 6: a press reaches every control that takes a press, also of a thing whose body lets the pointer through (a message's cross). */
export function notReached(room: Room): Finding[] {
  return room.things
    .filter((thing) => thing.reached < thing.controls)
    .map((thing) => ({ rule: 6, a: thing.id, b: 'a press', says: `${thing.name} (${at(thing.box)}): a press reaches ${thing.reached} of its ${thing.controls} controls; the first it does not: ${thing.notReached}` }))
}

/** Rule 7: at rest nothing moves by more than the tolerance and nothing comes or goes. What its row says comes and goes (a message, a sign) is left out, by that word. */
export function notAtRest(stood: Stood): Finding[] {
  return stood.things.flatMap((thing) => {
    if (ofTheDrawing(thing) || thing.moves === 'comesAndGoes') return []
    const room = thing.id === PIN ? PIN_HOPS + TOLERANCE : TOLERANCE
    const moved = thing.furthest > room
    const cameOrWent = thing.framesSeen < stood.frames
    if (!moved && !cameOrWent) return []
    const what = moved ? `moved ${thing.timesMoved} times, up to ${px(thing.furthest)} px from where it stood` : `was there in ${thing.framesSeen} of the frames only`
    return [{ rule: 7, a: thing.id, b: 'rest', ...(moved ? { px: thing.furthest } : {}), says: `${thing.name} ${what}, in ${stood.frames} frames read at rest` }]
  })
}

/** Rule 8, as far as a first sitting reads it: what says on the page that it floats (a toolbar, `data-stage-bar`) is read by a row of ../ranks.ts. */
export function undeclared(room: Room): Finding[] {
  return room.things.filter((thing) => thing.id.startsWith('unlisted:')).map((thing) => ({ rule: 8, a: thing.id, b: 'the lists', says: `${thing.name} (${at(thing.box)}) says that it floats on the stage and no row of src/stageRoom/ranks.ts reads it` }))
}

/** A middle rule 10 does not hold: the shape, and the thing that keeps no room and lies over it, each by its name. */
export interface LeftOut {
  shape: string
  under: string
}

/** Rule 10's answer: what it found, and the middles its exception left out, so that the exception hides nothing. */
export interface Rule10 {
  findings: Finding[]
  leftOut: LeftOut[]
}

/**
 * THE RULE'S EXCEPTION, BY NAME: rule 10 does not hold a shape's middle under a thing that
 * told the room a fit keeps no room for it (`room: 'none'` of ../types.ts). The view frames the drawing itself
 * there and the thing lies over the drawing's top BY RULE: a shape
 * under it is reached after the thing's x, or once the thing is moved. Under a thing that keeps its room a middle
 * is a finding still.
 */
const underNoRoomKept = (room: Room, shape: Shape): boolean => shape.underThing !== null && room.noRoomKept.includes(shape.underThing)

/** Every shape in sight takes a press on its middle: what a row with nothing selected holds of rule 10. */
export function shapesUnderThings(room: Room): Rule10 {
  const under = room.shapes.filter((shape) => shape.under !== null)
  return {
    findings: under.filter((shape) => !underNoRoomKept(room, shape)).map((shape) => ({ rule: 10, a: shape.name, b: shape.under!, says: `a press on the middle of "${shape.name}" (${px(shape.middle.x)},${px(shape.middle.y)}) meets ${shape.under}, not the drawing` })),
    leftOut: under.filter((shape) => underNoRoomKept(room, shape)).map((shape) => ({ shape: shape.name, under: room.things.find((thing) => thing.id === shape.underThing)?.name ?? shape.underThing! })),
  }
}

/** Rule 10: wherever a thing the room placed is not at its first wish, every OTHER shape in sight still takes a press. (At its first wish main's bar lies over neighbours, and that stays.) */
export function shapesUnderWhatWasSent(room: Room): Rule10 {
  return room.said.some(sentElsewhere) ? shapesUnderThings({ ...room, shapes: room.shapes.filter((shape) => !shape.selected) }) : { findings: [], leftOut: [] }
}

/** What the exception left out in a row, in one line: how many middles, under what, and whose; each said once, however often the row read it. Null where it left out none. */
export function saysLeftOut(leftOut: readonly LeftOut[]): string | null {
  const once = leftOut.filter((one, i) => leftOut.findIndex((other) => other.shape === one.shape && other.under === one.under) === i)
  const said = [...new Set(once.map((one) => one.under))].map((under) => {
    const shapes = once.filter((one) => one.under === under).map((one) => `"${one.shape}"`)
    return `rule 10 left out ${shapes.length} ${shapes.length === 1 ? 'middle' : 'middles'} under ${under}, which keeps no room (\`room: 'none'\`): ${shapes.join(', ')}`
  })
  return said.length > 0 ? said.join('; ') : null
}
