import { boxesOverlap } from '../kit/placement'
import type { Box } from '../kit/placement'

/**
 * In which order a connector's card tries its four places round the pointer:
 * fewest end shapes, then the side the hand came from, then the fixed order. A place that lies on fewer of
 * the two shapes the connector joins comes before all else, and where none is free of them the order rules too:
 * a hand that goes on along the line comes onto the shape, not into the card. Among equals the place on the side
 * the hand came from, so that what lies ahead of the hand stays free. Nothing else that a hand could press next
 * is counted: the card stands `CLEAR_OF_NEXT` from the pointer, where no place lies on anything within the
 * hand's reach. Pure: boxes and points of the window in, an order out; what the stage shows is read by who asks
 * (src/ui/whatIs), as the card's place is chosen.
 */

/** A point of the window, in pixels. */
export interface Point {
  x: number
  y: number
}

/** What stands round a connector on the screen, as far as its card's place asks. */
export interface Around {
  /** The two shapes the connector joins. */
  ends: readonly Box[]
}

/** How far from the pointer a line or a shape is something a hand could press next. */
const NEXT_REACH = 40

/**
 * How far from the pointer a connector's card stands, each way: 29 px, the least
 * whole distance at which the nearest corner of each of its four places is out of `NEXT_REACH` (29 px each way
 * are 41 px to the corner; 28 would be 39.6). So nothing a hand could press next lies under the card in any of
 * its places, and their order has no such thing to count.
 */
export const CLEAR_OF_NEXT = Math.ceil(NEXT_REACH / Math.SQRT2)

/** On how many of the two axes `place` lies on the side of the pointer the hand came from. */
function sidesCameFrom(place: Box, pointer: Point, cameFrom: Point | null): number {
  if (!cameFrom) return 0
  const middle = { x: place.left + place.width / 2, y: place.top + place.height / 2 }
  const same = (to: number, from: number): boolean => to * from > 0
  return Number(same(middle.x - pointer.x, cameFrom.x - pointer.x)) + Number(same(middle.y - pointer.y, cameFrom.y - pointer.y))
}

/**
 * The order of `places` (the card's four boxes round the pointer, in their fixed order) as their numbers, best
 * first, by the rule at the head of this file.
 */
export function placeOrder(places: readonly Box[], pointer: Point, cameFrom: Point | null, around: Around): number[] {
  const told = places.map((place, fixed) => ({
    fixed,
    ends: around.ends.filter((end) => boxesOverlap(place, end)).length,
    behind: sidesCameFrom(place, pointer, cameFrom),
  }))
  return told.sort((a, b) => a.ends - b.ends || b.behind - a.behind || a.fixed - b.fixed).map((place) => place.fixed)
}
