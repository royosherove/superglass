import type { Rect2 } from '../model/geometry'
import type { Vec2, Vec3 } from '../model/types'

/**
 * Path maths for connector routes: polylines in world space, rounded corners, curve sampling and lookup by
 * distance along the path. Pure: no three.js and no document.
 *
 * `routing.ts` assembles routes from these pieces; the scene uses the same functions to trim the drawn line
 * where an arrowhead or a label sits, so the picture and the route can never disagree.
 */

const X_AXIS: Vec3 = { x: 1, y: 0, z: 0 }

/** Two points closer than this are the same point. */
const SAME_POINT = 1e-7

export function vec(x: number, y: number, z: number): Vec3 {
  return { x, y, z }
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }
}

export function scale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s }
}

export function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }
}

export function magnitude(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z)
}

export function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

export function lerp(a: Vec3, b: Vec3, t: number): Vec3 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t }
}

/** Unit vector along `a`, or `fallback` when `a` has no direction (so callers never see NaN). */
export function normalize(a: Vec3, fallback: Vec3 = X_AXIS): Vec3 {
  const len = magnitude(a)
  if (!(len > 1e-12) || !Number.isFinite(len)) return { ...fallback }
  return { x: a.x / len, y: a.y / len, z: a.z / len }
}

/** `value` when it is a finite number, otherwise `fallback`. */
export function finite(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback
}

/** The points with consecutive repeats removed. Always keeps the first and, when it differs, the last. */
export function dedupe(points: readonly Vec3[], tolerance = SAME_POINT): Vec3[] {
  const out: Vec3[] = []
  for (const p of points) {
    const last = out[out.length - 1]
    if (!last || distance(last, p) > tolerance) out.push(p)
  }
  return out
}

/**
 * The polyline without repeated points and without points that lie on the straight line between their
 * neighbours. Points where the path doubles back on itself are kept: they are real corners.
 */
export function simplify(points: readonly Vec3[], tolerance = 1e-6): Vec3[] {
  const pts = dedupe(points)
  if (pts.length < 3) return pts
  const out: Vec3[] = [pts[0]]
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = out[out.length - 1]
    const p = pts[i]
    const next = pts[i + 1]
    const u = sub(p, prev)
    const v = sub(next, p)
    const offLine = magnitude(cross(u, v)) / Math.max(magnitude(sub(next, prev)), SAME_POINT)
    if (offLine > tolerance || dot(u, v) < 0) out.push(p)
  }
  out.push(pts[pts.length - 1])
  return out
}

export interface RoundOptions {
  /**
   * Length left straight at the very start and end of the path, so an arrowhead sits on a straight run
   * rather than on a bend. Given up gradually when the first / last leg is too short to afford it.
   */
  endReserve?: number
  /** Largest gap allowed between an arc and the chords that stand in for it, in world units. */
  tolerance?: number
}

function arcSteps(radius: number, angle: number, tolerance: number): number {
  const perStep = tolerance >= radius ? Math.PI : 2 * Math.acos(1 - tolerance / radius)
  return Math.max(2, Math.min(24, Math.ceil(angle / perStep)))
}

/**
 * Replaces every corner of a polyline with a circular arc of (at most) `radius`, sampled densely enough to
 * look smooth. Works for corners in any plane, so plan corners and the bends of a vertical riser are
 * rounded alike. The radius shrinks where a leg is too short: two corners share a leg half each.
 */
export function roundCorners(points: readonly Vec3[], radius: number, options: RoundOptions = {}): Vec3[] {
  const pts = dedupe(points)
  if (pts.length < 3 || !(radius > 0)) return pts
  const reserve = Math.max(0, options.endReserve ?? 0)
  const tolerance = Math.max(1e-3, options.tolerance ?? 0.04)
  const last = pts.length - 1
  const leg = (i: number) => distance(pts[i], pts[i + 1])
  /**
   * How much of leg `i` a corner at one of its ends may use. A leg between two corners is shared half each;
   * the first and last legs have one corner only, and keep `reserve` straight when they can afford it.
   */
  const share = (i: number) => {
    const len = leg(i)
    const atEnd = i === 0 || i === last - 1
    return atEnd ? Math.max(len - reserve, len / 3) : len / 2
  }

  const out: Vec3[] = [pts[0]]
  for (let i = 1; i < last; i++) {
    const p = pts[i]
    const u = normalize(sub(p, pts[i - 1]))
    const v = normalize(sub(pts[i + 1], p))
    const cosTurn = Math.max(-1, Math.min(1, dot(u, v)))
    const turn = Math.acos(cosTurn)
    // Nothing to round on a straight run, and no arc fits a path that doubles straight back.
    if (turn < 1e-3 || Math.PI - turn < 1e-3) {
      out.push(p)
      continue
    }
    const tan = Math.tan(turn / 2)
    const cut = Math.min(radius * tan, share(i - 1), share(i))
    const r = cut / tan
    if (!(r > 0.2)) {
      out.push(p)
      continue
    }
    const start = sub(p, scale(u, cut))
    // Unit vector across the incoming leg, pointing to the inside of the bend.
    const inward = normalize(sub(v, scale(u, cosTurn)))
    const centre = add(start, scale(inward, r))
    const steps = arcSteps(r, turn, tolerance)
    for (let k = 0; k <= steps; k++) {
      const a = (turn * k) / steps
      out.push(add(centre, add(scale(inward, -r * Math.cos(a)), scale(u, r * Math.sin(a)))))
    }
  }
  out.push(pts[last])
  return dedupe(out)
}

export interface SweepOptions {
  /** Largest radius of a bend: one figure for every corner, or one per corner (the second point is corner 0). */
  radius: number | readonly number[]
  /** Length left straight at the start and at the end of the path, when the first / last leg can afford it. */
  startReserve?: number
  endReserve?: number
  /** Largest gap allowed between an arc and the chords that stand in for it, in world units. */
  tolerance?: number
}

/**
 * Replaces every corner of a polyline with the widest circular arc that fits, up to `radius`: a path that
 * sweeps round its corners rather than having them rounded off. Every piece meets the next without a kink.
 *
 * Unlike `roundCorners`, a leg between two corners is not simply halved: both corners grow together until
 * the leg is used up or one of them has all it wants, and the other takes what is left. Two corners close
 * together (a U-turn) therefore become one even half circle, not a tight bend next to a wide one.
 */
export function sweepCorners(points: readonly Vec3[], options: SweepOptions): Vec3[] {
  const pts = dedupe(points)
  if (pts.length < 3) return pts
  const last = pts.length - 1
  const tolerance = Math.max(1e-3, options.tolerance ?? 0.04)
  const radiusAt = (corner: number): number => {
    const radius = typeof options.radius === 'number' ? options.radius : options.radius[corner]
    return radius > 0 && Number.isFinite(radius) ? radius : 0
  }

  // Corner k sits at point k + 1, between leg k (into it) and leg k + 1 (out of it).
  const corners = pts.slice(1, last).map((p, k) => {
    const u = normalize(sub(p, pts[k]))
    const v = normalize(sub(pts[k + 2], p))
    const cosTurn = Math.max(-1, Math.min(1, dot(u, v)))
    const turn = Math.acos(cosTurn)
    // Nothing to sweep on a straight run, and no arc fits a path that doubles straight back.
    const bends = turn >= 1e-3 && Math.PI - turn >= 1e-3
    const tan = bends ? Math.tan(turn / 2) : 0
    return { p, u, v, cosTurn, turn, tan, want: radiusAt(k) * tan }
  })

  // How much of each leg the corners at its two ends may use between them.
  const room = pts.slice(0, last).map((p, i) => distance(p, pts[i + 1]))
  const keep = (leg: number, reserve: number | undefined) => {
    room[leg] = Math.max(room[leg] - Math.max(0, reserve ?? 0), room[leg] / 3)
  }
  keep(0, options.startReserve)
  keep(last - 1, options.endReserve)

  // Every corner that still can grows by the same amount, until its legs or its own radius stop it.
  const cut = corners.map(() => 0)
  const growing = corners.map((corner) => corner.want > 0)
  const users = (leg: number): number[] => [leg - 1, leg].filter((k) => k >= 0 && k < corners.length)
  const left = (leg: number): number => users(leg).reduce((free, k) => free - cut[k], room[leg])
  for (let pass = 0; pass < corners.length && growing.some(Boolean); pass++) {
    let step = Infinity
    corners.forEach((corner, k) => {
      if (growing[k]) step = Math.min(step, corner.want - cut[k])
    })
    for (let leg = 0; leg < room.length; leg++) {
      const sharing = users(leg).filter((k) => growing[k]).length
      if (sharing > 0) step = Math.min(step, left(leg) / sharing)
    }
    step = Math.max(0, step)
    corners.forEach((corner, k) => {
      if (!growing[k]) return
      cut[k] += step
      if (cut[k] >= corner.want - 1e-9) growing[k] = false
    })
    for (let leg = 0; leg < room.length; leg++) {
      if (left(leg) <= 1e-9) for (const k of users(leg)) growing[k] = false
    }
  }

  const out: Vec3[] = [pts[0]]
  corners.forEach(({ p, u, v, cosTurn, turn, tan }, k) => {
    const r = tan > 0 ? cut[k] / tan : 0
    if (!(r > 0.2)) {
      out.push(p)
      return
    }
    const start = sub(p, scale(u, cut[k]))
    // Unit vector across the incoming leg, pointing to the inside of the bend.
    const inward = normalize(sub(v, scale(u, cosTurn)))
    const centre = add(start, scale(inward, r))
    const steps = arcSteps(r, turn, tolerance)
    for (let s = 0; s <= steps; s++) {
      const a = (turn * s) / steps
      out.push(add(centre, add(scale(inward, -r * Math.cos(a)), scale(u, r * Math.sin(a)))))
    }
  })
  out.push(pts[last])
  return dedupe(out)
}

/**
 * The polyline with every piece longer than `spacing` cut into equal parts. The path itself is unchanged;
 * something that varies along it (a height eased from one end to the other) then has points to follow.
 */
export function densify(points: readonly Vec3[], spacing: number): Vec3[] {
  if (points.length < 2 || !(spacing > 0)) return [...points]
  const out: Vec3[] = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1]
    const to = points[i]
    const parts = Math.min(512, Math.ceil(finite(distance(from, to)) / spacing))
    for (let k = 1; k < parts; k++) out.push(lerp(from, to, k / parts))
    out.push(to)
  }
  return out
}

/** A point of the cubic Bézier curve p0, c0, c1, p1. */
export function cubicPoint(p0: Vec3, c0: Vec3, c1: Vec3, p1: Vec3, t: number): Vec3 {
  const u = 1 - t
  const a = u * u * u
  const b = 3 * u * u * t
  const c = 3 * u * t * t
  const d = t * t * t
  return {
    x: a * p0.x + b * c0.x + c * c1.x + d * p1.x,
    y: a * p0.y + b * c0.y + c * c1.y + d * p1.y,
    z: a * p0.z + b * c0.z + c * c1.z + d * p1.z,
  }
}

/**
 * A cubic Bézier curve as a polyline from p0 to p1 (both included exactly). The number of pieces follows
 * the size of the curve, so short curves stay cheap and long ones stay smooth.
 */
export function sampleCubic(p0: Vec3, c0: Vec3, c1: Vec3, p1: Vec3, spacing = 5): Vec3[] {
  const reach = distance(p0, c0) + distance(c0, c1) + distance(c1, p1)
  const steps = Math.max(12, Math.min(96, Math.ceil(reach / Math.max(spacing, 0.5))))
  const out: Vec3[] = [p0]
  for (let i = 1; i < steps; i++) out.push(cubicPoint(p0, c0, c1, p1, i / steps))
  out.push(p1)
  return out
}

/**
 * A smooth curve through `points` in order, as a polyline. It leaves the first point along `startDir` and
 * arrives at the last one travelling along `endDir` (both unit vectors); in between it turns the way the
 * neighbouring points suggest. Handles are a third of each span, so the curve never loops between points.
 */
export function sampleSpline(points: readonly Vec3[], startDir: Vec3, endDir: Vec3, spacing = 5): Vec3[] {
  const pts = dedupe(points)
  if (pts.length < 2) return pts
  const last = pts.length - 1
  const tangent = (i: number): Vec3 => {
    if (i === 0) return startDir
    if (i === last) return endDir
    return normalize(sub(pts[i + 1], pts[i - 1]), normalize(sub(pts[i + 1], pts[i])))
  }
  const out: Vec3[] = [pts[0]]
  for (let i = 0; i < last; i++) {
    const handle = distance(pts[i], pts[i + 1]) / 3
    const piece = sampleCubic(
      pts[i],
      add(pts[i], scale(tangent(i), handle)),
      sub(pts[i + 1], scale(tangent(i + 1), handle)),
      pts[i + 1],
      spacing,
    )
    for (let k = 1; k < piece.length; k++) out.push(piece[k])
  }
  return out
}

/** A polyline measured once, so points can be looked up by their distance along it. */
export interface MeasuredPath {
  /** The polyline without repeated points. Always at least two entries (a path with no length repeats its point). */
  readonly samples: readonly Vec3[]
  /** Distance from the first sample to each sample, never decreasing. */
  readonly stations: readonly number[]
  /** Total length. */
  readonly length: number
  /** Direction reported for a path with no length. */
  readonly fallbackTangent: Vec3
}

export function measurePath(samples: readonly Vec3[], fallbackTangent: Vec3 = X_AXIS): MeasuredPath {
  let pts = dedupe(samples)
  if (pts.length === 0) pts = [vec(0, 0, 0)]
  if (pts.length === 1) pts = [pts[0], { ...pts[0] }]
  const stations: number[] = [0]
  for (let i = 1; i < pts.length; i++) stations.push(stations[i - 1] + distance(pts[i - 1], pts[i]))
  return { samples: pts, stations, length: stations[stations.length - 1], fallbackTangent: normalize(fallbackTangent) }
}

/** Index of the piece of the path that holds distance `d`: samples[i] … samples[i + 1]. */
function pieceAt(path: MeasuredPath, d: number): number {
  const { stations } = path
  let lo = 0
  let hi = stations.length - 2
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (stations[mid] <= d) lo = mid
    else hi = mid - 1
  }
  return lo
}

function clampDistance(path: MeasuredPath, d: number): number {
  // `!(d > 0)` also catches NaN, which must not leak into a position.
  if (!(d > 0)) return 0
  return d > path.length ? path.length : d
}

/** The point `d` world units along the path (clamped to the path). The two ends are returned exactly. */
export function pointAtDistance(path: MeasuredPath, d: number): Vec3 {
  const { samples, stations } = path
  const at = clampDistance(path, d)
  if (at <= 0) return { ...samples[0] }
  if (at >= path.length) return { ...samples[samples.length - 1] }
  const i = pieceAt(path, at)
  const span = stations[i + 1] - stations[i]
  return lerp(samples[i], samples[i + 1], span > 0 ? (at - stations[i]) / span : 0)
}

/** Unit direction of travel `d` world units along the path. */
export function tangentAtDistance(path: MeasuredPath, d: number): Vec3 {
  if (!(path.length > 0)) return { ...path.fallbackTangent }
  const i = pieceAt(path, clampDistance(path, d))
  return normalize(sub(path.samples[i + 1], path.samples[i]), path.fallbackTangent)
}

/** The part of the path between two distances, as a polyline (at least two points). */
export function slicePath(path: MeasuredPath, from: number, to: number): Vec3[] {
  const start = clampDistance(path, Math.min(from, to))
  const end = clampDistance(path, Math.max(from, to))
  const out: Vec3[] = [pointAtDistance(path, start)]
  for (let i = 1; i < path.samples.length - 1; i++) {
    if (path.stations[i] > start && path.stations[i] < end) out.push(path.samples[i])
  }
  out.push(pointAtDistance(path, end))
  return out
}

/** Distance along the path of the point on it that is nearest to `p`. */
export function nearestDistance(path: MeasuredPath, p: Vec3): number {
  let best = 0
  let bestGap = Infinity
  for (let i = 0; i + 1 < path.samples.length; i++) {
    const a = path.samples[i]
    const ab = sub(path.samples[i + 1], a)
    const len2 = dot(ab, ab)
    const t = len2 > 0 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / len2)) : 0
    const gap = distance(p, add(a, scale(ab, t)))
    if (gap < bestGap) {
      bestGap = gap
      best = path.stations[i] + (path.stations[i + 1] - path.stations[i]) * t
    }
  }
  return best
}

/**
 * Middle of the longest leg of a polyline: where a label has the most room. Of equally long legs the one
 * nearest the middle of the path wins, then the earlier one.
 */
export function longestLegMiddle(points: readonly Vec3[]): Vec3 {
  const pts = dedupe(points)
  if (pts.length === 0) return vec(0, 0, 0)
  if (pts.length === 1) return { ...pts[0] }
  const lengths: number[] = []
  let total = 0
  for (let i = 0; i + 1 < pts.length; i++) {
    lengths.push(distance(pts[i], pts[i + 1]))
    total += lengths[i]
  }
  let best = 0
  let bestOffCentre = Infinity
  let walked = 0
  for (let i = 0; i < lengths.length; i++) {
    const offCentre = Math.abs(walked + lengths[i] / 2 - total / 2)
    const longer = lengths[i] > lengths[best] + 1e-6
    const sameButMoreCentral = Math.abs(lengths[i] - lengths[best]) <= 1e-6 && offCentre < bestOffCentre - 1e-6
    if (i === 0 || longer || sameButMoreCentral) {
      best = i
      bestOffCentre = offCentre
    }
    walked += lengths[i]
  }
  return lerp(pts[best], pts[best + 1], 0.5)
}

/* ---------------------------------------------------------------------------------------------
 * Orthogonal paths on the layer plane.
 *
 * Everything below works on plan points (x, z) and knows nothing about nodes or layers: an end is a point
 * on a shape's outline, the axis-aligned direction the path must leave it in, and the shape's bounds.
 * ------------------------------------------------------------------------------------------- */

export interface PlanEnd {
  /** Where the path meets the shape, on its outline. */
  point: Vec2
  /** Axis-aligned unit vector pointing away from the shape. The path leaves the source, and arrives at the target, along it. */
  dir: Vec2
  /** Bounds of the shape. The path never crosses them when there is any way round. */
  rect: Rect2
}

export interface OrthogonalOptions {
  /** Preferred length of the straight piece between a shape and the first bend. */
  stub: number
  /** A bend may come closer to a shape than `stub` (a tidy L beats a detour), but never closer than this. */
  minStub: number
}

/** Shapes whose attach points differ by less than this across the line count as aligned: one straight segment. */
const ALIGNED = 0.5

const AXES: readonly Vec2[] = [
  { x: 1, z: 0 },
  { x: -1, z: 0 },
  { x: 0, z: 1 },
  { x: 0, z: -1 },
]
const REVERSE = [1, 0, 3, 2]

/** A bend costs more than any detour is long: the search wants the fewest bends first, then the shortest path. */
const BEND_COST = 1e6
/** Tie-breakers, far too small to outweigh a real difference in length. */
export const STUB_WEIGHT = 0.02
export const MIDDLE_BONUS = 1e-3

function axisIndex(d: Vec2): number {
  if (Math.abs(d.x) >= Math.abs(d.z)) return d.x >= 0 ? 0 : 1
  return d.z >= 0 ? 2 : 3
}

export function samePlanPoint(a: Vec2, b: Vec2): boolean {
  return Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.z - b.z) < 1e-6
}

/** How far `p` lies along `dir`, as a coordinate on that axis. */
function along(p: Vec2, dir: Vec2): number {
  return p.x * dir.x + p.z * dir.z
}

/** Coordinate, along `dir`, of the face of `rect` that looks in direction `dir`. */
function front(rect: Rect2, dir: Vec2): number {
  if (dir.x > 0) return rect.maxX
  if (dir.x < 0) return -rect.minX
  return dir.z > 0 ? rect.maxZ : -rect.minZ
}

/**
 * How close a path may pass to the two shapes: the usual minimum, or half the gap between them when they
 * stand closer together than that (so a path can still slip between them). Zero when they overlap.
 */
export function planClearance(a: Rect2, b: Rect2, minStub: number): number {
  // A path from a shape back to itself has one shape to keep away from, at the usual distance.
  if (a === b) return minStub
  const gap = Math.max(b.minX - a.maxX, a.minX - b.maxX, b.minZ - a.maxZ, a.minZ - b.maxZ)
  return gap > 0 ? Math.min(minStub, gap / 2) : 0
}

/** Plan polyline without repeated points or points in the middle of a straight run. */
function simplifyPlan(points: readonly Vec2[]): Vec2[] {
  return simplify(points.map((p) => vec(p.x, 0, p.z))).map((p) => ({ x: p.x, z: p.z }))
}

/** Straight line or a Z through the middle of the gap, for two ends that look at each other. */
function facingPath(a: PlanEnd, b: PlanEnd): Vec2[] | null {
  if (a.dir.x !== -b.dir.x || a.dir.z !== -b.dir.z) return null
  const ahead = along(b.point, a.dir) - along(a.point, a.dir)
  if (!(ahead > 1e-6)) return null
  const across = { x: -a.dir.z, z: a.dir.x }
  const offset = along(b.point, across) - along(a.point, across)
  if (Math.abs(offset) <= ALIGNED) return [a.point, b.point]
  const faceA = front(a.rect, a.dir)
  const faceB = -front(b.rect, b.dir)
  // Bend in the middle of the free space between the shapes; between the attach points when the bounds overlap.
  const bendAt = faceB > faceA ? (faceA + faceB) / 2 : (along(a.point, a.dir) + along(b.point, a.dir)) / 2
  const out = bendAt - along(a.point, a.dir)
  const back = along(b.point, a.dir) - bendAt
  return [
    a.point,
    { x: a.point.x + a.dir.x * out, z: a.point.z + a.dir.z * out },
    { x: b.point.x - a.dir.x * back, z: b.point.z - a.dir.z * back },
    b.point,
  ]
}

interface GridAxis {
  /** Sorted, distinct coordinates of the grid lines across this axis. */
  lines: number[]
  /** Lines that run down the middle of the gap between the two shapes. */
  middles: number[]
}

/**
 * Lines worth travelling on, across one axis: through the points the path must reach, a stub away from each
 * shape, and down the middle of the gap between two shapes that stand apart.
 */
function gridAxis(
  through: number[],
  spans: Array<[number, number]>,
  stub: number,
  others: Array<[number, number]> = [],
  near = 0,
): GridAxis {
  const raw = [...through]
  const middles: number[] = []
  for (const [min, max] of spans) raw.push(min - stub, max + stub)
  // Round a shape that stands in the way: a stub away where there is room, as near as is allowed where not.
  for (const [min, max] of others) raw.push(min - stub, max + stub, min - near, max + near)
  if (spans.length === 2) {
    const [[aMin, aMax], [bMin, bMax]] = spans
    if (bMin > aMax) middles.push((aMax + bMin) / 2)
    else if (aMin > bMax) middles.push((bMax + aMin) / 2)
    raw.push(...middles)
  }
  raw.sort((p, q) => p - q)
  const lines: number[] = []
  for (const value of raw) {
    if (lines.length === 0 || value - lines[lines.length - 1] > 1e-6) lines.push(value)
  }
  return { lines, middles }
}

function lineIndex(lines: readonly number[], value: number): number {
  let best = 0
  for (let i = 1; i < lines.length; i++) {
    if (Math.abs(lines[i] - value) < Math.abs(lines[best] - value)) best = i
  }
  return best
}

function isMiddle(axis: GridAxis, value: number): boolean {
  return axis.middles.some((m) => Math.abs(m - value) < 1e-6)
}

function grow(rect: Rect2, by: number): Rect2 {
  return { minX: rect.minX - by, maxX: rect.maxX + by, minZ: rect.minZ - by, maxZ: rect.maxZ + by }
}

/** A path that keeps a distance from a shape may run exactly at that distance: the grid line there is not inside the wall. */
export const BERTH_SLACK = 1e-4

/** True when the segment p–q, whichever way it runs, passes through the inside of `zone` (touching its edge does not count). */
function segmentCrosses(zone: Rect2, p: Vec2, q: Vec2): boolean {
  let from = 0
  let to = 1
  const slabs: Array<[number, number, number, number]> = [
    [p.x, q.x - p.x, zone.minX, zone.maxX],
    [p.z, q.z - p.z, zone.minZ, zone.maxZ],
  ]
  for (const [at, step, min, max] of slabs) {
    if (Math.abs(step) < 1e-12) {
      if (at <= min || at >= max) return false
      continue
    }
    const t0 = (min - at) / step
    const t1 = (max - at) / step
    from = Math.max(from, Math.min(t0, t1))
    to = Math.min(to, Math.max(t0, t1))
  }
  return to - from > 1e-9
}

/** True when the polyline passes through the inside of any of the rectangles: a route through a shape. */
export function planPathCrosses(points: readonly Vec2[], zones: readonly Rect2[]): boolean {
  if (zones.length === 0) return false
  for (let i = 0; i + 1 < points.length; i++) {
    for (const zone of zones) {
      if (segmentCrosses(zone, points[i], points[i + 1])) return true
    }
  }
  return false
}

/**
 * True when the polyline passes through `rect`, or nearer to it than `berth`. Just outside the berth counts
 * as clear, the way a search that goes round the rectangle at that distance runs.
 */
export function planPathNear(points: readonly Vec2[], rect: Rect2, berth = 0): boolean {
  const zone = berth > 0 ? grow(rect, Math.max(0, berth - BERTH_SLACK)) : rect
  for (let i = 0; i + 1 < points.length; i++) {
    if (segmentCrosses(zone, points[i], points[i + 1])) return true
  }
  return false
}

/**
 * The other shapes of a layer, as a path sees them. A path asks which of them stand in its way instead of
 * being handed all of them: going round the few that matter is a small search, whatever the size of the layer.
 */
export interface Obstacles {
  /** Bounds of the shapes the polyline passes through, or nearer to than `berth`. */
  inWay(points: readonly Vec2[], berth: number): readonly Rect2[]
  /**
   * True for bounds a path may run right along instead of keeping a berth from: the name under one of the
   * path's own two shapes, which has its margin already and which the path may start directly below.
   */
  tight?(rect: Rect2): boolean
}

/** How far inside such bounds a path may run: it starts on their very edge. */
export const TIGHT_SLACK = 1e-3

/** True when `p` lies on the ray an end's stub runs along. */
function onStubRay(end: PlanEnd, p: Vec2): boolean {
  const dx = p.x - end.point.x
  const dz = p.z - end.point.z
  return Math.abs(dx * end.dir.z - dz * end.dir.x) < 1e-6 && dx * end.dir.x + dz * end.dir.z > -1e-6
}

/**
 * A binary heap of (cost, state), kept in flat arrays: a search pushes and pops many thousands of entries.
 * Equal costs come out in the order they went in.
 */
class Frontier {
  private costs = new Float64Array(512)
  private orders = new Int32Array(512)
  private states = new Int32Array(512)
  private count = 0
  private pushed = 0
  /** What the last `pop` took off. */
  cost = 0
  state = 0

  get size(): number {
    return this.count
  }

  /** Empties it for the next walk. The arrays stay as long as the longest walk so far made them. */
  clear(): void {
    this.count = 0
    this.pushed = 0
  }

  push(cost: number, state: number): void {
    if (this.count === this.costs.length) this.grow()
    const { costs, orders, states } = this
    const order = this.pushed++
    let i = this.count++
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (!(cost < costs[parent] || (cost === costs[parent] && order < orders[parent]))) break
      costs[i] = costs[parent]
      orders[i] = orders[parent]
      states[i] = states[parent]
      i = parent
    }
    costs[i] = cost
    orders[i] = order
    states[i] = state
  }

  /** Takes the cheapest entry off and leaves it in `cost` and `state`. */
  pop(): void {
    const { costs, orders, states } = this
    this.cost = costs[0]
    this.state = states[0]
    const last = --this.count
    if (last <= 0) return
    const cost = costs[last]
    const order = orders[last]
    const state = states[last]
    let i = 0
    for (;;) {
      const left = i * 2 + 1
      if (left >= last) break
      const right = left + 1
      let child = left
      if (right < last && (costs[right] < costs[left] || (costs[right] === costs[left] && orders[right] < orders[left]))) child = right
      if (!(costs[child] < cost || (costs[child] === cost && orders[child] < order))) break
      costs[i] = costs[child]
      orders[i] = orders[child]
      states[i] = states[child]
      i = child
    }
    costs[i] = cost
    orders[i] = order
    states[i] = state
  }

  private grow(): void {
    const size = this.costs.length * 2
    const costs = new Float64Array(size)
    costs.set(this.costs)
    const orders = new Int32Array(size)
    orders.set(this.orders)
    const states = new Int32Array(size)
    states.set(this.states)
    this.costs = costs
    this.orders = orders
    this.states = states
  }
}

/** The frontier of every walk of a search, one after the other: no walk begins before the last has ended. */
const frontier = new Frontier()

/**
 * The steps that the searches of this module have taken since it was loaded: one for every point of the grid
 * that a search lays out, one for every grid step that it looks at to shut it for a wall, and one for every
 * state that a walk takes up, off its stack or off its frontier.
 */
let stepsTaken = 0

/**
 * How many steps the searches have taken so far. A count of work that reads no clock: whoever wants to know
 * what the paths that it asks for cost reads it before and after, and the same search always costs the same.
 */
export const searchSteps = (): number => stepsTaken

/** Adds work that another module of the router did for a search to the same count, at the worth of a step here. */
export const countSearchSteps = (steps: number): void => {
  stepsTaken += steps
}

/** One leg of a search: where it starts and how it is heading, where it must end, and what it must keep clear of. */
interface SearchJob {
  from: Vec2
  /** Direction of travel at the start. The path may carry on or turn, never double back. */
  heading: Vec2
  to: Vec2
  /** Outward direction of the target's side: the path arrives against it. Null when any arrival will do. */
  arrive: Vec2 | null
  /** The shape the path starts on / ends on, when that end is a shape rather than a free point. */
  source: PlanEnd | null
  target: PlanEnd | null
  /** Shapes to keep clear of. A shape's own stub is the one place the path may come close to it. */
  avoid: PlanEnd[]
  /** The other shapes of the layer: a path that goes round them does not pass through any. */
  obstacles?: Obstacles
}

const NO_RECTS: readonly Rect2[] = []

/** The steps of a search grid that a path may not take: east and south from each grid point. */
interface ShutSteps {
  east: Uint8Array
  south: Uint8Array
}

/**
 * Marks the grid steps that pass through `wall`, once for the whole search, so that a step is tested by
 * looking it up instead of by going through every wall. With `open`, the steps it answers true for stay free.
 */
function shutSteps(
  steps: ShutSteps,
  xs: readonly number[],
  zs: readonly number[],
  wall: Rect2,
  open: ((p: Vec2, q: Vec2) => boolean) | null,
): void {
  const nx = xs.length
  const nz = zs.length
  // The grid lines that run through the inside of the wall, on each axis.
  let x0 = 0
  while (x0 < nx && xs[x0] <= wall.minX) x0++
  let x1 = nx - 1
  while (x1 >= 0 && xs[x1] >= wall.maxX) x1--
  let z0 = 0
  while (z0 < nz && zs[z0] <= wall.minZ) z0++
  let z1 = nz - 1
  while (z1 >= 0 && zs[z1] >= wall.maxZ) z1--
  // A step along such a line is in the wall's way when it reaches into the wall, or spans it.
  const eastTo = Math.min(x1, nx - 2)
  for (let iz = z0; iz <= z1; iz++) {
    for (let ix = Math.max(0, x0 - 1); ix <= eastTo; ix++) {
      stepsTaken++
      if (open && open({ x: xs[ix], z: zs[iz] }, { x: xs[ix + 1], z: zs[iz] })) continue
      steps.east[ix * nz + iz] = 1
    }
  }
  const southTo = Math.min(z1, nz - 2)
  for (let ix = x0; ix <= x1; ix++) {
    for (let iz = Math.max(0, z0 - 1); iz <= southTo; iz++) {
      stepsTaken++
      if (open && open({ x: xs[ix], z: zs[iz] }, { x: xs[ix], z: zs[iz + 1] })) continue
      steps.south[ix * nz + iz] = 1
    }
  }
}

/**
 * What the walks of the searches write about their states, kept from one search to the next. A walk takes a
 * new stamp, and what stands at a state counts only where the state carries that stamp: so a walk writes at
 * the states it comes to and nowhere else, however large its grid.
 */
class SearchStates {
  /** The cost of the best way that the walk has found to each state. */
  cost = new Float64Array(0)
  /** The state that each state was reached from on that way. */
  cameFrom = new Int32Array(0)
  /** The stamp of the walk that last wrote at each state. */
  stampOf = new Uint32Array(0)
  private stamp = 0

  /** The stamp of a new walk over this many states: no state carries it yet. */
  begin(count: number): number {
    if (count > this.stampOf.length) {
      const room = Math.max(count, this.stampOf.length * 2)
      this.cost = new Float64Array(room)
      this.cameFrom = new Int32Array(room)
      this.stampOf = new Uint32Array(room)
      this.stamp = 0
    } else if (this.stamp === 0xffffffff) {
      this.stampOf.fill(0)
      this.stamp = 0
    }
    return ++this.stamp
  }
}

const searchStates = new SearchStates()

/** What a search answers when every path left to try has more bends than it was asked to look at. */
const CUT_OFF: Vec2[] = []

/**
 * Finds the orthogonal path with the fewest bends, then the shortest length, on a small grid of the lines
 * worth travelling on. With `careful`, the path keeps its distance from every shape in `avoid` except along
 * that shape's own stub. With `berth` (a distance) it also goes round `others`, the bounds of shapes that
 * stand in the way, passing no nearer to them than that. With `maxBends`, it answers `CUT_OFF` instead of
 * looking for a path with more bends than that. `looked` hears how many bends each look that gave the answer had to
 * allow: a search that allows more looks the same way up to there. Of a look without such a step it hears Infinity.
 *
 * A search among walls does not look at every way through the grid. It asks for a path with the fewest
 * bends the two ends allow, then with two more, and so on, and each time leaves alone whatever could not
 * reach the goal within that many bends even with nothing in its way (`bendsToGo`). The path it finds is
 * the one a search of the whole grid finds; it is found by looking at a small part of it.
 */
function searchPath(
  job: SearchJob,
  options: OrthogonalOptions,
  careful: boolean,
  berth = -1,
  others: readonly Rect2[] = NO_RECTS,
  maxBends = Infinity,
  looked?: (bends: number) => void,
): Vec2[] | null {
  const tight = job.obstacles?.tight?.bind(job.obstacles)
  const rects = job.avoid.map((end) => end.rect)
  const gx = gridAxis(
    [job.from.x, job.to.x],
    rects.map((r) => [r.minX, r.maxX]),
    options.stub,
    others.map((r) => [r.minX, r.maxX]),
    berth,
  )
  const gz = gridAxis(
    [job.from.z, job.to.z],
    rects.map((r) => [r.minZ, r.maxZ]),
    options.stub,
    others.map((r) => [r.minZ, r.maxZ]),
    berth,
  )
  const xs = gx.lines
  const zs = gz.lines
  const nx = xs.length
  const nz = zs.length
  stepsTaken += nx * nz
  const clearance =
    rects.length === 2 ? planClearance(rects[0], rects[1], options.minStub) : rects.length === 1 ? options.minStub : 0

  // The steps that are not to be taken, marked once: the search itself only looks them up.
  let shut: ShutSteps | null = null
  if (careful) {
    shut = { east: new Uint8Array(nx * nz), south: new Uint8Array(nx * nz) }
    for (const other of others) {
      shutSteps(shut, xs, zs, grow(other, tight?.(other) ? -TIGHT_SLACK : Math.max(0, berth - BERTH_SLACK)), null)
    }
    for (const end of job.avoid) {
      // The one place a path may come close to a shape is the stub it leaves or arrives on.
      const onOwnStub = (p: Vec2, q: Vec2) =>
        [job.source, job.target].some((own) => own !== null && own.rect === end.rect && onStubRay(own, p) && onStubRay(own, q))
      shutSteps(shut, xs, zs, grow(end.rect, Math.max(0, clearance - 1e-4)), onOwnStub)
    }
  }
  const middleX = xs.map((x) => isMiddle(gx, x))
  const middleZ = zs.map((z) => isMiddle(gz, z))

  const startX = lineIndex(xs, job.from.x)
  const startZ = lineIndex(zs, job.from.z)
  const goalX = lineIndex(xs, job.to.x)
  const goalZ = lineIndex(zs, job.to.z)
  const goalNode = goalX * nz + goalZ
  const startDir = axisIndex(job.heading)
  const goalDir = job.arrive ? REVERSE[axisIndex(job.arrive)] : -1
  const { source, target } = job
  const sourceFace = source ? front(source.rect, source.dir) : 0
  const targetFace = target ? front(target.rect, target.dir) : 0

  /** How far the goal lies ahead of a grid point in a direction, counted in grid lines. */
  const ahead = (ix: number, iz: number, dir: number): number =>
    dir === 0 ? goalX - ix : dir === 1 ? ix - goalX : dir === 2 ? goalZ - iz : iz - goalZ
  /**
   * The fewest bends between a state and the goal, were nothing in the way. Every bend is a quarter turn:
   * a path that is heading the way it must arrive needs none (the goal straight ahead), two (ahead, to one
   * side) or four; one heading the other way two or four; one heading across, one or three.
   */
  const bendsToGo = (ix: number, iz: number, dir: number): number => {
    if (dir === goalDir) {
      const forward = ahead(ix, iz, dir)
      const beside = dir < 2 ? goalZ - iz : goalX - ix
      if (beside === 0 && forward >= 0) return 0
      return forward > 0 ? 2 : 4
    }
    if (dir === REVERSE[goalDir]) return (dir < 2 ? goalZ - iz : goalX - ix) !== 0 ? 2 : 4
    return ahead(ix, iz, dir) >= 0 && ahead(ix, iz, goalDir) > 0 ? 1 : 3
  }

  // A state is (grid point, direction of travel, still on the first leg?).
  const stateCount = nx * nz * 8
  const start = ((startX * nz + startZ) * 4 + startDir) * 2 + 1

  /** The goal state of the best path with no more than `most` bends; -1 when there is no path at all, -2 when there may be one with more bends. */
  const look = (most: number): number => {
    const bounded = most !== Infinity && goalDir >= 0
    const walk = searchStates.begin(stateCount)
    const { cost, cameFrom, stampOf } = searchStates
    frontier.clear()
    cost[start] = 0
    cameFrom[start] = -1
    stampOf[start] = walk
    frontier.push(0, start)
    let left = false
    while (frontier.size > 0) {
      frontier.pop()
      stepsTaken++
      const soFar = frontier.cost
      const state = frontier.state
      // Whatever is on the frontier was written by this walk.
      if (soFar > cost[state]) continue
      const firstLeg = state & 1
      const dir = (state >> 1) & 3
      const node = state >> 3
      if (node === goalNode && (goalDir < 0 || dir === goalDir) && state !== start) return state
      const ix = Math.floor(node / nz)
      const iz = node % nz
      const p = { x: xs[ix], z: zs[iz] }
      for (let next = 0; next < 4; next++) {
        if (next === REVERSE[dir]) continue
        const jx = ix + AXES[next].x
        const jz = iz + AXES[next].z
        if (jx < 0 || jx >= nx || jz < 0 || jz >= nz) continue
        if (shut && (next < 2 ? shut.east[Math.min(ix, jx) * nz + iz] : shut.south[ix * nz + Math.min(iz, jz)]) === 1) continue
        const length = next < 2 ? Math.abs(xs[jx] - p.x) : Math.abs(zs[jz] - p.z)
        const inMiddle = next < 2 ? middleZ[iz] : middleX[ix]
        let step = length * (inMiddle ? 1 - MIDDLE_BONUS : 1)
        const turning = next !== dir
        if (turning) {
          step += BEND_COST
          // Prefer the first and last bends a stub away from their shapes, when it costs nothing else.
          if (firstLeg && source) step += STUB_WEIGHT * Math.abs(along(p, source.dir) - sourceFace - options.stub)
          if (target && next === goalDir && onStubRay(target, p)) {
            step += STUB_WEIGHT * Math.abs(along(p, target.dir) - targetFace - options.stub)
          }
        }
        const to = ((jx * nz + jz) * 4 + next) * 2 + (firstLeg && !turning ? 1 : 0)
        const total = soFar + step
        if (total < (stampOf[to] === walk ? cost[to] : Infinity)) {
          if (bounded && Math.floor(total / BEND_COST) + bendsToGo(jx, jz, next) > most) {
            left = true
            continue
          }
          cost[to] = total
          cameFrom[to] = state
          stampOf[to] = walk
          frontier.push(total, to)
        }
      }
    }
    return left ? -2 : -1
  }

  /** True when the goal can be reached at all, with however many bends: the same steps, nothing counted. */
  const reachable = (): boolean => {
    const walk = searchStates.begin(stateCount)
    const seen = searchStates.stampOf
    const first = (startX * nz + startZ) * 4 + startDir
    const stack = [first]
    seen[first] = walk
    const order = [0, 0, 0, 0]
    while (stack.length > 0) {
      const state = stack.pop()!
      stepsTaken++
      const dir = state & 3
      const node = state >> 2
      const ix = Math.floor(node / nz)
      const iz = node % nz
      // The steps that lead towards the goal are tried first: they go on the stack last.
      const alongX = goalX >= ix ? 0 : 1
      const alongZ = goalZ >= iz ? 2 : 3
      order[0] = REVERSE[alongX]
      order[1] = REVERSE[alongZ]
      order[2] = Math.abs(goalX - ix) >= Math.abs(goalZ - iz) ? alongZ : alongX
      order[3] = order[2] === alongZ ? alongX : alongZ
      for (const next of order) {
        if (next === REVERSE[dir]) continue
        const jx = ix + AXES[next].x
        const jz = iz + AXES[next].z
        if (jx < 0 || jx >= nx || jz < 0 || jz >= nz) continue
        if (shut && (next < 2 ? shut.east[Math.min(ix, jx) * nz + iz] : shut.south[ix * nz + Math.min(iz, jz)]) === 1) continue
        const to = (jx * nz + jz) * 4 + next
        if (seen[to] === walk) continue
        if (jx * nz + jz === goalNode && next === goalDir) return true
        seen[to] = walk
        stack.push(to)
      }
    }
    return false
  }

  let goal: number
  if (goalDir >= 0 && others.length > 0) {
    // Walled in: there is nothing to find, and no need to look at every way of not finding it.
    if (!reachable()) return null
    // Ends that look along one line are joined with an even number of bends, ends at right angles with an odd one.
    const fewest = startDir >> 1 === goalDir >> 1 ? 0 : 1
    goal = -2
    for (let most = fewest; goal === -2 && most <= Math.min(maxBends, DEEPEST_BENDS); most += 2) {
      goal = look(most)
      if (goal !== -2) looked?.(most)
    }
    if (goal === -2 && maxBends > DEEPEST_BENDS) {
      goal = look(maxBends)
      looked?.(Infinity)
    }
  } else {
    goal = look(maxBends)
    looked?.(Infinity)
  }
  if (goal < 0) return goal === -2 ? CUT_OFF : null

  const reversed: Vec2[] = []
  for (let state = goal; state >= 0; state = searchStates.cameFrom[state]) {
    const node = state >> 3
    reversed.push({ x: xs[Math.floor(node / nz)], z: zs[node % nz] })
  }
  const path = reversed.reverse()
  // The grid holds the two ends only to within rounding: hand back the exact points.
  path[0] = job.from
  path[path.length - 1] = job.to
  return simplifyPlan(path)
}

/** A search among walls asks for paths of up to this many bends, two more at a time, before it looks at the whole grid. */
const DEEPEST_BENDS = 9

function search(job: SearchJob, options: OrthogonalOptions): Vec2[] {
  if (samePlanPoint(job.from, job.to)) return [job.from, job.to]
  return searchPath(job, options, true) ?? searchPath(job, options, false) ?? [job.from, job.to]
}

/**
 * `path`, or when it runs through one of the job's obstacles, the path that goes round them: at the usual
 * distance where there is room, squeezing past where there is not. A route that cannot be had without going
 * through a shape stays as it was: shapes packed that closely leave no better one. Null when going round
 * would take more than `maxBends` bends. `looked` hears the looks of its searches (`searchPath`).
 */
function roundObstacles(path: Vec2[], job: SearchJob, options: OrthogonalOptions, maxBends = Infinity, looked?: (bends: number) => void): Vec2[] | null {
  const obstacles = job.obstacles
  if (!obstacles) return path
  const through = obstacles.inWay(path, 0)
  if (through.length === 0) return path
  for (const berth of [options.minStub, 2]) {
    // Only the shapes a candidate path runs into are gone round. A path that clears those may run into
    // others: they join in and the search is made again, until a path is clear of everything.
    const round = new Set(through)
    for (let attempt = 0; attempt < ROUND_ATTEMPTS && round.size <= ROUND_SHAPES; attempt++) {
      const found = searchPath(job, options, true, berth, [...round], maxBends, looked)
      if (found === CUT_OFF) return null
      if (!found) break
      const before = round.size
      for (const rect of obstacles.inWay(found, berth)) round.add(rect)
      if (round.size === before) return found
    }
  }
  return path
}

/** How often a route that goes round shapes may run into more of them, and how many it goes round at most, before it is given up on. */
const ROUND_ATTEMPTS = 12
const ROUND_SHAPES = 48

/**
 * Corner points of an orthogonal path between two shapes: it leaves `a` along `a.dir`, arrives at `b`
 * against `b.dir`, and uses as few bends as the positions allow:
 *  - ends that look at each other: straight, or a Z through the middle of the gap
 *  - ends at right angles: an L
 *  - ends that look the same way: a U
 *  - a target behind the source's side: a loop round, never through either shape
 * Shapes that overlap cannot be avoided; the path is then simply the tidiest one.
 *
 * `obstacles` are the other shapes of the layer. The path is exactly the one above whenever that passes
 * through none of them; otherwise it goes round them, with as few bends as that takes.
 */
export function orthogonalPath(a: PlanEnd, b: PlanEnd, options: OrthogonalOptions, obstacles?: Obstacles): Vec2[] {
  return orthogonalPathWithin(a, b, options, obstacles, Infinity) ?? [a.point, b.point]
}

/**
 * `orthogonalPath`, for a caller that has a route already and wants this one only if it is no worse: null
 * when the path would have to go round shapes with more than `maxBends` bends. Looking no further than
 * that is what keeps trying many pairs of sides cheap. A path that is found is the answer, in as many steps, to
 * every asking that allows as many bends as `looked` heard at the most; where it heard Infinity, to this one alone.
 */
export function orthogonalPathWithin(
  a: PlanEnd,
  b: PlanEnd,
  options: OrthogonalOptions,
  obstacles: Obstacles | undefined,
  maxBends: number,
  looked?: (bends: number) => void,
): Vec2[] | null {
  if (samePlanPoint(a.point, b.point)) return [a.point, b.point]
  const job: SearchJob = { from: a.point, heading: a.dir, to: b.point, arrive: b.dir, source: a, target: b, avoid: [a, b], obstacles }
  return roundObstacles(facingPath(a, b) ?? search(job, options), job, options, maxBends, looked)
}

/**
 * Corner points of an orthogonal path that visits `via` in order between the two ends: axis-aligned legs
 * from point to point. At each point the path carries on or turns, whichever takes fewer bends, and it
 * still leaves and arrives square to the two sides and keeps clear of both shapes where it can.
 */
export function orthogonalThrough(
  a: PlanEnd,
  via: readonly Vec2[],
  b: PlanEnd,
  options: OrthogonalOptions,
  obstacles?: Obstacles,
): Vec2[] {
  if (via.length === 0) return orthogonalPath(a, b, options, obstacles)
  const points: Vec2[] = [a.point]
  let from = a.point
  let heading = a.dir
  const run = (to: Vec2, arrive: Vec2 | null, index: number) => {
    const job: SearchJob = {
      from,
      heading,
      to,
      arrive,
      source: index === 0 ? a : null,
      target: arrive ? b : null,
      avoid: [a, b],
      obstacles,
    }
    const leg = roundObstacles(search(job, options), job, options) ?? [job.from, job.to]
    for (let i = 1; i < leg.length; i++) points.push(leg[i])
    if (leg.length >= 2) {
      const last = leg[leg.length - 1]
      const before = leg[leg.length - 2]
      const dx = last.x - before.x
      const dz = last.z - before.z
      if (Math.abs(dx) + Math.abs(dz) > 1e-6) heading = AXES[axisIndex({ x: dx, z: dz })]
    }
    from = to
  }
  via.forEach((p, i) => run(p, null, i))
  run(b.point, b.dir, via.length)
  return simplifyPlan(points)
}

/**
 * The polyline moved sideways by `offset` (positive = to the right of the direction of travel, seen from
 * above), every leg staying parallel to itself: how two connectors between the same shapes run side by side.
 * Returns null when a leg is too short to survive the move.
 */
export function offsetPlanPath(points: readonly Vec2[], offset: number): Vec2[] | null {
  if (points.length < 2 || offset === 0) return points.map((p) => ({ ...p }))
  const legs: Array<{ dir: Vec2; right: Vec2 }> = []
  for (let i = 0; i + 1 < points.length; i++) {
    const dx = points[i + 1].x - points[i].x
    const dz = points[i + 1].z - points[i].z
    const len = Math.hypot(dx, dz)
    if (!(len > 1e-9)) return null
    const dir = { x: dx / len, z: dz / len }
    legs.push({ dir, right: { x: -dir.z, z: dir.x } })
  }
  const moved: Vec2[] = []
  for (let i = 0; i < points.length; i++) {
    const before = legs[Math.max(0, i - 1)]
    const after = legs[Math.min(legs.length - 1, i)]
    const p = points[i]
    // Where the two moved legs meet. For a corner with turn angle t that is offset·(right₁ + right₂) / (1 + cos t).
    const cosTurn = before.dir.x * after.dir.x + before.dir.z * after.dir.z
    const spread = 1 + cosTurn
    if (i === 0 || i === points.length - 1 || spread < 1e-6) {
      moved.push({ x: p.x + after.right.x * offset, z: p.z + after.right.z * offset })
      continue
    }
    moved.push({
      x: p.x + ((before.right.x + after.right.x) * offset) / spread,
      z: p.z + ((before.right.z + after.right.z) * offset) / spread,
    })
  }
  for (let i = 0; i < legs.length; i++) {
    const dx = moved[i + 1].x - moved[i].x
    const dz = moved[i + 1].z - moved[i].z
    if (dx * legs[i].dir.x + dz * legs[i].dir.z < 1e-6) return null
  }
  return moved
}
