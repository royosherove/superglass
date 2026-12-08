import type { ID } from '../../model/types'
import { BADGE_UNDER_DOTS, badgesToDraw } from '../factory/badgeRules'
import type { BadgeAsk } from '../factory/badgeRules'
import type { Box } from '../factory/plateLayout'
import { boxesMeet, boxMeetsDisc, NAME_AIR, NAME_STACK, nearestItsShape, overlapArea } from './nameRules'
import type { NamePut, NameSign, NameStage } from './nameRules'

/**
 * The names first, the lines after: a name must not jump from under its shape to over it when "Shapes show"
 * changes.
 *
 * With a choice of "Shapes show" on, the names are laid out as with nothing chosen: no name is asked anything of
 * a line the choice prints, of the line of a shape in a person's hand, or of the line of a shape a run lights.
 * Those lines have the room the names leave, and this says where each of them hangs and which have no room.
 * Arithmetic on boxes in pixels of the stage, y down, as `nameRules.ts`.
 */

/**
 * Whether the names come first and the lines after, in a view: a choice of "Shapes show" is on (`chosen`; 'none':
 * nothing is chosen) in a view that opens with nothing chosen (`opensWith`), where a choice is something a person
 * turns on. A view that opens with a choice that reads a run (Simulate and Bottleneck
 * with Waiting, Observe with Time) is about its lines: there the names and the lines are laid out as with
 * nothing chosen in the names' own layout, a name where its line has room and the lines by their own rule,
 * whatever is chosen there afterwards: one rule for a view.
 */
export function namesComeFirst(chosen: string, opensWith: string): boolean {
  return chosen !== 'none' && opensWith === 'none'
}

/** A line of the stage as it is asked for its room. */
export interface LineAsk {
  id: ID
  /** Where the lines' own sums hang it: under its shape's picture, and under the name that lies there. */
  box: Box
  /** How far inside its box its words begin: the wash of a line of numbers (`BadgeAsk.rim`). */
  rim: number
  /** Its shape is pointed at or selected: its numbers are read at once, where they hang with nothing chosen. */
  hand: boolean
  /** Its shape is selected: the place over the shape is its marker's (src/scene/hereMarker). */
  selected: boolean
  /** Its shape is lit while others are stepped back. */
  lit: boolean
  /** Its shape wears this very line with nothing chosen too (the person's own numbers): the names were laid out with it, and it is drawn as it is then. */
  own: boolean
}

/** What the lines are laid out among, once the names stand. */
export interface LineStage extends Pick<NameStage, 'frame' | 'shapes' | 'signs'> {
  names: ReadonlyMap<ID, NamePut>
  /** The work that rests at the shapes, as it is drawn (`NameStage.piles`). */
  piles: readonly Box[]
  /**
   * "Numbers" is chosen: the signs' words stand as with nothing chosen and do not step aside for a line (the
   * names' index tells them so), so a line keeps off a sign under its shape too.
   */
  wordsStay: boolean
}

/** Where the lines of a stage stand once the names do. */
export interface LinesPlaced {
  /** Every line where it hangs: under its shape, or over it; a line that waits, where it would hang under. */
  hung: ReadonlyMap<ID, Box>
  /** The shapes whose line hangs over them, with the line's box: it had no room under its shape's name. */
  over: ReadonlyMap<ID, Box>
  /** The shapes whose line waits: it is not drawn until it has room. */
  waiting: ReadonlySet<ID>
}

/** No line is placed: with nothing chosen the lines hang by their own rule, and the names are laid out with them. */
export const NO_LINES_PLACED: LinesPlaced = { hung: new Map(), over: new Map(), waiting: new Set() }

/**
 * Where a line hangs under its shape once the names stand: under the shape's readable name where that stands
 * under the shape (picture, name, line: the lines' own layout lowers it `NAME_STACK` under the name), else where
 * the lines' own sums put it.
 */
export function lineHangs(line: Box, name: NamePut | undefined): Box {
  if (name?.place !== 'under') return line
  const y = Math.max(line.y, name.box.y + name.box.height + NAME_STACK)
  return y === line.y ? line : { ...line, y }
}

/**
 * Where a line hangs over its shape: centred over the shape's box as the shape is seen (in 3D over its top), its
 * foot as far over the box as its head hangs under a shape or a name (`NAME_STACK`: the mark at a shape's corner
 * stands that far over its top). On whole pixels, as every line. `clear`: another distance over the top: while
 * its shape shows its connection dots, the one that clears the dot at the shape's north (`BADGE_UNDER_DOTS`, as
 * a line under a shape steps down clear of the south one).
 */
export function lineOver(line: Box, shape: Box, clear = NAME_STACK): Box {
  return { x: Math.round(shape.x + shape.width / 2 - line.width / 2), y: Math.round(shape.y - clear - line.height), width: line.width, height: line.height }
}

/** One of two lines would cover words of the other: the lines' own test, asked of the lines' own rule. */
function wordsMeet(a: BadgeAsk, b: BadgeAsk): boolean {
  return overlapArea(a.box, b.box) > 0 && badgesToDraw([{ ...a, kept: true }, { ...b, kept: false }], []).size === 1
}

/**
 * The lines that stand, of lines that lie on nothing: the lines' own rule (`badgesToDraw`: no line covers the
 * words of one that stands; a kept one always stands), which takes the nearest first. Here the nearest is the
 * one in the fewest others' way, so that none is left out that fits (of three in a row whose middle one covers
 * both its neighbours' the two outer stand, not the middle one alone); then as the document has them, which no
 * hand changes. `before`: the lines that stand already.
 */
function standing(clear: readonly BadgeAsk[], before: readonly BadgeAsk[] = []): Set<ID> {
  const asked = clear.map((line) => ({ ...line, depth: 0 }))
  for (let i = 0; i < asked.length; i++) {
    for (let j = i + 1; j < asked.length; j++) {
      if (!wordsMeet(asked[i], asked[j])) continue
      asked[i].depth++
      asked[j].depth++
    }
  }
  return badgesToDraw([...before.map((line) => ({ ...line, kept: true })), ...asked], [])
}

/**
 * Where each line of a stage hangs once the names stand, and which wait.
 *
 * UNDER ITS SHAPE FIRST (`lineHangs`). A line has room there where it lies on no readable name (the names' air
 * round it), on no other shape's picture and, with "Numbers" chosen, on no sign of what work waits for; and
 * where it covers the words of no line that stands. Before the rest stand the lines of the person's own numbers
 * (drawn as they are with nothing chosen: the names were laid out with them) and of the lit shapes.
 *
 * ELSE OVER ITS SHAPE (`lineOver`: where a name went that a line had thrown, the line
 * goes now, and the name stays). That place is free where the line is wholly on the stage, lies on no readable
 * name, no shape, no sign and no work that rests at a shape, covers the words of no line that stands, and is
 * nearer its own shape than any other: nothing ties it to its shape but its place. A line that has room under
 * its shape never goes over.
 *
 * ELSE IT WAITS: it is not drawn until it has room.
 *
 * THE HAND COMES LAST, and moves as little as it can: all of the above is worked out as if no shape were pointed
 * at or selected. A line that is drawn stays where it is when its shape is pointed at: the numbers are in sight
 * (over its shape it steps clear of the shape's north connection dot, no more). A line comes for the hand, under
 * its shape's name, where it hangs with nothing chosen and over whatever stands there, in two cases alone: it
 * waits; or it hangs over a shape that is selected, where the marker of what is selected stands and would hide
 * its words. A line whose words it then covers waits for as long. That one does not go over for it: a line would
 * hop over its shape and back each time the pointer passes its neighbour.
 */
export function placeLines(lines: readonly LineAsk[], stage: LineStage): LinesPlaced {
  const under = new Map<ID, Box>()
  const over = new Map<ID, Box>()
  const waiting = new Set<ID>()
  const asBadge = (line: LineAsk, box: Box, kept = false): BadgeAsk => ({ id: line.id, box, rim: line.rim, kept, depth: 0 })
  const shapeOf = (id: ID): { id: ID; box: Box } | undefined => stage.shapes.find((shape) => shape.id === id)

  const clear: BadgeAsk[] = []
  for (const line of lines) {
    const box = lineHangs(line.box, stage.names.get(line.id))
    under.set(line.id, box)
    if (line.own || !(onName(box, stage.names) || onShape(box, line.id, stage.shapes) || (stage.wordsStay && onSign(box, stage.signs)))) clear.push(asBadge(line, box, line.own || line.lit))
  }
  const hangs = standing(clear)
  const tries: BadgeAsk[] = []
  for (const line of lines) {
    if (hangs.has(line.id)) continue
    const shape = shapeOf(line.id)
    const place = shape ? lineOver(line.box, shape.box) : null
    if (shape && place && freeOver(place, shape, stage)) tries.push(asBadge(line, place))
    else waiting.add(line.id)
  }
  const up = standing(
    tries,
    clear.filter((line) => hangs.has(line.id)),
  )
  for (const line of tries) {
    if (up.has(line.id)) over.set(line.id, line.box)
    else waiting.add(line.id)
  }

  for (const line of lines) {
    if (!line.hand) continue
    const shape = shapeOf(line.id)
    if (shape && over.has(line.id) && !line.selected) over.set(line.id, lineOver(line.box, shape.box, BADGE_UNDER_DOTS))
    if (!waiting.delete(line.id) && !(line.selected && over.delete(line.id))) continue
    const come = asBadge(line, under.get(line.id)!, true)
    for (const other of lines) {
      if (other.id === line.id || other.own || other.hand || waiting.has(other.id)) continue
      if (!wordsMeet(asBadge(other, over.get(other.id) ?? under.get(other.id)!), come)) continue
      waiting.add(other.id)
      over.delete(other.id)
    }
  }
  return { hung: new Map([...under, ...over]), over, waiting }
}

function freeOver(box: Box, own: { id: ID; box: Box }, stage: LineStage): boolean {
  const { frame } = stage
  if (box.x < 0 || box.y < 0 || box.x + box.width > frame.width || box.y + box.height > frame.height) return false
  if (onName(box, stage.names) || onShape(box, null, stage.shapes) || onSign(box, stage.signs)) return false
  return !stage.piles.some((tile) => overlapArea(box, tile) > 0) && nearestItsShape(box, own, stage.shapes)
}

function onName(box: Box, names: ReadonlyMap<ID, NamePut>): boolean {
  for (const name of names.values()) if (boxesMeet(box, name.box, NAME_AIR)) return true
  return false
}

/** On a shape's picture: under its shape a line is not held against its own shape, whose box in a turned view reaches lower than the pin the line hangs from. */
function onShape(box: Box, own: ID | null, shapes: NameStage['shapes']): boolean {
  return shapes.some((shape) => shape.id !== own && overlapArea(box, shape.box) > 0)
}

function onSign(box: Box, signs: readonly NameSign[]): boolean {
  return signs.some((sign) => boxMeetsDisc(box, sign.x, sign.y, sign.reach) || (sign.text !== null && overlapArea(box, sign.text) > 0))
}
