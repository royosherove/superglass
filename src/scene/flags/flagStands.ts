import { Vector3 } from 'three'
import { nodeStandingTopY } from '../../model/geometry'
import type { ArchDocument, NodeItem } from '../../model/types'
import { BEAT_GROWS, MARK_ORDER, markCorners, markStands, STOP_BEAT_MS } from '../breakpoints/breakRules'
import type { MarkSeat } from '../breakpoints/breakRules'
import type { Box } from '../factory/plateLayout'

/**
 * The flag on a shape that somebody else changed: where it stands on the stage, how large it is, how many
 * are drawn and how it comes. The rules, with no scene in them.
 *
 * The flag is a pennant on a pole. ITS FIRST PLACE: THE FOOT OF THE POLE STANDS ON THE NORTH EDGE OF ITS SHAPE,
 * A QUARTER OF THE WAY FROM THE WEST CORNER, at the height of the shape's top, and the cloth flies to the
 * right, upright. Every place is of the shape's own frame, so it turns with a shape a person turned and goes
 * round with the drawing in 3D. Each corner of a shape has a mark of its own (the sign of a breakpoint, the
 * start and end flags, the tag of a decision), and over the middle of the edge stand the marker of a selection
 * and the bar over a selection: a quarter along is free of all of them.
 *
 * THE FLAG LOOKS FOR A FREE PLACE (`FLAG_PLACES`, `flagTakes`): where something that it keeps clear of stands
 * on its first place, or the edge of the stage would cut it there, it takes the next one. Nothing steps aside
 * for it, and it is never left out.
 */

/**
 * The pennant as the page draws it on the count of changes and on the row of a step
 * (src/ui/flags/Pennant.tsx): a pole with round ends and a cloth of three corners, in a box of 20 by 24. The
 * stage paints the same form, `FLAG_TIMES` as large.
 */
export const PENNANT = {
  width: 20,
  height: 24,
  pole: { x: 4, top: 2, foot: 22, thick: 2 },
  cloth: [
    { x: 5, y: 3 },
    { x: 18, y: 8 },
    { x: 5, y: 13 },
  ],
} as const

/** How many times the page's pennant the flag of the stage is: 40 by 48 pixels of the stage, at any zoom. */
export const FLAG_TIMES = 2

/** How large a flag is on the page, in pixels of the stage. */
export const FLAG_SIZE = { width: PENNANT.width * FLAG_TIMES, height: PENNANT.height * FLAG_TIMES } as const

/** The lowest point of the pole, its round end, from the upper left corner of the flag: the point that stands on the shape. */
export const POLE_FOOT = { x: PENNANT.pole.x * FLAG_TIMES, y: (PENNANT.pole.foot + PENNANT.pole.thick / 2) * FLAG_TIMES } as const

/** How far along the north edge of its shape, from the west corner, the foot of the pole stands. */
export const ALONG_NORTH = 0.25

/** The most flags that are drawn at once: a stage on which every shape wears a flag points at nothing. The rest are counted, and come as flags are taken. */
export const MOST_FLAGS = 60

/** Over the names, the signs of the breakpoints and the start and end flags (92); under the cards of a run (95). */
export const CHANGE_FLAG_ORDER = MARK_ORDER + 3

/**
 * The point of the diagram the foot of a flag's pole stands on: `ALONG_NORTH` of the way from the north-west
 * corner of what is drawn of the shape to its north-east corner, at the height of the shape's top.
 */
export function flagFoot(doc: ArchDocument, node: NodeItem): Vector3 {
  const [west, , east] = markCorners(node)
  return new Vector3(node.position.x + west.x + (east.x - west.x) * ALONG_NORTH, nodeStandingTopY(doc, node), node.position.z + west.z + (east.z - west.z) * ALONG_NORTH)
}

/** The room a flag takes on the page, in pixels of the stage, given where the foot of its pole is seen. */
export function flagRoom(foot: { x: number; y: number }): Box {
  return { x: foot.x - POLE_FOOT.x, y: foot.y - POLE_FOOT.y, ...FLAG_SIZE }
}

/**
 * The places of a flag on its shape, in the order it tries them: where the foot of its pole stands. The
 * north-east corner is none (a warning mark and the chip of a diagram inside stand there), and neither is the
 * north-west one (the sign of a breakpoint and the start flag).
 */
export const FLAG_PLACES = ['north', 'south-east', 'south-west'] as const
export type FlagPlace = (typeof FLAG_PLACES)[number]

/** The points of the diagram the foot of a flag's pole can stand on, one for each of `FLAG_PLACES`, at the height of the shape's top. */
export function flagFeet(doc: ArchDocument, node: NodeItem): Vector3[] {
  const [, southWest, , southEast] = markCorners(node)
  const top = nodeStandingTopY(doc, node)
  return [flagFoot(doc, node), ...[southEast, southWest].map((corner) => new Vector3(node.position.x + corner.x, top, node.position.z + corner.z))]
}

/**
 * Which of its places a flag takes, as an index of `FLAG_PLACES`, given where the foot of its pole would be
 * seen at each (null: behind the eye, no place) and what stands on the stage that a flag keeps clear of: the
 * first that is whole on the stage and free; where none is free, the one that covers least. The flag is never
 * left out (`markStands`, the one rule of a mark's place, asked with no memory).
 *
 * `held` is the place the flag keeps while the view moves, whatever comes to stand there, until the edge of
 * the stage cuts it; null at rest, where the place is asked anew.
 */
export function flagTakes(seen: ReadonlyArray<{ x: number; y: number } | null>, taken: readonly Box[], frame: { width: number; height: number }, held: number | null): number {
  const seats = seen.map((foot): MarkSeat | null => (foot ? { form: 'corner', foot, box: flagRoom(foot) } : null))
  const kept = held === null ? null : (seats[held]?.box ?? null)
  if (held !== null && kept && kept.x >= 0 && kept.y >= 0 && kept.x + kept.width <= frame.width && kept.y + kept.height <= frame.height) return held
  return markStands(seats, taken, frame, null)
}

/**
 * How far the one beat of a flag has come, `since` milliseconds after the flag was first drawn: 0 at rest to
 * 1 at its top. Null once the beat is over, and always where less motion is asked: the flag stands, and
 * nothing asks for another drawing.
 */
export function flagBeat(since: number, still: boolean): number | null {
  if (still || since < 0 || since >= STOP_BEAT_MS) return null
  return Math.sin(Math.PI * (since / STOP_BEAT_MS))
}

/** How many times its size a flag is drawn at a moment of its beat, about the foot of its pole. */
export function flagGrown(beat: number | null): number {
  return 1 + BEAT_GROWS * (beat ?? 0)
}
