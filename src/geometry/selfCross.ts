import type { Rect2 } from '../model/geometry'
import type { Vec3 } from '../model/types'

/**
 * What ONE route does to itself, seen from straight above, read from its corner points: how often it cuts or
 * meets itself, how often it turns back along an axis, whether it runs round a shape, how long it is. Pure: the
 * check of the drawing asks it (`src/api/check.ts`), and nothing is routed here. How often SEVERAL connectors
 * cross is counted from the same legs (`src/api/connectorCrossings.ts`).
 */

/** One leg of a route on the plan: from one corner point to the next. */
export interface PlanLeg {
  ax: number
  az: number
  bx: number
  bz: number
}

/** A stretch shorter than this on the plan is no leg: the riser between two layers, a corner met twice. */
const SHORTEST = 1

/** The legs of a route on the plan, from its corner points. */
export function planLegs(points: readonly Vec3[]): PlanLeg[] {
  const legs: PlanLeg[] = []
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    if (Math.hypot(b.x - a.x, b.z - a.z) >= SHORTEST) legs.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z })
  }
  return legs
}

/** Which side of the line through a leg a point lies on: 1, -1, or 0 for a point on the line. */
function sideOf(leg: PlanLeg, x: number, z: number): number {
  return Math.sign((leg.bx - leg.ax) * (z - leg.az) - (leg.bz - leg.az) * (x - leg.ax))
}

/** True when two legs cut each other: each has its two ends on different sides of the other. */
export function legsCut(p: PlanLeg, q: PlanLeg): boolean {
  return sideOf(p, q.ax, q.az) * sideOf(p, q.bx, q.bz) < 0 && sideOf(q, p.ax, p.az) * sideOf(q, p.bx, p.bz) < 0
}

/** A point nearer to a leg than this lies on it: less than the width a line is drawn at. */
const ON_LEG = 0.5

/** True when a point lies on a leg between its two ends, and at neither. */
function within(leg: PlanLeg, x: number, z: number): boolean {
  const dx = leg.bx - leg.ax
  const dz = leg.bz - leg.az
  const length = Math.hypot(dx, dz)
  const along = ((x - leg.ax) * dx + (z - leg.az) * dz) / length
  const off = Math.abs((x - leg.ax) * dz - (z - leg.az) * dx) / length
  return off < ON_LEG && along > ON_LEG && along < length - ON_LEG
}

/**
 * True when two legs meet without cutting through: one ends on the other (a ring that closes on the line), or
 * they run along one line over a stretch (the middle answers for two legs that lie on each other end to end).
 * Two legs that only meet end to end do not.
 */
function legsMeet(p: PlanLeg, q: PlanLeg): boolean {
  const on = (leg: PlanLeg, other: PlanLeg): boolean =>
    within(leg, other.ax, other.az) || within(leg, other.bx, other.bz) || within(leg, (other.ax + other.bx) / 2, (other.az + other.bz) / 2)
  return on(p, q) || on(q, p)
}

/** How often a route cuts or meets itself: the pairs of its legs, not neighbours, that cut each other, end on each other or run along each other. */
export function selfCrossings(points: readonly Vec3[]): number {
  const legs = planLegs(points)
  let cuts = 0
  for (let i = 0; i < legs.length; i++) for (let j = i + 2; j < legs.length; j++) if (legsCut(legs[i], legs[j]) || legsMeet(legs[i], legs[j])) cuts++
  return cuts
}

/**
 * True when a route runs past a rectangle on two opposite sides, with a leg on each that spans it: the
 * rectangle stands inside a ring of the route.
 */
export function runsRound(points: readonly Vec3[], rect: Rect2): boolean {
  const legs = planLegs(points)
  const spans = (from: number, to: number, least: number, most: number): boolean => Math.min(from, to) <= least && Math.max(from, to) >= most
  const flat = legs.filter((leg) => Math.abs(leg.bz - leg.az) < ON_LEG && spans(leg.ax, leg.bx, rect.minX, rect.maxX))
  const upright = legs.filter((leg) => Math.abs(leg.bx - leg.ax) < ON_LEG && spans(leg.az, leg.bz, rect.minZ, rect.maxZ))
  return (flat.some((leg) => leg.az < rect.minZ) && flat.some((leg) => leg.az > rect.maxZ)) || (upright.some((leg) => leg.ax < rect.minX) && upright.some((leg) => leg.ax > rect.maxX))
}

/**
 * How often a route turns back along one axis, the more of the two: east then west is once (a U, ordinary),
 * east, west and east again is twice, whatever lies between. A leg that does not move along the axis is passed over.
 */
export function turnsBack(points: readonly Vec3[]): number {
  const legs = planLegs(points)
  const along = (way: (leg: PlanLeg) => number): number => {
    const ways = legs.map((leg) => Math.sign(Math.abs(way(leg)) > 1e-6 ? way(leg) : 0)).filter((sign) => sign !== 0)
    let turns = 0
    for (let i = 1; i < ways.length; i++) if (ways[i] !== ways[i - 1]) turns++
    return turns
  }
  return Math.max(along((leg) => leg.bx - leg.ax), along((leg) => leg.bz - leg.az))
}

/** How long a route is on the plan, corner to corner. */
export function planLength(points: readonly Vec3[]): number {
  let length = 0
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z)
  return length
}

/** The corner points a route turns at: where the leg before and the leg after do not run on one line. A point met twice is one. */
export function turningCorners(points: readonly Vec3[]): Vec3[] {
  const apart = points.filter((point, i) => i === 0 || Math.hypot(point.x - points[i - 1].x, point.z - points[i - 1].z) >= SHORTEST)
  return apart.filter((b, i) => {
    if (i === 0 || i === apart.length - 1) return false
    const a = apart[i - 1]
    const c = apart[i + 1]
    return Math.abs((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x)) > 1e-6
  })
}
