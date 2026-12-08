import { Vector3 } from 'three'
import { nodeStandingTopY, rotateLocal } from '../../model/geometry'
import type { ArchDocument, NodeItem, Vec2 } from '../../model/types'
import type { Box } from '../factory/plateLayout'
import { drawnBounds } from '../factory/waitRules'

/**
 * Where the sign of a breakpoint stands and how large it is: the rules, with no scene in them.
 *
 * A BREAKPOINT'S SIGN STANDS OVER ONE CORNER OF ITS SHAPE, THE NORTH-WEST ONE (the upper left of a shape
 * nobody turned, in the flat view), AND IT MOVES ONLY WHEN ITS SHAPE MOVES (it must not move as a person
 * moves the map around). Its stem's foot stands on that corner, at the
 * height of the shape's top (`markFoot`), and its middle `MARK_RISE` pixels above it, "above" meaning up on
 * the page. It is one size on the page at any zoom. The corner is of the shape's own frame: it turns with a
 * shape a person turned, and goes round with the drawing as the camera turns in 3D. Nothing makes the sign
 * leave it: the readable names keep off its room (`markRoom`, ./markRooms.ts), a flag moves on, and work, a
 * wait's sign and another breakpoint's sign are drawn under it where they meet it.
 *
 * `markStands` and what it reads are the rule of the marks that DO look for a free seat round a shape, the
 * start and end flags and the decisions' tags (src/scene/startEnd, src/scene/decisions): the sign of a
 * breakpoint asks it nothing.
 */

/** How large the mark is across, in pixels of the stage. */
export const MARK_SIZE = 20
/** The mark of the breakpoint a run stands at. */
export const STOPPED_SIZE = 26
/** How far above the shape's corner the middle of a mark stands. */
export const MARK_RISE = 16
/** What is drawn round the sign: a dark hairline, and inside it the white rim of the mark of a stop. */
export const HAIRLINE = 1
export const RIM = 3
/** Over what a run prints at a shape, the signs (63) and a callout (80), and over the readable names (45); under the cards (95). */
export const MARK_ORDER = 90

/** How a mark that looks for a free seat is drawn where it stands: over a corner of its shape, at the head of its shape's name, over that name. */
export type MarkForm = 'corner' | 'head' | 'over'

/** A place such a mark can take: its form, the point of the page its foot stands on (the middle of its lower edge), and the room it takes there. */
export interface MarkSeat {
  form: MarkForm
  foot: { x: number; y: number }
  box: Box
}

/** How large the sign of a breakpoint is drawn, in pixels of the stage: the sign with what is drawn round it, and the stem under it. */
export function markSize(stopped: boolean): { width: number; height: number; across: number; margin: number } {
  const across = stopped ? STOPPED_SIZE : MARK_SIZE
  const margin = stopped ? RIM + HAIRLINE : HAIRLINE
  return { width: across + 2 * margin, height: margin + across / 2 + MARK_RISE, across, margin }
}

/**
 * The corners of what is drawn of a shape, from the shape's middle, on its layer's plane, turned with the
 * shape: north-west, south-west, north-east, south-east. The sign of a breakpoint stands over the first; a
 * flag and a tag try them in turn.
 */
export function markCorners(node: NodeItem): Vec2[] {
  const { west, east, north, south } = drawnBounds(node)
  return [rotateLocal(node, west, north), rotateLocal(node, west, south), rotateLocal(node, east, north), rotateLocal(node, east, south)]
}

/**
 * The point of the diagram the sign of a breakpoint stands over: the north-west corner of what is drawn of
 * its shape, at the height of the shape's top. A point of its own each call: a caller may change it.
 */
export function markFoot(doc: ArchDocument, node: NodeItem): Vector3 {
  const corner = markCorners(node)[0]
  return new Vector3(node.position.x + corner.x, nodeStandingTopY(doc, node), node.position.z + corner.z)
}

/** The room a sign takes on the page, in pixels of the stage, given where its foot is seen: the sign with what is drawn round it, and its stem. */
export function markBox(foot: { x: number; y: number }, stopped: boolean): Box {
  const { width, height } = markSize(stopped)
  return { x: foot.x - width / 2, y: foot.y - height, width, height }
}

/**
 * The room the readable names keep off, given where a sign's foot is seen: THE PLAIN SIGN'S BOX, whatever
 * the sign's state, so that no name moves when a run stops. The stop's larger sign is drawn over what it
 * meets beyond it for as long as the run stands there (`MARK_ORDER`). The other body, should the names keep
 * off the stop's sign too: its box at the top of a beat, 41 by 40 px on the same foot (it met twice as many
 * names of other shapes where it was counted).
 */
export function markRoom(foot: { x: number; y: number }): Box {
  return markBox(foot, false)
}

const overlap = (a: Box, b: Box): number => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))

/** How a place lies on the stage as it stands: whether the stage's edge cuts it, how much it covers of what steps aside for no mark, and the most it could cover (`all`). */
function lies(box: Box, taken: readonly Box[], frame: { width: number; height: number }): { cut: boolean; covers: number; all: number } {
  const cut = box.x < 0 || box.y < 0 || box.x + box.width > frame.width || box.y + box.height > frame.height
  return { cut, covers: taken.reduce((sum, other) => sum + overlap(box, other), 0), all: box.width * box.height * taken.length }
}

/**
 * Which of its places a flag or a tag takes: the place of `seats` at this index. `taken` is what stands on
 * the stage and steps aside for no such mark, `was` the place the mark took in the last drawing.
 *
 * A mark is drawn whole: no place where the stage's edge would cut it, while another keeps it whole. It
 * stays where it stood while that place is free, so that it does not hop as the stage changes round it; else
 * it takes the first free place; and where none is free it keeps its own while that is whole, never because
 * another became a little better, else stands where it covers least, over what is
 * there: it is never left out.
 */
export function markStands(seats: ReadonlyArray<MarkSeat | null>, taken: readonly Box[], frame: { width: number; height: number }, was: number | null): number {
  const lie = seats.map((seat) => (seat ? lies(seat.box, taken, frame) : null))
  const whole = (index: number): boolean => lie[index]?.cut === false
  const free = (index: number): boolean => whole(index) && lie[index]?.covers === 0
  if (was !== null && free(was)) return was
  const first = [...seats.keys()].find(free)
  if (first !== undefined) return first
  if (was !== null && whole(was)) return was
  // Nothing is free, and the mark holds no whole place: the whole one that covers least, else the cut one that does; its own where no other covers less.
  const covers = (index: number): number => {
    const one = lie[index]
    return one ? one.covers + (one.cut ? one.all + 1 : 0) : Number.POSITIVE_INFINITY
  }
  let best = was ?? 0
  let least = was === null ? Number.POSITIVE_INFINITY : covers(was)
  for (const index of seats.keys()) {
    if (covers(index) < least) {
      least = covers(index)
      best = index
    }
  }
  return best
}

/**
 * How long after the view last moved (a turn, a zoom, a pan) it still counts as moving for a mark that looks
 * for a free seat, in milliseconds: a third of a second, twenty drawings; a notch of the wheel and the next
 * are one move. While the view moves such a mark keeps its seat (src/scene/startEnd).
 */
export const HOLD_MS = 320

/**
 * The stage as far as the place of a mark that looks for a free seat asks: the stop the run stands at (null
 * while it stands at none), the drawing, the view (the camera's and the stage's own numbers), and the books
 * of the names it keeps off as the last drawing left them.
 */
export interface Rest {
  stop: object | null
  drawing: object
  view: readonly number[]
  names: readonly object[]
}

/** True where two drawings are seen in the same view. */
export function sameView(a: Pick<Rest, 'view'>, b: Pick<Rest, 'view'>): boolean {
  return a.view.length === b.view.length && a.view.every((value, index) => value === b.view[index])
}

/** How many times the mark of a stop beats, and how long one beat lasts by the wall clock. */
export const STOP_BEATS = 3
export const STOP_BEAT_MS = 600
/** How much larger the mark of a stop is at the top of a beat. */
export const BEAT_GROWS = 0.2

/**
 * How far a beat of the mark of a stop has come, `since` milliseconds after the run stopped there: 0 at rest
 * to 1 at its top. Null once its three beats are over, and always where less motion is asked: the mark stands,
 * and nothing asks for another frame.
 */
export function stopBeat(since: number, still: boolean): number | null {
  if (still || since < 0 || since >= STOP_BEATS * STOP_BEAT_MS) return null
  return Math.sin(Math.PI * ((since % STOP_BEAT_MS) / STOP_BEAT_MS))
}
