import { ringPoint } from '../../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../../geometry/homeLoopLayout'
import type { Vec3 } from '../../model/types'
import type { HeadPlacement } from '../edges/layout'
import { arrowSize, headThickness } from '../edges/look'

/** How a loop is drawn on its layer: a line round the whole ellipse and two arrowheads, in world units. */
export const HOME_LOOP_LOOK = {
  /** The line's width. */
  width: 2.5,
  /** How far over the plane of its home's layer it lies: over the sheet, the grid and a zone, under connectors and the tops of shapes. */
  lift: 4,
  /** The line is straight pieces: about one for this much of its length, and of each half no fewer and no more than these. */
  pieceLength: 8,
  leastPieces: 16,
  mostPieces: 48,
  /** An arrowhead's tip stands this far past the middle of its half, so that the head lies about the middle. */
  headAhead: 8,
  /** A loop shorter than this (half its length) has no arrowheads: they would cover it. */
  leastHeadRx: 32,
} as const

/** The straight pieces of one half of the loop: its length is near enough half the outline of its ellipse. */
function piecesOfHalf(laid: LaidHomeLoop): number {
  const half = Math.PI * Math.sqrt((laid.rx * laid.rx + laid.ry * laid.ry) / 2)
  return Math.max(HOME_LOOP_LOOK.leastPieces, Math.min(HOME_LOOP_LOOK.mostPieces, Math.round(half / HOME_LOOP_LOOK.pieceLength)))
}

const onPlane = (laid: LaidHomeLoop, a: number, y: number): Vec3 => {
  const point = ringPoint(laid, a)
  return { x: point.x, y, z: point.z }
}

/** The whole loop at height `y` as pairs of points, [from, to, from, to, …]: from the home's tip out and back to it. */
export function ringSegments(laid: LaidHomeLoop, y: number): Vec3[] {
  const pieces = 2 * piecesOfHalf(laid)
  const points = Array.from({ length: pieces + 1 }, (_, at) => onPlane(laid, Math.PI + (2 * Math.PI * at) / pieces, y))
  return points.slice(1).flatMap((point, at) => [points[at], point])
}

/**
 * The loop's two arrowheads at height `y`: one about half-way out, one about half-way back, each on the line and
 * pointing the way the loop runs there. None on a loop too short for them.
 */
export function ringHeads(laid: LaidHomeLoop, y: number): HeadPlacement[] {
  if (laid.rx < HOME_LOOP_LOOK.leastHeadRx) return []
  const size = arrowSize(HOME_LOOP_LOOK.width)
  return [1.5 * Math.PI, 2.5 * Math.PI].map((middle) => {
    const a = middle + HOME_LOOP_LOOK.headAhead / laid.rx
    // The way the loop runs at `a`: the direction its point moves in as the angle grows.
    const dx = -laid.along.x * laid.rx * Math.sin(a) + laid.across.x * laid.ry * Math.cos(a)
    const dz = -laid.along.z * laid.rx * Math.sin(a) + laid.across.z * laid.ry * Math.cos(a)
    const length = Math.hypot(dx, dz)
    return { kind: 'arrow', at: onPlane(laid, a, y), direction: { x: dx / length, y: 0, z: dz / length }, length: size.length, width: size.width, thickness: headThickness(size.width, 0) }
  })
}
