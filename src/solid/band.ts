/**
 * A LINE WITH A WIDTH AS A FILLED OUTLINE: the band that a stroke paints, as closed rings that never cross.
 *
 * Every ring here runs so that what is painted lies on its left where x goes right and y goes up (`ringArea` is then
 * positive for an outer ring and negative for a hole). A band is the sum of one rectangle for each stretch of the
 * line, one piece for each corner and one for each end. One ring walks round all of them: along the right side to
 * the end and back along the other. However often it crosses itself, a point is painted exactly where the ring goes
 * round it at least once, so the rings of the band are the edges between once and never
 * (../art/unite.ts).
 *
 * SAFETY. The line may be hostile: what it can multiply is counted where its rings are united, and a line that
 * crosses itself too often has no band.
 */
import type { Point, Ring } from '../art/flatten'
import { ringArea } from '../art/flatten'
import type { ArtElement } from '../art/parse'
import { united } from '../art/unite'

/** How a line is drawn: its width and what its corners and its ends look like. */
export interface Pen {
  width: number
  cap: ArtElement['lineCap']
  join: ArtElement['lineJoin']
  /** How far a round corner may be drawn from the true circle. */
  tolerance: number
}

/** A ring of the band is kept where its area is that of a square of this share of the width, or more. */
const SEEN = 1 / 200
/** A corner is pointed up to this many half widths, and cut off beyond: what SVG does where a picture says nothing else. */
const MITER_LIMIT = 4
/** A turn smaller than this is a curve that was drawn in stretches, and no corner (radians). */
const SMOOTH = 0.35
/** How fine the places are that a corner of a band may have, as shares of the width: another is tried where the edges do not close on the one before. */
const GRIDS = [1 / 2048, 1 / 1500, 1 / 700, 1 / 3100]

/** The rings that the lines paint together, outer ones and holes; null where they cross too often to be taken apart. */
export function bandOf(lines: readonly Ring[], pen: Pen, work: { left: number }): Point[][] | null {
  const rings = lines.flatMap((line) => around(line, pen))
  // What is left between two stretches by the rounding of their corners is no ring that anybody sees.
  return united(rings, { rule: 'positive', grids: GRIDS.map((share) => pen.width * share), least: (pen.width * SEEN) ** 2 }, work)
}

/* ------------------------------------------------------------------ round the line */

const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y })
const moved = (p: Point, by: Point, times = 1): Point => ({ x: p.x + by.x * times, y: p.y + by.y * times })
const cross = (a: Point, b: Point): number => a.x * b.y - a.y * b.x
const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y

/** The rings round one line: one round an open line, and one along each side of a closed one. */
function around({ points, closed }: Ring, pen: Pen): Point[][] {
  const apart = points.filter((p, i) => i === 0 || p.x !== points[i - 1].x || p.y !== points[i - 1].y)
  const [first, last] = [apart[0], apart[apart.length - 1]]
  // A line that ends where it begins, round there as it is at its corners, looks as if it were closed.
  const meets = apart.length > 2 && Math.hypot(first.x - last.x, first.y - last.y) <= pen.tolerance
  const isClosed = closed || (meets && pen.cap === 'round' && pen.join === 'round')
  if (isClosed && meets) apart.pop()
  if (apart.length === 1) return spot(first, pen)
  const back = [...apart].reverse()
  if (isClosed && apart.length > 2) {
    const outside = ringArea(apart) > 0 ? apart : back
    // No place in a dot is further from its line than half the width: the line fills it, and only its outside is walked.
    return isDot(outside, pen.width) ? [side(outside, true, pen)] : [side(apart, true, pen), side(back, true, pen)]
  }
  return [[...side(apart, false, pen), ...end(apart, pen), ...side(back, false, pen), ...end(back, pen)]]
}

/** Whether a closed line runs round once without a dent and is no wider, or no taller, than its own width: a small circle under a thick pen. */
function isDot(ring: readonly Point[], width: number): boolean {
  const spread = (of: (p: Point) => number): number => ring.reduce((most, p) => Math.max(most, of(p)), -Infinity) + ring.reduce((most, p) => Math.max(most, -of(p)), -Infinity)
  if (Math.min(spread((p) => p.x), spread((p) => p.y)) > width) return false
  let turned = 0
  for (let i = 0; i < ring.length; i++) {
    const [one, other] = [minus(ring[(i + 1) % ring.length], ring[i]), minus(ring[(i + 2) % ring.length], ring[(i + 1) % ring.length])]
    const turn = Math.atan2(cross(one, other), dot(one, other))
    if (turn < 0) return false
    turned += turn
  }
  return turned < Math.PI * 3
}

/** A line of no length: a disc or a square under an end that reaches out, and nothing under one that is cut off. */
function spot(at: Point, pen: Pen): Point[][] {
  const half = pen.width / 2
  if (pen.cap === 'butt') return []
  if (pen.cap === 'round') return [arc(at, { x: half, y: 0 }, Math.PI * 2, pen).slice(1)]
  return [[[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => ({ x: at.x + x * half, y: at.y + y * half }))]
}

/** Half the width to the right of the way from one point to the next. */
function rightOf(a: Point, b: Point, pen: Pen): Point {
  const way = minus(b, a)
  const times = pen.width / 2 / Math.hypot(way.x, way.y)
  return { x: way.y * times, y: -way.x * times }
}

/** Points on a circle about `at`, from `out` on to the left by an angle, the first and the last among them. */
function arc(at: Point, out: Point, angle: number, { width, tolerance }: Pen): Point[] {
  const step = 2 * Math.acos(Math.max(0.5, 1 - tolerance / (width / 2)))
  const count = Math.max(1, Math.ceil(angle / step - 1e-9))
  return Array.from({ length: count + 1 }, (_, i) => {
    const [c, s] = [Math.cos((angle * i) / count), Math.sin((angle * i) / count)]
    return { x: at.x + out.x * c - out.y * s, y: at.y + out.x * s + out.y * c }
  })
}

/** The right side of a line, from its first point to its last, or all the way round where it is closed. */
function side(points: readonly Point[], closed: boolean, pen: Pen): Point[] {
  const n = points.length
  const ring: Point[] = []
  const right = (i: number): Point => rightOf(points[i % n], points[(i + 1) % n], pen)
  if (!closed) ring.push(moved(points[0], right(0)))
  for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
    ring.push(...corner(points[(i + n - 1) % n], points[i], points[(i + 1) % n], right(i + n - 1), right(i), pen))
  }
  if (!closed) ring.push(moved(points[n - 1], right(n - 2)))
  return ring
}

/** The right side round a corner of the line, from `before` to `after` of the corner itself. */
function corner(from: Point, at: Point, to: Point, before: Point, after: Point, pen: Pen): Point[] {
  const angle = Math.atan2(cross(before, after), dot(before, after))
  // A line that turns right back turns round its end, whichever way the rounding leans.
  const turn = angle < 1e-9 - Math.PI ? Math.PI : angle
  const [a, b] = [moved(at, before), moved(at, after)]
  const half = pen.width / 2
  // Where the two sides meet, as seen from the corner.
  const reach = 1 / (half * half + dot(before, after))
  const meeting = moved(at, { x: before.x + after.x, y: before.y + after.y }, half * half * reach)
  if (turn < 0) {
    // On the inside of the turn the two stretches lie over one another: by the corner itself, which is always right, or cut short where both are long enough for it.
    const taken = half * Math.tan(-turn / 2) * 2
    const room = Math.min(Math.hypot(at.x - from.x, at.y - from.y), Math.hypot(at.x - to.x, at.y - to.y))
    return taken < room ? [meeting] : [a, at, b]
  }
  const pointed = Math.cos(turn / 2) * MITER_LIMIT >= 1
  if (turn < SMOOTH || (pen.join === 'miter' && pointed)) return [meeting]
  return pen.join === 'round' ? arc(at, before, turn, pen) : [a, b]
}

/** Round the last end of a line, between its right side and its left. */
function end(points: readonly Point[], pen: Pen): Point[] {
  const at = points[points.length - 1]
  const right = rightOf(points[points.length - 2], at, pen)
  const on = { x: -right.y, y: right.x }
  if (pen.cap === 'round') return arc(at, right, Math.PI, pen).slice(1, -1)
  if (pen.cap === 'square') return [moved(moved(at, right), on), moved(moved(at, right, -1), on)]
  return []
}

