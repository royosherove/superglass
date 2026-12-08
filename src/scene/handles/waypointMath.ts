import { planApart, planOf, loopPlaces } from '../../geometry/loops'
import type { PlanRoute } from '../../geometry/loops'
import { ROUTE_METRICS } from '../../geometry/routing'
import type { Vec2, Vec3 } from '../../model/types'

export { planOf }
export type { PlanRoute }

/**
 * Bend points of a connector. Pure: no scene, no store (the router's numbers are read, nothing is routed here).
 *
 * A route is the list of corner points the router produced (world space). A connector's manual bend points
 * (`edge.waypoints`) are plan coordinates (x, z) visited in order between its two ends. Everything here measures
 * along the route on the layer plane, so risers between layers (which have no plan length) take up no distance.
 */

/** Legs shorter than this on the plan are risers between layers: there is nothing to bend. */
const MIN_PLAN_LENGTH = 1

export interface RouteLeg {
  /** The leg runs from `points[index]` to `points[index + 1]`. */
  index: number
  from: Vec3
  to: Vec3
  /** Middle of the leg, where its bend handle goes. */
  mid: Vec3
}

function planLength(a: Vec3, b: Vec3): number {
  return Math.hypot(b.x - a.x, b.z - a.z)
}

/** The legs of a route that can be bent: every one with some length on the layer plane. */
export function bendableLegs(points: readonly Vec3[]): RouteLeg[] {
  const legs: RouteLeg[] = []
  for (let i = 0; i + 1 < points.length; i++) {
    const from = points[i]
    const to = points[i + 1]
    if (planLength(from, to) < MIN_PLAN_LENGTH) continue
    legs.push({
      index: i,
      from,
      to,
      mid: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, z: (from.z + to.z) / 2 },
    })
  }
  return legs
}

interface Located {
  /** Distance along the route, measured on the plan. */
  station: number
  /** Plan distance between the point and the route there. */
  distance: number
  /** Elevation of the route there. */
  y: number
}

/**
 * The spot on the route nearest to a plan point, looking only at the part of the route at or after `from`
 * (so a route that passes the same place twice can be walked in order).
 */
function locate(points: readonly Vec3[], p: Vec2, from = 0): Located {
  let best: Located = { station: from, distance: Infinity, y: points[0]?.y ?? 0 }
  let start = 0
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]
    const b = points[i + 1]
    const len = planLength(a, b)
    const end = start + len
    if (end >= from) {
      const dx = b.x - a.x
      const dz = b.z - a.z
      let t = len > 0 ? ((p.x - a.x) * dx + (p.z - a.z) * dz) / (len * len) : 0
      const tMin = len > 0 ? Math.max(0, (from - start) / len) : 0
      t = Math.max(tMin, Math.min(1, t))
      const distance = Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z)
      // Strictly closer only: of two equally near spots the earlier one wins.
      if (distance < best.distance - 1e-9) best = { station: start + len * t, distance, y: a.y + (b.y - a.y) * t }
    }
    start = end
  }
  return best
}

/** How far along the route each bend point lies, walking them in visiting order (never decreasing). */
export function waypointStations(points: readonly Vec3[], waypoints: readonly Vec2[]): number[] {
  const stations: number[] = []
  let from = 0
  for (const w of waypoints) {
    from = locate(points, w, from).station
    stations.push(from)
  }
  return stations
}

/**
 * Where in `waypoints` a bend made on leg `legIndex` of the route belongs, so that the bend points are still
 * visited in the order the route runs.
 */
export function insertIndexForLeg(
  points: readonly Vec3[],
  waypoints: readonly Vec2[] | undefined,
  legIndex: number,
): number {
  if (!waypoints || waypoints.length === 0) return 0
  let station = 0
  for (let i = 0; i < legIndex && i + 1 < points.length; i++) station += planLength(points[i], points[i + 1])
  if (legIndex + 1 < points.length) station += planLength(points[legIndex], points[legIndex + 1]) / 2
  return waypointStations(points, waypoints).filter((s) => s <= station).length
}

/** World position for an existing bend point's handle: its plan position, at the height the route passes there. */
export function waypointWorld(points: readonly Vec3[], waypoint: Vec2, fallbackY: number): Vec3 {
  if (points.length === 0) return { x: waypoint.x, y: fallbackY, z: waypoint.z }
  return { x: waypoint.x, y: locate(points, waypoint).y, z: waypoint.z }
}

/** The point of a drawn path (a polyline in world space) nearest to `p`. */
export function nearestOnPath(path: readonly Vec3[], p: Vec3): Vec3 {
  if (path.length === 0) return p
  let best = path[0]
  let bestD = Infinity
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i]
    const b = path[i + 1]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const dz = b.z - a.z
    const len2 = dx * dx + dy * dy + dz * dz
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / len2)) : 0
    const q = { x: a.x + dx * t, y: a.y + dy * t, z: a.z + dz * t }
    const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2 + (q.z - p.z) ** 2
    if (d < bestD) {
      bestD = d
      best = q
    }
  }
  return best
}

export function withWaypointInserted(waypoints: readonly Vec2[] | undefined, index: number, p: Vec2): Vec2[] {
  const out = (waypoints ?? []).map((w) => ({ ...w }))
  out.splice(Math.max(0, Math.min(out.length, index)), 0, { x: p.x, z: p.z })
  return out
}

export function withWaypointMoved(waypoints: readonly Vec2[] | undefined, index: number, p: Vec2): Vec2[] {
  return (waypoints ?? []).map((w, i) => (i === index ? { x: p.x, z: p.z } : { ...w }))
}

export function withWaypointRemoved(waypoints: readonly Vec2[] | undefined, index: number): Vec2[] {
  return (waypoints ?? []).filter((_, i) => i !== index).map((w) => ({ ...w }))
}

/* ---------------------------------------------------------------- the plan */

// A route as the plan shows it (`PlanRoute`, `planOf`) is the pure rule's, geometry/loops.ts: the router reads
// it there too.

/** A first or a last leg shorter than this is not slid: there is no room for the jog beside its shape. */
export const MIN_END_LEG = 42
/** The most bend points a connector holds (the automation's limit too). */
export const MAX_BEND_POINTS = 200

/** The numbers of the router a slid leg keeps to (`ROUTE_METRICS.minStub` and `stub`). */
export interface SlideMetrics {
  minStub: number
  stub: number
}
const SLIDE: SlideMetrics = { minStub: ROUTE_METRICS.minStub, stub: ROUTE_METRICS.stub }

/** A place on a route's plan: which leg, how far along it (0 to 1) and along the route, and how far off the line. */
export interface PlanPlace {
  leg: number
  t: number
  station: number
  distance: number
  point: Vec2
}

/** The place on the plan's legs nearest a plan point (of two equally near, the earlier). Null for a route with no leg. */
export function placeOnPlan(plan: PlanRoute, p: Vec2): PlanPlace | null {
  let best: PlanPlace | null = null
  for (let i = 0; i + 1 < plan.corners.length; i++) {
    const a = plan.corners[i]
    const b = plan.corners[i + 1]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const len2 = dx * dx + dz * dz
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2)) : 0
    const point = { x: a.x + dx * t, z: a.z + dz * t }
    const distance = planApart(point, p)
    if (best && distance >= best.distance - 1e-9) continue
    best = { leg: i, t, station: plan.stations[i] + (plan.stations[i + 1] - plan.stations[i]) * t, distance, point }
  }
  return best
}

/** Which piece of a route (from `points[i]` to `points[i + 1]`) a point in space lies nearest to. */
export function pieceAt(points: readonly Vec3[], p: Vec3): number {
  let best = 0
  let bestD = Infinity
  for (let i = 0; i + 1 < points.length; i++) {
    const q = nearestOnPath([points[i], points[i + 1]], p)
    const d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z)
    if (d < bestD - 1e-9) {
      bestD = d
      best = i
    }
  }
  return best
}

/** True for the piece of a route that rises between two layers: it has no length on a sheet. */
export function isRise(points: readonly Vec3[], piece: number): boolean {
  const a = points[piece]
  const b = points[piece + 1]
  return !!a && !!b && planLength(a, b) < MIN_PLAN_LENGTH && Math.abs(a.y - b.y) > 1e-6
}

/** Where in `waypoints` a bend point made `station` along the route belongs, so they are still visited in order. */
export function insertIndexAt(points: readonly Vec3[], waypoints: readonly Vec2[] | undefined, station: number): number {
  if (!waypoints || waypoints.length === 0) return 0
  return waypointStations(points, waypoints).filter((s) => s <= station).length
}

/** How far along a route, on the plan, the place nearest a plan point lies. */
export function stationOf(points: readonly Vec3[], p: Vec2): number {
  return locate(points, p).station
}

/** The axis a leg of the plan runs along: 'x' for a level leg, 'z' for an upright one, null for any other. */
export function legAxis(a: Vec2, b: Vec2): 'x' | 'z' | null {
  const level = Math.abs(a.z - b.z) < 1e-6
  const upright = Math.abs(a.x - b.x) < 1e-6
  if (level === upright) return null
  return level ? 'x' : 'z'
}

/**
 * What a pull does to a leg of a right-angled route: it slides, it takes one bend point as a straight line
 * does (a leg that is neither level nor upright), or nothing (a first or last leg too short for its jog).
 */
export function pullOf(plan: PlanRoute, legIndex: number): 'slide' | 'bend' | 'none' {
  const a = plan.corners[legIndex]
  const b = plan.corners[legIndex + 1]
  if (!a || !b) return 'none'
  if (!legAxis(a, b)) return 'bend'
  const atAnEnd = legIndex === 0 || legIndex === plan.corners.length - 2
  return atAnEnd && planApart(a, b) < MIN_END_LEG ? 'none' : 'slide'
}

export interface SlidLeg {
  /** The connector's bend points with the leg where the pointer puts it. */
  waypoints: Vec2[]
  /** Where in `waypoints` the first of the leg's two corners is; the second follows it. */
  first: number
  /**
   * The bend points the connector has without the leg's two corners: every one it had but those that stood at
   * the corners of this leg (an earlier slide's). It is what is left when the leg is given back to the line; one
   * that lay in the middle of the leg, on its straight run, gives way to a slide and stays without one.
   */
  rest: Vec2[]
}

/**
 * Slides one leg of a right-angled route square to itself (rule A of the connectors' handling): the leg is
 * stored as its two corners. `legIndex` counts the legs of the plan (`planOf`), `to` is where the pointer puts
 * the leg: only its place across the leg counts.
 *
 * The bend points before the leg along the route stay, then come the leg's two corners, then those after it;
 * bend points that lay on the leg or at its corners give way to the two. A corner beside a shape (the leg is
 * the first or the last of the route) stands out from the shape by a quarter of the leg's length, at least
 * `minStub` and at most `stub`, so the connector still leaves square. A leg whose neighbour is a first or last
 * leg never comes nearer that shape than `minStub`: the slide stops there.
 *
 * Null where the leg is not slid: it is neither level nor upright, or a first or last leg under 42 units.
 */
export function slideLeg(
  points: readonly Vec3[],
  waypoints: readonly Vec2[] | undefined,
  legIndex: number,
  to: Vec2,
  metrics: SlideMetrics = SLIDE,
): SlidLeg | null {
  const plan = planOf(points)
  if (pullOf(plan, legIndex) !== 'slide') return null
  const { corners, stations } = plan
  const last = corners.length - 2
  const a = corners[legIndex]
  const b = corners[legIndex + 1]
  const along = legAxis(a, b)
  if (!along) return null
  const across = along === 'x' ? 'z' : 'x'
  const length = planApart(a, b)

  // Where the leg may stand: beside a shape's own leg it keeps the least stub from that shape.
  let lo = -Infinity
  let hi = Infinity
  const stop = (shape: Vec2, corner: Vec2): void => {
    // The neighbour runs from the shape to this leg, square to it: the leg stays that side of the shape.
    if (Math.abs(shape[along] - corner[along]) > 1e-6) return
    const side = Math.sign(corner[across] - shape[across])
    if (side > 0) lo = Math.max(lo, shape[across] + metrics.minStub)
    else if (side < 0) hi = Math.min(hi, shape[across] - metrics.minStub)
  }
  if (legIndex === 1) stop(corners[0], a)
  if (legIndex === last - 1) stop(corners[corners.length - 1], b)
  const place = lo <= hi ? Math.max(lo, Math.min(hi, to[across])) : a[across]

  const direction = Math.sign(b[along] - a[along])
  const jog = Math.max(metrics.minStub, Math.min(metrics.stub, length / 4))
  const first: Vec2 = { x: a.x, z: a.z }
  const second: Vec2 = { x: b.x, z: b.z }
  first[across] = place
  second[across] = place
  if (legIndex === 0) first[along] = a[along] + direction * jog
  if (legIndex === last) second[along] = b[along] - direction * jog

  const all = waypoints ?? []
  const at = waypointStations(points, all)
  const from = stations[legIndex]
  const until = stations[legIndex + 1]
  const copy = (w: Vec2): Vec2 => ({ x: w.x, z: w.z })
  const before = all.filter((_, i) => at[i] < from - 0.5).map(copy)
  const after = all.filter((_, i) => at[i] > until + 0.5).map(copy)
  const rest = all.filter((_, i) => Math.abs(at[i] - from) > 0.5 && Math.abs(at[i] - until) > 0.5).map(copy)
  return { waypoints: [...before, first, second, ...after], first: before.length, rest }
}

/* ----------------------------------------------- what lies on the line anyway */

/** True when every one of `places` lies within `reach` of a drawn line, measured on the plan. */
export function allOnLine(line: readonly Vec3[], places: readonly Vec2[], reach: number): boolean {
  if (line.length < 2) return false
  return places.every((p) => locate(line, p).distance <= reach)
}

/** True when two routes have every corner of the plan in the same place, within `tolerance` units. */
export function sameCorners(a: readonly Vec3[], b: readonly Vec3[], tolerance = 0.5): boolean {
  const p = planOf(a).corners
  const q = planOf(b).corners
  return p.length === q.length && p.every((corner, i) => planApart(corner, q[i]) <= tolerance)
}

/* ------------------------------------------------------- doubling back */

/**
 * The places where a route turns back on itself, in the order the route runs (see `doublingsBack`): the pure
 * rule's question (`loopPlaces`, geometry/loops.ts) with the router's stub as its reach.
 */
export function doublingPlaces(points: readonly Vec3[], reach: number = SLIDE.stub): Vec2[] {
  return loopPlaces(points, reach)
}

/**
 * How many times a route turns back on itself (rule D): a leg that runs against the one before it, or two
 * legs that run against each other with no more than `reach` (the router's stub, 28 units) between them.
 */
export function doublingsBack(points: readonly Vec3[], reach: number = SLIDE.stub): number {
  return doublingPlaces(points, reach).length
}
