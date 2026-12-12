import { ringPoint, shownSpans } from '../../geometry/homeLoopLayout'
import type { HomeLoopSpan, LaidHomeLoop } from '../../geometry/homeLoopLayout'
import type { Color, NodeItem, Vec3 } from '../../model/types'
import type { HeadPlacement } from '../edges/layout'
import { arrowSize, headThickness } from '../edges/look'
import { tintOn } from '../edges/tint'

/** How a loop is drawn on its layer: a line along what of its ellipse is shown and two arrowheads, in world units. */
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

/**
 * The stretches of a loop that are shown (`shownSpans`), at height `y`, as pairs of points, [from, to, from, to, …].
 * Each half of the loop is cut into its pieces at even steps of the angle from its tip; a stretch runs from its own
 * beginning over the cuts that lie in it to its own end.
 */
export function spanSegments(laid: LaidHomeLoop, spans: readonly HomeLoopSpan[], y: number): Vec3[] {
  const step = Math.PI / piecesOfHalf(laid)
  return spans.flatMap(({ from, to }) => {
    const points = [onPlane(laid, from, y)]
    for (let cut = Math.floor(from / step) + 1; cut * step < to; cut++) points.push(onPlane(laid, cut * step, y))
    points.push(onPlane(laid, to, y))
    return points.slice(1).flatMap((point, at) => [points[at], point])
  })
}

/**
 * The loop's arrowheads at height `y`: one about half-way out, one about half-way back, each on the line and
 * pointing the way the loop runs there. An arrowhead stands only where the line is drawn under the whole of it;
 * none stands on a loop too short for them.
 */
export function ringHeads(laid: LaidHomeLoop, spans: { wayOut: readonly HomeLoopSpan[]; wayBack: readonly HomeLoopSpan[] }, y: number): HeadPlacement[] {
  if (laid.rx < HOME_LOOP_LOOK.leastHeadRx) return []
  const size = arrowSize(HOME_LOOP_LOOK.width)
  return [
    { middle: 1.5 * Math.PI, shown: spans.wayOut },
    { middle: 2.5 * Math.PI, shown: spans.wayBack },
  ].flatMap(({ middle, shown }): HeadPlacement[] => {
    const a = middle + HOME_LOOP_LOOK.headAhead / laid.rx
    // About the middle of a half the line runs `rx` for each unit of the angle: the head's foot is its length back.
    const foot = a - size.length / laid.rx
    if (!shown.some((span) => span.from <= foot && a <= span.to)) return []
    // The way the loop runs at `a`: the direction its point moves in as the angle grows.
    const dx = -laid.along.x * laid.rx * Math.sin(a) + laid.across.x * laid.ry * Math.cos(a)
    const dz = -laid.along.z * laid.rx * Math.sin(a) + laid.across.z * laid.ry * Math.cos(a)
    const length = Math.hypot(dx, dz)
    return [{ kind: 'arrow', at: onPlane(laid, a, y), direction: { x: dx / length, y: 0, z: dz / length }, length: size.length, width: size.width, thickness: headThickness(size.width, 0) }]
  })
}

/** All that is drawn of one loop: the straight pieces of its line as pairs of points, its arrowheads, and the colour of both. */
export interface DrawnHomeLoop {
  segments: Vec3[]
  heads: HeadPlacement[]
  color: Color
}

/**
 * What is drawn of a laid loop between its two shapes: its line outside them, less the gaps at their names, and
 * its arrowheads, a little over the plane of its home's layer, which lies at `level`; in its own colour as a
 * diagram of this background shows it.
 */
export function drawnHomeLoop(laid: LaidHomeLoop, home: NodeItem, end: NodeItem, color: Color, background: Color, level: number): DrawnHomeLoop {
  const y = level + HOME_LOOP_LOOK.lift
  const spans = shownSpans(laid, home, end)
  return { segments: spanSegments(laid, [...spans.wayOut, ...spans.wayBack], y), heads: ringHeads(laid, spans, y), color: tintOn(color, background) }
}
