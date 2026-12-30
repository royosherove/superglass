/**
 * A RING WITH HOLES, CUT INTO TRIANGLES: each hole is joined to the ring by a cut there and back, and then the corners
 * are clipped off one by one.
 *
 * Wherever the cuts lie, triangles that all turn the way the ring does cover it once and nothing beside it. So the only
 * sign of a cut that was laid wrong is a triangle that turns the other way, and an outline with one is joined again WITH
 * CARE: a cut then sets out from its corners on the painted side, and touches nothing on its way. It is cut the first
 * way first since that is quicker, and so that what stood right stays as it was.
 */
import { ringArea } from '../art/flatten'
import type { Point, Region } from '../art/flatten'
import { crosses, turnOf } from './crossing'

export type Corner = [Point, Point, Point]

/** Counts points that are gone through; false once the steps are drawn. */
export type Hold = (points: number) => boolean
/** What sorting a point by how far it lies costs, holding a stretch against a cut, and asking a wall, beside holding a point against a corner. */
const SORTED = 20
const CROSSING = 2
const WALL_ASKED = 4

/** The share of an outline that may turn the wrong way: a rounded number's. */
const FOLDED = 0.0005

/** `sound`: the triangles all turn the way the ring does, and so are the outline and nothing beside it. */
export interface Cut {
  triangles: Corner[]
  sound: boolean
}

/** Cuts a ring with holes into triangles. Stops where `hold` says that the steps are drawn. */
export function triangulate({ outer, holes }: Region, hold: Hold): Cut {
  const first = clipped(joined(outer, holes, hold), hold)
  if (first.sound || holes.length === 0) return first
  const again = clipped(joinedWithCare(outer, holes, hold), hold)
  return again.sound ? again : first
}

/** A ring running the given way round (positive: the way `ringArea` counts as positive). */
function running(ring: readonly Point[], positive: boolean): Point[] {
  return ringArea(ring) > 0 === positive ? [...ring] : [...ring].reverse()
}

/** The corner of a hole that lies furthest right. */
const rightmost = (hole: readonly Point[]): number => hole.reduce((best, p, i) => (p.x > hole[best].x ? i : best), 0)

/** The holes from the right to the left, by their corners furthest right. */
const byReach = <Ring extends readonly Point[]>(holes: readonly Ring[]): Ring[] => [...holes].sort((a, b) => b[rightmost(b)].x - a[rightmost(a)].x)

/** The corners of a ring by how far they lie from a point, the nearest first. */
const nearestFirst = (ring: readonly Point[], from: Point): Array<{ i: number; far: number }> =>
  ring.map((p, i) => ({ i, far: Math.hypot(p.x - from.x, p.y - from.y) })).sort((a, b) => a.far - b.far)

/**
 * The outer ring with every hole joined to it by a cut there and back, so that what is left is one ring with no
 * hole: a hole is joined at its corner furthest right to the nearest corner of the ring that it can see. No further
 * hole is joined once `hold` says that the steps are drawn.
 */
function joined(outer: readonly Point[], holes: ReadonlyArray<readonly Point[]>, hold: Hold): Point[] {
  let ring = running(outer, true)
  for (const hole of byReach(holes)) {
    const cut = running(hole, false)
    const start = rightmost(cut)
    const from = cut[start]
    const walls = [ring, ...holes]
    const sees = (to: Point): boolean =>
      !walls.some((wall) => !hold(WALL_ASKED + wall.length * CROSSING) || wall.some((p, i) => crosses(from, to, p, wall[(i + 1) % wall.length])))
    if (!hold(ring.length * SORTED)) return ring
    const nearest = nearestFirst(ring, from)
    const to = (nearest.find((candidate) => sees(ring[candidate.i])) ?? nearest[0]).i
    ring = [...ring.slice(0, to + 1), ...cut.slice(start), ...cut.slice(0, start + 1), ...ring.slice(to)]
  }
  return ring
}

const same = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y

/** Whether the way from corner `i` of a ring to a point sets out on the side that is painted: the left, as the ring runs. */
function setsOut(ring: readonly Point[], i: number, to: Point): boolean {
  const n = ring.length
  const at = ring[i]
  const before = ring[(i + n - 1) % n]
  const after = ring[(i + 1) % n]
  const [comes, goes] = [turnOf(before, at, to) > 0, turnOf(at, after, to) > 0]
  return turnOf(before, at, after) > 0 ? comes && goes : comes || goes
}

/** Whether a point lies on the stretch between two others, away from both. */
function between(a: Point, b: Point, p: Point): boolean {
  if (same(p, a) || same(p, b)) return false
  const [x, y] = [b.x - a.x, b.y - a.y]
  const along = (p.x - a.x) * x + (p.y - a.y) * y
  const long = x * x + y * y
  return along > 0 && along < long && Math.abs(turnOf(a, b, p)) <= NEAR_THE_CUT * long
}
/** How near a corner lies to a cut to be on it, as a share of the cut. */
const NEAR_THE_CUT = 1e-9

/** Whether two rings that meet in a corner lie beside each other there: each where the other leaves the outline painted. */
function beside(ring: readonly Point[], i: number, hole: readonly Point[], start: number): boolean {
  const ends = (of: readonly Point[], at: number): Point[] => [of[(at + of.length - 1) % of.length], of[(at + 1) % of.length]]
  return ends(hole, start).some((p) => setsOut(ring, i, p)) && ends(ring, i).some((p) => setsOut(hole, start, p))
}

/**
 * The outer ring with every hole joined to it, each by a cut that runs where the outline is painted: it crosses no wall
 * and no other cut, and meets no corner on its way. A hole that touches the ring at a corner is joined there with no cut
 * at all. Several corners of a ring may lie in one place, where it touches itself: the one whose painted side the cut
 * sets out on is taken.
 */
function joinedWithCare(outer: readonly Point[], holes: ReadonlyArray<readonly Point[]>, hold: Hold): Point[] {
  const apart = (ring: Point[]): Point[] => ring.filter((p, i) => !same(p, ring[(i + 1) % ring.length]))
  const open = holes.map((hole) => apart(running(hole, false))).filter((hole) => hole.length > 2)
  const walls = [apart(running(outer, true)), ...open]
  const points = walls.reduce((sum, wall) => sum + wall.length, 0)
  let ring = walls[0]
  const clear = (from: Point, to: Point): boolean => {
    if (!hold(walls.length * WALL_ASKED + (points + ring.length) * CROSSING)) return false
    return ![ring, ...walls].some((wall) => wall.some((p, i) => crosses(from, to, p, wall[(i + 1) % wall.length]) || between(from, to, p)))
  }
  for (const hole of byReach(open)) {
    const from = hole[rightmost(hole)]
    const starts = hole.flatMap((p, i) => (same(p, from) ? [i] : []))
    if (!hold(ring.length * (SORTED + starts.length))) return ring
    const nearest = nearestFirst(ring, from)
    const fits = (i: number, start: number): boolean =>
      same(ring[i], from) ? beside(ring, i, hole, start) : setsOut(ring, i, from) && setsOut(hole, start, ring[i]) && clear(from, ring[i])
    const [to, start] = nearest.flatMap(({ i }) => starts.map((at) => [i, at])).find(([i, at]) => fits(i, at)) ?? [nearest[0].i, starts[0]]
    const around = [...hole.slice(start + 1), ...hole.slice(0, start)]
    const [out, back] = same(from, ring[to]) ? [[], [from]] : [[from], [from, ring[to]]]
    ring = [...ring.slice(0, to + 1), ...out, ...around, ...back, ...ring.slice(to + 1)]
  }
  return ring
}

/** How near a corner lies to the cut of an ear to be on it, as a share of the ear. */
const ON_THE_CUT = 1e-6

/** Cuts a ring into triangles by clipping ears: corners that stick out and hold no other corner. Stops where `hold` says that the steps are drawn. */
function clipped(ring: Point[], hold: Hold): Cut {
  const triangles: Corner[] = []
  const most = Math.abs(ringArea(ring)) * 2 * FOLDED
  let folded = 0
  const lay = (a: Point, b: Point, c: Point): void => {
    triangles.push([a, b, c])
    folded += Math.max(0, -turnOf(a, b, c))
  }
  while (ring.length > 3) {
    let ear = -1
    // An ear with a corner on its cut would pinch the ring there: it is taken only where there is no other.
    for (const near of [ON_THE_CUT, 0]) {
      for (let i = 0; i < ring.length && ear < 0; i++) {
        const [a, b, c] = [ring[(i + ring.length - 1) % ring.length], ring[i], ring[(i + 1) % ring.length]]
        const whole = turnOf(a, b, c)
        if (whole <= 0) continue
        const within = ring.findIndex((p) => p !== a && p !== b && p !== c && turnOf(a, b, p) > 0 && turnOf(b, c, p) > 0 && turnOf(c, a, p) > -near * whole)
        if (!hold(within < 0 ? ring.length : within)) return { triangles, sound: true }
        if (within < 0) ear = i
      }
    }
    // The corners that were asked for their turn, and the ring that closes up behind the one that is cut.
    if (!hold(ring.length)) return { triangles, sound: true }
    // A ring that folds on itself has no clean ear: the first corner is cut anyway, so the walk always ends.
    if (ear < 0) ear = 0
    lay(ring[(ear + ring.length - 1) % ring.length], ring[ear], ring[(ear + 1) % ring.length])
    ring.splice(ear, 1)
  }
  if (ring.length === 3) lay(ring[0], ring[1], ring[2])
  return { triangles, sound: folded <= most }
}
