import { rotateLocal } from '../model/geometry'
import type { EdgeEnd, NodeItem } from '../model/types'
import { anchorOnSide, isCompassSide, nearestAnchor, nodeFootprint, sideAnchor, standingOutline } from './outline'
import type { CompassSide } from './outline'

/**
 * The sides of a connector's end are sides of the stage: north is the top of the page, however the shape is
 * rotated. The name of a shape stays level as well: it lies under the south of the stage and no reader asks
 * here for its side. Two things are asked here: which side of the stage an end has come to that was saved
 * while a side was a side of the shape itself (`tiedToStage`), and, by the quarter that a turn is nearest to,
 * the room of a shape as it stands, which wraps its name (`standingSize` of scene/nodes/labelLayout.ts).
 */

/** The four sides clockwise as seen from above, the way a rotation counts. */
const CLOCKWISE: readonly CompassSide[] = ['e', 's', 'w', 'n']

/**
 * The side of the stage that a side of the shape itself faces as the shape stands: the one it mostly faces. At
 * exactly 45 degrees each side keeps the one it had before the turn, so the four never share a side.
 */
export function facedOnStage(node: NodeItem, own: CompassSide): CompassSide {
  const quarters = Number.isFinite(node.rotation) ? Math.round(node.rotation / 90 - 1e-9) : 0
  return CLOCKWISE[(((CLOCKWISE.indexOf(own) + quarters) % 4) + 4) % 4]
}

/**
 * True for the one kind of end that a rotation tells apart: one with a side n, e, s or w on a shape that is
 * rotated. Every other end reads the same whether sides are of the stage or of the shape itself.
 */
export function sideOnRotatedShape(node: NodeItem, end: EdgeEnd): boolean {
  return isCompassSide(end.side) && Number.isFinite(node.rotation) && node.rotation !== 0
}

/** An end tied anew stands this near to where it stood, in units of the stage, or it takes the nearest place there is. */
const STOOD_WITHIN = 0.05

/** Places along a side are kept to a millionth: far finer than the eye, and short in a file. */
function tidy(offset: number): number {
  return Math.round(offset * 1e6) / 1e6 + 0
}

/**
 * An end of a drawing that was saved while the side of an end was a side of the shape itself and turned with
 * it, as the end it is now: on the side of the stage its line left along, at the place where it stood. So a
 * drawing of before opens with every line where it was seen last, and from then on a turn moves no end.
 *
 * An end with no compass side, and any end of a shape that is not rotated, is returned as it is. An end that
 * stood in the middle of its side and still stands there keeps no place of its own (it shares the side in
 * lanes as before). Ends that shared a side in lanes at any other turn are all tied to one place, where the
 * middle of their side stood, and the router gives each its lane beside that place (`groupOf` in routing.ts).
 * Where the outline hides the place from its side of the stage (a dent of a cloud or of a picture) the end
 * takes the nearest place of the outline that a side can reach.
 */
export function tiedToStage(node: NodeItem, end: EdgeEnd): EdgeEnd {
  if (!sideOnRotatedShape(node, end) || !isCompassSide(end.side)) return end
  const own = sideAnchor(nodeFootprint(node), end.side, end.offset ?? 0)
  const stood = rotateLocal(node, own.x, own.z)
  const outline = standingOutline(node)
  const side = facedOnStage(node, end.side)
  const off = (p: { x: number; z: number }): number => Math.hypot(p.x - stood.x, p.z - stood.z)
  if (end.offset === undefined && off(sideAnchor(outline, side, 0)) <= STOOD_WITHIN) return { ...end, side }
  const level = anchorOnSide(outline, side, stood)
  const place = level.distance <= STOOD_WITHIN ? level : nearestAnchor(outline, stood)
  return { ...end, side: place.side, offset: tidy(place.offset) }
}
