import type { TwoLines } from '../../model/lineAtRest'
import type { ArrowHead, DashStyle, EdgeStyle, NodeItem, Vec3 } from '../../model/types'
import { headFit } from '../../scene/edges/layout'
import { barSeat } from '../../ui/connectors/look/barFacing'
import { polygon, ellipse } from './path'
import type { PathCommand, Pt } from './path'

/** Polyline maths for connectors seen from above, plus the shapes of their arrowheads and dashes. */

const EPSILON = 0.01

export function distance(a: Pt, b: Pt): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

/**
 * A route seen from above: world (x, z) becomes plan (x, y). Vertical stretches (the risers of connectors
 * between layers) collapse to a point and are dropped.
 */
export function planPolyline(points: readonly Vec3[]): Pt[] {
  const out: Pt[] = []
  for (const p of points) {
    const q = { x: p.x, y: p.z }
    if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) continue
    if (out.length === 0 || distance(out[out.length - 1], q) > EPSILON) out.push(q)
  }
  return out
}

export function polylineLength(points: readonly Pt[]): number {
  let total = 0
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i])
  return total
}

/** The point `along` units from the start of the polyline, and the direction of travel there. */
export function pointAlong(points: readonly Pt[], along: number): { point: Pt; direction: Pt } {
  let remaining = Math.max(0, along)
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const len = distance(a, b)
    if (len < EPSILON) continue
    if (remaining <= len || i === points.length - 1) {
      const t = Math.min(1, remaining / len)
      return {
        point: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t },
        direction: { x: (b.x - a.x) / len, y: (b.y - a.y) / len },
      }
    }
    remaining -= len
  }
  const last = points[points.length - 1] ?? { x: 0, y: 0 }
  return { point: { ...last }, direction: { x: 1, y: 0 } }
}

function distanceToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t))
}

export function distanceToPolyline(p: Pt, points: readonly Pt[]): number {
  if (points.length === 0) return Infinity
  if (points.length === 1) return distance(p, points[0])
  let best = Infinity
  for (let i = 1; i < points.length; i++) best = Math.min(best, distanceToSegment(p, points[i - 1], points[i]))
  return best
}

/** Ramer–Douglas–Peucker: drops points that are within `tolerance` of the line through their neighbours. */
export function simplifyPolyline(points: readonly Pt[], tolerance: number): Pt[] {
  if (points.length <= 2) return points.map((p) => ({ ...p }))
  const keep = new Array<boolean>(points.length).fill(false)
  keep[0] = true
  keep[points.length - 1] = true
  const stack: Array<[number, number]> = [[0, points.length - 1]]
  while (stack.length) {
    const [from, to] = stack.pop() as [number, number]
    let worst = -1
    let worstDistance = tolerance
    for (let i = from + 1; i < to; i++) {
      const d = distanceToSegment(points[i], points[from], points[to])
      if (d > worstDistance) {
        worstDistance = d
        worst = i
      }
    }
    if (worst >= 0) {
      keep[worst] = true
      stack.push([from, worst], [worst, to])
    }
  }
  return points.filter((_, i) => keep[i]).map((p) => ({ ...p }))
}

/**
 * Drops the start of the path for as long as it runs inside a shape and makes it begin where it leaves the
 * shape's outline. Returns the path unchanged when it starts outside, and null when it never comes out.
 */
export function leaveShape(points: readonly Pt[], inside: (p: Pt) => boolean): Pt[] | null {
  if (points.length < 2 || !inside(points[0])) return points.map((p) => ({ ...p }))
  let i = 0
  while (i + 1 < points.length && inside(points[i + 1])) i++
  if (i + 1 >= points.length) return null
  let a = points[i]
  let b = points[i + 1]
  // a is inside and b outside: close in on the crossing.
  for (let k = 0; k < 24; k++) {
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    if (inside(mid)) a = mid
    else b = mid
  }
  return [{ ...b }, ...points.slice(i + 1).map((p) => ({ ...p }))]
}

/** Shortens the polyline by `atStart` / `atEnd` units, measured along it. Null when nothing would be left. */
export function shortenPolyline(points: readonly Pt[], atStart: number, atEnd: number): Pt[] | null {
  const total = polylineLength(points)
  if (total - atStart - atEnd < EPSILON) return null
  const cut = (pts: readonly Pt[], by: number): Pt[] => {
    if (by <= 0) return pts.map((p) => ({ ...p }))
    let remaining = by
    for (let i = 1; i < pts.length; i++) {
      const len = distance(pts[i - 1], pts[i])
      if (remaining < len) {
        const t = remaining / len
        const start = { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t }
        return [start, ...pts.slice(i).map((p) => ({ ...p }))]
      }
      remaining -= len
    }
    return pts.slice(-1).map((p) => ({ ...p }))
  }
  const fromStart = cut(points, atStart)
  return cut(fromStart.slice().reverse(), atEnd).reverse()
}

/* -------------------------------------------------------------- arrowheads */

export interface HeadSize {
  /** Arrow: tip to base. Dot: the diameter. Bar: how thick it is along the line, which is the line's own width. */
  length: number
  /** Arrow: half the width of its base. Dot: the radius. Bar: half its width across the line (`barWidth`). */
  halfWidth: number
  /** How far the stroke is pulled back from the tip so that its blunt end hides inside the head. */
  inset: number
}

/**
 * How wide a bar is across its line: what the stage draws, the width of the stage's arrowhead for that line
 * (`arrowSize(width).width`, src/scene/edges/look.ts). So a picture shows the bar a person saw on the stage, and
 * a bar is wider than its line at every width a line can have: the flat picture's own arrowhead stops growing at
 * 32 units across, which a line of 32 already fills. The figures are said again here, and held to the stage's by
 * a test, because the flat exporters also run where the stage's modules are not loaded (the server's renderer).
 */
export function barWidth(width: number): number {
  return 0.88 * Math.max(11, 7 + 3.2 * Math.max(0.1, width))
}

/**
 * The way a bar faces on the plan: the unit vector into the shape it lies against. With it, where the bar stands
 * when that is not the very end of its line.
 */
export interface BarWay extends Pt {
  /**
   * The middle of the bar's face, for an end that stands in a dent of its shape: the bar lies across the dent,
   * resting on the shape either side of it, and the line runs on through it. Absent: the end of the line.
   */
  at?: Pt
}

/**
 * How each bar of a connector lies on the plan, as on the stage (`barSeat`): square to its line wherever nearly
 * all of it then shows, else along the outline of the shape it lies against, and across a dent the end stands
 * in; so all of a bar shows where the shape would be painted over a part of it. A field is there only for an end
 * that wears a bar and whose shape's outline has a say; every other end faces the way its line arrives.
 */
export function barFacings(
  style: Pick<EdgeStyle, 'width' | 'arrowStart' | 'arrowEnd'>,
  source: NodeItem,
  target: NodeItem,
  points: readonly Pt[],
): { startFacing?: BarWay; endFacing?: BarWay } {
  if ((style.arrowStart !== 'bar' && style.arrowEnd !== 'bar') || points.length < 2) return {}
  const directions = endDirections(points)
  const size = headSize('bar', style.width)
  const way = (node: NodeItem, at: Pt, toward: Pt): BarWay | null => {
    const seat = barSeat(node, { x: at.x, y: 0, z: at.y }, { x: toward.x, y: 0, z: toward.y }, size.halfWidth, size.length)
    if (!seat) return null
    const moved = Math.abs(seat.at.x - at.x) + Math.abs(seat.at.z - at.y) > 1e-9
    return { x: seat.facing.x, y: seat.facing.z, ...(moved ? { at: { x: seat.at.x, y: seat.at.z } } : {}) }
  }
  const out: { startFacing?: BarWay; endFacing?: BarWay } = {}
  const start = style.arrowStart === 'bar' ? way(source, points[0], directions.start) : null
  const end = style.arrowEnd === 'bar' ? way(target, points[points.length - 1], directions.end) : null
  if (start) out.startFacing = start
  if (end) out.endFacing = end
  return out
}

/** Size of a line end for a connector of the given width (they grow with the line, within sensible limits). */
export function headSize(kind: ArrowHead, width: number): HeadSize {
  if (kind === 'arrow') {
    const length = Math.max(8, Math.min(40, 3 + width * 4))
    return { length, halfWidth: length * 0.4, inset: length * 0.6 }
  }
  if (kind === 'dot') {
    const radius = Math.max(3.2, Math.min(16, width * 1.6))
    return { length: radius * 2, halfWidth: radius, inset: radius }
  }
  if (kind === 'bar') {
    // A short line across the end: as thick as the connector's line, as wide across as the stage draws it.
    const thick = Math.max(0, width)
    return { length: thick, halfWidth: barWidth(width) / 2, inset: thick / 2 }
  }
  return { length: 0, halfWidth: 0, inset: 0 }
}

/**
 * The size of a line end on a line of `lineLength`: `headSize` where the line has room for it, and on a short
 * connector what the stage's rule makes of it (`headFit`): smaller, never too narrow to read on its line, never
 * longer than the line, or than half of it where the other end wears a line end too (`paired`). The line runs
 * as far into it as into a whole one, by its length.
 */
export function headSizeOn(kind: ArrowHead, width: number, lineLength: number, paired: boolean): HeadSize {
  const size = headSize(kind, width)
  // An end without a head and a bar of no thickness: a length of nought has no share of the line.
  if (kind === 'none' || !(size.length > 0)) return size
  const fitted = headFit(kind, { length: size.length, width: size.halfWidth * 2 }, width, lineLength, paired)
  return { length: fitted.length, halfWidth: fitted.width / 2, inset: size.inset * (fitted.length / size.length) }
}

/** Where the middle of a bar's face stands: where its way says (`BarWay.at`), else at the end of its line. */
export function barFace(tip: Pt, way: BarWay | undefined): Pt {
  return way?.at ?? tip
}

/**
 * The filled outline of a line end whose tip is at `tip`, pointing along the unit vector `direction`, as large
 * as `size` says: the whole size for its line's width unless the caller has fitted it to a short line.
 * A bar whose way says where it stands (`BarWay.at`: across a dent of its shape) is drawn there.
 * Null for `'none'`.
 */
export function headPath(kind: ArrowHead, tip: Pt, direction: BarWay, width: number, size: HeadSize = headSize(kind, width)): PathCommand[] | null {
  if (kind === 'none') return null
  if (kind === 'dot') {
    return ellipse(tip.x - direction.x * size.halfWidth, tip.y - direction.y * size.halfWidth, size.halfWidth, size.halfWidth)
  }
  const nx = -direction.y * size.halfWidth
  const ny = direction.x * size.halfWidth
  // A bar is the rectangle between the line across its face and the line across its base; an arrowhead is the
  // triangle from the tip to its base.
  if (kind === 'bar') {
    const face = barFace(tip, direction)
    const bx = face.x - direction.x * size.length
    const by = face.y - direction.y * size.length
    return polygon([{ x: face.x + nx, y: face.y + ny }, { x: bx + nx, y: by + ny }, { x: bx - nx, y: by - ny }, { x: face.x - nx, y: face.y - ny }])
  }
  const bx = tip.x - direction.x * size.length
  const by = tip.y - direction.y * size.length
  return polygon([tip, { x: bx + nx, y: by + ny }, { x: bx - nx, y: by - ny }])
}

/** Unit direction of travel at the start (pointing back out of the path) and at the end of a polyline. */
export function endDirections(points: readonly Pt[]): { start: Pt; end: Pt } {
  const unit = (from: Pt, to: Pt): Pt => {
    const len = distance(from, to)
    return len < 1e-9 ? { x: 1, y: 0 } : { x: (to.x - from.x) / len, y: (to.y - from.y) / len }
  }
  const n = points.length
  // Skip coincident neighbours so a doubled end point cannot produce a zero direction.
  let i = 1
  while (i < n - 1 && distance(points[0], points[i]) < EPSILON) i++
  let j = n - 2
  while (j > 0 && distance(points[n - 1], points[j]) < EPSILON) j--
  return { start: unit(points[Math.min(i, n - 1)], points[0]), end: unit(points[Math.max(j, 0)], points[n - 1]) }
}

/* ------------------------------------------------------------------ dashes */

/** SVG dash pattern for a connector, scaled with its width; null for a solid line. */
export function dashPattern(dash: DashStyle, width: number): number[] | null {
  const w = Math.max(0.5, width)
  if (dash === 'dashed') return [w * 3.2, w * 2.4]
  // Near-zero dashes with round caps draw as round dots.
  if (dash === 'dotted') return [0.01, w * 2.2]
  return null
}

/* ------------------------------------------------------- a pair of lines */

/** A pair as a writer lays it: how wide each of its two lines is, and how far apart their middles lie. */
export function pairMeasure(pair: TwoLines): { line: number; apart: number } {
  const line = (pair.whole - pair.gap) / 2
  return { line, apart: pair.gap + line }
}

/**
 * How far the two lines of a pair are pulled back from the tip of a line end, so that both end inside it: at
 * an arrowhead where the head is as wide as the pair, and where their ends are round (`roundEnds`) as wide as
 * the rounds reach; never less than a single line is pulled back, never past the base of the head. A dot and a
 * bar are wider than the pair where a single line ends in them.
 */
export function pairInset(kind: ArrowHead, width: number, pair: TwoLines, roundEnds: boolean): number {
  const size = headSize(kind, width)
  if (kind !== 'arrow') return size.inset
  const round = roundEnds ? (pairMeasure(pair).line / 2) * (Math.hypot(size.length, size.halfWidth) / size.length - 1) : 0
  return Math.max(size.inset, Math.min(size.length, ((pair.whole / 2 + round) * size.length) / size.halfWidth))
}

/**
 * The middle line of a pair along `points`: the line pulled back at both line ends as far as its two lines end
 * inside them (`pairInset`). Null where no length is left of it: such a connector has no room for a pair.
 */
export function pairLine(points: readonly Pt[], ends: { startHead: ArrowHead; endHead: ArrowHead; width: number }, pair: TwoLines, roundEnds: boolean): Pt[] | null {
  return shortenPolyline(points, pairInset(ends.startHead, ends.width, pair, roundEnds), pairInset(ends.endHead, ends.width, pair, roundEnds))
}

/**
 * How far past the end of its stretch the outer line of a pair runs on to meet the next at a point, in half
 * distances of the two lines: a turn of up to 120 degrees keeps its point, which then lies two half distances
 * from the corner at the most. A sharper corner is cut off straight.
 */
const MOST_JOIN = Math.sqrt(3)

/** A stretch of a line moved to one side: where it begins, the unit way it runs and how far. */
interface MovedStretch {
  at: Pt
  way: Pt
  length: number
}

/** A stretch that has a part in the moved line: from where along it, and how many points stood before it began. */
interface KeptStretch {
  stretch: MovedStretch
  from: number
  before: number
}

/** How a stretch joins the one before it: the points of the join and from where along it the stretch goes on; or which of the two the cut leaves nothing of. */
type Meeting = { points: Pt[]; from: number } | 'last' | 'next'

const endOf = ({ at, way, length }: MovedStretch): Pt => ({ x: at.x + way.x * length, y: at.y + way.y * length })

/** The stretches of a line that have a length, each moved `by` to its left (to its right below nought). */
function movedStretches(points: readonly Pt[], by: number): MovedStretch[] {
  const stretches: MovedStretch[] = []
  let from: Pt | null = null
  for (const to of points) {
    if (!Number.isFinite(to.x + to.y)) continue
    const length = from ? distance(from, to) : Infinity
    if (from && length >= EPSILON && Number.isFinite(length)) {
      const way = { x: (to.x - from.x) / length, y: (to.y - from.y) / length }
      stretches.push({ at: { x: from.x - way.y * by, y: from.y + way.x * by }, way, length })
    }
    if (length >= EPSILON) from = to
  }
  return stretches
}

/**
 * Where a moved stretch meets the one before it. On the inside of a corner the two cross and each is cut
 * there; on the outside they run on until they meet, as far as `most`; two that run side by side, or that
 * would meet farther out, are joined straight from the end of the one to the beginning of the other.
 */
function meeting({ stretch: last, from }: KeptStretch, next: MovedStretch, most: number): Meeting {
  const end = endOf(last)
  const straight: Meeting = { points: distance(end, next.at) < EPSILON ? [next.at] : [end, next.at], from: 0 }
  const cross = last.way.x * next.way.y - last.way.y * next.way.x
  if (Math.abs(cross) < 1e-9) return straight
  const apart = { x: next.at.x - last.at.x, y: next.at.y - last.at.y }
  // Where the two lines cross: `t` along the last stretch, `u` along the next one.
  const t = (apart.x * next.way.y - apart.y * next.way.x) / cross
  const u = (apart.x * last.way.y - apart.y * last.way.x) / cross
  const crossing = { x: last.at.x + last.way.x * t, y: last.at.y + last.way.y * t }
  if (t < last.length) {
    if (t < from) return 'last'
    if (u > next.length) return 'next'
    return u >= 0 ? { points: [crossing], from: u } : straight
  }
  return u <= 0 && Math.max(t - last.length, -u) <= most ? { points: [crossing], from: 0 } : straight
}

/**
 * A line moved `by` to one side, with a join at every corner (`meeting`). A stretch that the cut on the inside
 * of a corner leaves nothing of is left out, so the moved line does not turn back on itself round a corner
 * that is tighter than `by`. The line begins and ends square to `points`, beside their first and last point.
 */
function lineBeside(points: readonly Pt[], by: number): Pt[] {
  const stretches = Number.isFinite(by) ? movedStretches(points, by) : []
  if (stretches.length === 0) return []
  const out: Pt[] = [stretches[0].at]
  const kept: KeptStretch[] = [{ stretch: stretches[0], from: 0, before: 1 }]
  const most = MOST_JOIN * Math.abs(by)
  for (const next of stretches.slice(1)) {
    let join = meeting(kept[kept.length - 1], next, most)
    // Nothing is left of the stretch before: the next one meets the one before that. The first stays, as the beginning.
    while (join === 'last' && kept.length > 1) {
      out.length = kept[kept.length - 1].before
      kept.pop()
      join = meeting(kept[kept.length - 1], next, most)
    }
    if (join === 'last' || join === 'next') continue
    kept.push({ stretch: next, from: join.from, before: out.length })
    for (const point of join.points) out.push(point)
  }
  out.push(endOf(stretches[stretches.length - 1]))
  return out
}

/**
 * The two lines of a pair along `points`, their middles `apart`: the line moved to either side by half of
 * that. Each has at most two points for a point of `points`, and none where `points` has no length.
 */
export function pairOfLines(points: readonly Pt[], apart: number): [Pt[], Pt[]] {
  return [lineBeside(points, apart / 2), lineBeside(points, -apart / 2)]
}
