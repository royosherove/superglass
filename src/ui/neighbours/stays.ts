import type { Box } from '../kit/placement'
import { FROM_EDGE, within } from '../whatIs/place'
import type { Corner } from '../whatIs/place'

/**
 * Where the card of arrival stands after a press on a neighbour (a person travels round the graph from card
 * to card): WHERE THE LAST CARD STOOD, so that the hand, which was in the
 * old card, is in the new one and five hops are five presses. Pure: every box is of the page, in pixels of the
 * window.
 */

/** How much two boxes may share each way before one LIES ON the other, in pixels: a hairline that touches is no cover. */
const LIES_ON = 4

/** How much of one direction two stretches share; nothing or less where they are apart. */
const shared = (a: number, aLong: number, b: number, bLong: number): number => Math.min(a + aLong, b + bLong) - Math.max(a, b)

const liesOn = (card: Box, shape: Box): boolean => shared(card.left, card.width, shape.left, shape.width) > LIES_ON && shared(card.top, card.height, shape.top, shape.height) > LIES_ON

/** True for a box that is whole on the stage: within it, up to its very edge. */
export const wholeOn = (box: Box, stage: Box): boolean => within(box, stage, 0)

/** A card's edge as near to `wanted` as it is whole on the stage: moved back by what it lacks, never past the edge it begins at. */
const kept = (wanted: number, long: number, from: number, room: number): number => Math.max(from + FROM_EDGE, Math.min(wanted, from + room - FROM_EDGE - long))

/**
 * True where a card that stands at `card` GIVES WAY TO THE SHAPE GONE TO: it would lie on `shape`, the box of
 * that shape with its name. A shape that is not whole on the stage is not given way to: it is on its way, and
 * the camera brings it onto the stage. `shape` is null where the camera does not see it.
 */
function givesWayTo(card: Box, stage: Box, shape: Box | null): boolean {
  return shape !== null && wholeOn(shape, stage) && liesOn(card, shape)
}

/**
 * The corner of the card of arrival: `corner`, where the card the press was made in stood. A card of `size`
 * that is not whole on the `stage` there (it is higher than the last: every neighbour is listed) is moved UP by
 * what it lacks and LEFT by what it lacks, never past the stage's top or left edge: it is never turned to the
 * other side of its corner, which would leave the hand outside it. Before its size is known (null) it comes at
 * the corner itself and says its size there.
 *
 * IT GIVES WAY TO THE SHAPE GONE TO, and to nothing else (`givesWayTo`): null where the card would lie on
 * `shape`: the card then stands AT the shape, as "What is this shape?" puts it. Where the camera brings that
 * shape onto the stage, the card is asked again once the camera rests (./hop.ts).
 */
export function staysAt(corner: Corner, size: { width: number; height: number } | null, stage: Box, shape: Box | null): Corner | null {
  if (!size) return corner
  const stands = { left: kept(corner.left, size.width, stage.left, stage.width), top: kept(corner.top, size.height, stage.top, stage.height) }
  return givesWayTo({ ...stands, ...size }, stage, shape) ? null : stands
}
