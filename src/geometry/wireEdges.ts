import { FREEHAND } from '../freehand/line'
import type { ShapeKind, Vec2 } from '../model/types'

/**
 * The wire of a body under its top line: its outlines again at its foot, an upright at every corner, and the
 * rings without corners, on which two side lines stand where the eye sees the edge of the body. Plain
 * numbers in the body's own frame, where the foot lies at a height of nought: who draws the wire makes the lines.
 */

/** The most rings of one shape that a wire reads. */
export const WIRE_RINGS = 4

/** What stands under the top line of a body. */
export interface WireEdges {
  /** The rings to draw again at the foot: the very rings that were handed in, in their order. */
  foot: readonly (readonly Vec2[])[]
  /** Where an upright stands, from the foot up to `height`: the corners of the rings that have corners. */
  uprights: readonly Vec2[]
  /** The rings of the foot that are round: a side line stands on each of their two sides, wherever the eye sees their edge. */
  round: readonly (readonly Vec2[])[]
  /** How high the uprights stand. */
  height: number
}

const NO_WIRE: WireEdges = { foot: [], uprights: [], round: [], height: 0 }

/** Whether a ring is drawn side by side, each corner a corner: a ring of more points is round, and is not read. */
function hasCorners(ring: readonly Vec2[]): boolean {
  return ring.length <= FREEHAND.sides
}

/** Whether a wire can stand on a ring. Of a ring with corners every point is read: one that is no place leaves the ring out. */
function stands(ring: readonly Vec2[]): boolean {
  if (ring.length < 3) return false
  return !hasCorners(ring) || ring.every((point) => Number.isFinite(point.x) && Number.isFinite(point.z))
}

/**
 * The foot rings and the uprights of a shape of a kind, from the outlines of its body as seen from above and
 * the height of its top line. A ring with corners gets an upright at each of them; a round ring gets none and
 * is named for its two side lines. A zone gets neither: its wall stands there already. A height that is not over nought is no wire: the foot
 * would lie in the top line.
 */
export function wireEdges(kind: ShapeKind, rings: readonly (readonly Vec2[])[], height: number): WireEdges {
  if (!(height > 0) || !Number.isFinite(height)) return NO_WIRE
  const foot = rings.slice(0, WIRE_RINGS).filter(stands)
  const upright = kind === 'zone' ? [] : foot
  return { foot, uprights: upright.filter(hasCorners).flat(), round: upright.filter((ring) => !hasCorners(ring)), height }
}
