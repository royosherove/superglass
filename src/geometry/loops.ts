import type { Vec2, Vec3 } from '../model/types'

/**
 * Rule D of the connectors' handling, its pure half: where a route turns back on itself, and which bend points
 * a right-angled connector keeps so that it does not. No router is asked here. Whoever asks hands in the
 * question "where does the line turn back with these bend points" of its own router: the document's
 * (ui/connectors/handling/loops.ts), and the route of a carried end (routing.ts, `routeToPoint`). So a
 * connector whose end is carried is drawn with the bend points it will have when it lands. A moved END has a
 * question of its own (`movedEndLoopPlaces`).
 */

/* ---------------------------------------------------------------- the plan */

/**
 * A route as the plan shows it. Its legs are the runs a person sees from above: points of the route nearer
 * than a unit on the plan count as one (the foot and the head of the rise between two layers), and a point in
 * the middle of a straight run is no corner (the foot of a rise stands in the middle of one).
 */
export interface PlanRoute {
  corners: Vec2[]
  /** How far along the route, measured on the plan, each corner lies. */
  stations: number[]
}

/** Points of a route nearer than this on the plan are one place. */
const SAME_PLACE = 1
/**
 * For the question whether a line turns back on itself a place is this fine: the router draws a line out to a
 * bend point and straight back a lane's breadth beside itself (0.01 to 0.14 units in the examples), a spur
 * that a plan read to the unit takes for one leg. The foot and the head of a rise are still one place.
 */
const SAME_PLACE_FINE = 0.001

/** How far apart two points are on the plan. */
export function planApart(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.z - a.z)
}

/** True when `b` lies in the middle of a straight run from `a` to `c`. */
function straightOn(a: Vec2, b: Vec2, c: Vec2): boolean {
  const ux = b.x - a.x
  const uz = b.z - a.z
  const vx = c.x - b.x
  const vz = c.z - b.z
  return Math.abs(ux * vz - uz * vx) <= 1e-6 * (Math.hypot(ux, uz) * Math.hypot(vx, vz) + 1) && ux * vx + uz * vz > 0
}

/**
 * The corners of a route on the plan, with how far along the route each lies. `samePlace`: how near two points
 * of the route count as one place (a unit, for everything a person handles).
 */
export function planOf(points: readonly Vec3[], samePlace: number = SAME_PLACE): PlanRoute {
  const kept: Array<{ x: number; z: number; station: number }> = []
  let station = 0
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    if (i > 0) station += planApart(points[i - 1], p)
    const last = kept[kept.length - 1]
    if (last && planApart(last, p) < samePlace) {
      // The route ends where its last point is, however near the corner before it.
      if (i === points.length - 1 && kept.length > 1) kept[kept.length - 1] = { x: p.x, z: p.z, station }
      continue
    }
    kept.push({ x: p.x, z: p.z, station })
  }
  const out: typeof kept = []
  for (const p of kept) {
    while (out.length >= 2 && straightOn(out[out.length - 2], out[out.length - 1], p)) out.pop()
    out.push(p)
  }
  return { corners: out.map((p) => ({ x: p.x, z: p.z })), stations: out.map((p) => p.station) }
}

/* ------------------------------------------------------- doubling back */

/** A place where a route turns back on itself. */
interface TurnBack {
  place: Vec2
  /** True for a turn back no wider than the reach: a loop for every line, whatever it passes. */
  narrow: boolean
  /** The corner where the line begins to turn back, and the leg it runs on from there: what a turn back is known again by. */
  corner: Vec2
  onward: Vec2
}

/** True when the leg from `a` to `b` passes `p`: `p` lies less than a unit from the leg, its two corners included. */
function passes(a: Vec2, b: Vec2, p: Vec2): boolean {
  const ux = b.x - a.x
  const uz = b.z - a.z
  const length2 = ux * ux + uz * uz
  const t = length2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * ux + (p.z - a.z) * uz) / length2)) : 0
  return planApart(p, { x: a.x + ux * t, z: a.z + uz * t }) < SAME_PLACE
}

/**
 * Where a route turns back on itself, in the order the route runs. Two legs that run against each other with
 * a leg longer than `reach` between them are a turn back only where that leg passes one of `bends`: the bend
 * point the line runs out to and comes back from, which is then its place.
 */
function turnBacks(points: readonly Vec3[], reach: number, bends: readonly Vec2[]): TurnBack[] {
  const { corners } = planOf(points, SAME_PLACE_FINE)
  const turns: TurnBack[] = []
  const leg = (i: number): Vec2 => ({ x: corners[i + 1].x - corners[i].x, z: corners[i + 1].z - corners[i].z })
  const against = (i: number, j: number): boolean => {
    const u = leg(i)
    const v = leg(j)
    return Math.abs(u.x * v.z - u.z * v.x) <= 1e-6 * (Math.hypot(u.x, u.z) * Math.hypot(v.x, v.z) + 1) && u.x * v.x + u.z * v.z < 0
  }
  for (let i = 0; i + 2 < corners.length; i++) {
    const corner = corners[i + 1]
    const onward = leg(i + 1)
    // A leg that runs against the one before it: the corner where it turns.
    if (against(i, i + 1)) turns.push({ place: { ...corner }, narrow: true, corner, onward })
    else if (i + 3 < corners.length && against(i, i + 2)) {
      const far = corners[i + 2]
      // Two legs that run against each other with a short leg between them: the middle of that leg.
      if (planApart(corner, far) <= reach) turns.push({ place: { x: (corner.x + far.x) / 2, z: (corner.z + far.z) / 2 }, narrow: true, corner, onward })
      else {
        const passed = bends.find((bend) => passes(corner, far, bend))
        if (passed) turns.push({ place: { x: passed.x, z: passed.z }, narrow: false, corner, onward })
      }
    }
  }
  return turns
}

/**
 * The places where a route turns back on itself, in the order the route runs: a leg that runs against the one
 * before it, or two legs that run against each other with no more than `reach` between them (the router's
 * stub, for everything a person handles). Asked of the route as the router gives it, before corners nearer
 * than a unit are taken for one: a turn back less than a unit wide is a turn back too.
 */
export function loopPlaces(points: readonly Vec3[], reach: number): Vec2[] {
  return turnBacks(points, reach, []).map((turn) => turn.place)
}

/** A line as the router draws it with the bend points it is handed. */
export interface BentLine {
  points: readonly Vec3[]
  bends: readonly Vec2[]
}

/**
 * Rule D's question for a connector whose END has been moved: where the line turns back on itself
 * now and did not before the move (`was`). A moved end takes the short way, as on a whiteboard, so for it a
 * turn back is ALSO two legs that run against each other with a leg of any length between them, where that leg
 * passes a bend point the line still has: the line runs out to that bend point and comes back on a second
 * track, which a person would undo by hand. The router's own turn into a side passes no bend point and is none.
 *
 * What the line had before the move it keeps, turn by turn: a turn back that begins at the corner it began at
 * and runs on the way it ran is not said again, so a hump a person drew stays. It is said where the move has
 * squeezed a wide turn to `reach` or less: that is a loop by rule D's count for every line, and the line had
 * none there. And none is allowed by their number, so a turn the move took away makes no room for a new one.
 */
export function movedEndLoopPlaces(now: BentLine, was: BentLine, reach: number): Vec2[] {
  const had = turnBacks(was.points, reach, was.bends)
  const hadAlready = (turn: TurnBack): boolean =>
    had.some(
      (old) =>
        planApart(old.corner, turn.corner) < SAME_PLACE &&
        old.onward.x * turn.onward.x + old.onward.z * turn.onward.z > 0 &&
        (old.narrow || !turn.narrow),
    )
  return turnBacks(now.points, reach, now.bends)
    .filter((turn) => !hadAlready(turn))
    .map((turn) => turn.place)
}

/* ------------------------------------------------- the bend points that stay */

/** Where the line turns back on itself with these bend points, the first such place first: asked of whoever routes it. */
export type LoopsWith = (waypoints: readonly Vec2[]) => Vec2[]

/**
 * The bend points a right-angled connector keeps so that its route turns back on itself no more often than
 * `allowed`: while it does and a bend point is left, the bend point nearest on the plan to the first such place
 * goes, as long as its going lowers the count.
 *
 * Where its going does not lower the count, the asking looks further before it ends: the next nearest goes
 * too, and so on, and all of them are given up together once the count is lower (the first corner of a slid
 * leg beside a shape that moved leaves a hairpin by itself, as it does when it is removed by hand: only with
 * the second gone too does the line stop looping). On the way the count may stand still or rise: with the leg
 * slid past its shape's own side, the nearer corner's going makes two loops of one, and both corners' going
 * none. Where the count never gets lower, every bend point of that try stays and the asking ends.
 *
 * `allowed` is the count before the gesture, so a route that looped already keeps what it had: nothing a
 * person drew in an old file is tidied behind their back.
 *
 * `from` names the end of the connector whose shape, or which itself, has just moved: the bend points then go
 * in the order the route passes them from that end, the one beside it first, and not by their distance from
 * the loop. The corner that stayed behind is the one beside what moved, while the first place the count finds
 * may be far down the line (the reference's Kill switch moved 60 units: the hook beside it is 44 units wide,
 * more than the count's 28, and the first place counted is an 8-unit step 700 units away, whose bend point
 * went while the corner beside the shape stayed).
 */
export function keptWithoutLoops(waypoints: readonly Vec2[], loopsWith: LoopsWith, allowed: number, from?: 'source' | 'target'): Vec2[] {
  let left = waypoints.map((w) => ({ x: w.x, z: w.z }))
  let places = loopsWith(left)
  while (places.length > allowed && left.length > 0) {
    // One try: bend points go, nearest to the first loop first, until the line loops less often than now.
    let fewer = left
    let then = places
    while (then.length >= places.length && fewer.length > 0) {
      const at = then[0]
      let nearest = from === 'target' ? fewer.length - 1 : 0
      for (let i = 1; !from && i < fewer.length; i++) {
        if (planApart(fewer[i], at) < planApart(fewer[nearest], at)) nearest = i
      }
      fewer = fewer.filter((_, i) => i !== nearest)
      then = loopsWith(fewer)
    }
    if (then.length >= places.length) break
    left = fewer
    places = then
  }
  return left
}

/**
 * `keptWithoutLoops` where an end of the connector, or the shape at it, has just moved (`moved`): the bend
 * points beside it go first, since the corner that stayed behind is there; only where none of them lowers the
 * count is the one nearest the loop asked, as after a removal.
 */
export function keptBesideMoved(waypoints: readonly Vec2[], loopsWith: LoopsWith, allowed: number, moved: 'source' | 'target'): Vec2[] {
  const beside = keptWithoutLoops(waypoints, loopsWith, allowed, moved)
  return beside.length < waypoints.length ? beside : keptWithoutLoops(waypoints, loopsWith, allowed)
}
