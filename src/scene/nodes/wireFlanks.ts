import type { Vec2 } from '../../model/types'

/**
 * The two side lines of a round shape in the 3D view: where they stand for an eye, and when they are stood
 * anew. A round body has no corner for an upright, so its wire is tied from the line round its top to its foot
 * where the eye sees its edge: at the two places of its outline that lie furthest across the sight, one on
 * each side. Plain numbers in the frame that the wire lies in; no object of the renderer.
 */

/** The two places of a shape's outline where its side lines stand: the one furthest to the right of the sight, then the one furthest to its left. */
export type Flanks = readonly [Vec2, Vec2]

/** What the wire of a round shape says of its two side lines, which are its last pieces. */
export interface WireFlanks {
  /** The outline that the lines stand on, as seen from above. */
  ring: readonly Vec2[]
  /** Where the pieces of the wire hold the two lines: at the places of the sight from the south. */
  home: Flanks
  /** How many numbers of the wire each of the two lines is. */
  each: number
}

/** The sight that stands in for one that is none (an eye straight above, a number that is not finite): from the south. */
export const SIGHT_FROM_SOUTH: Vec2 = { x: 0, z: -1 }

/** How far inside the edge that the eye sees a side line may stand at the most, across the sight: a quarter of the reach of the pen. */
const INSIDE_MOST = 1

/** The share of its width that a side line may stand off its place before it is stood anew. */
export const FLANK_SLACK = 0.25

/** How far a piece of the ring leans off the line of the sight: nought along it, a quarter turn square to it. */
function lean(from: Vec2, to: Vec2, sight: Vec2): number {
  const x = to.x - from.x
  const z = to.z - from.z
  return Math.atan2(Math.abs(x * sight.z - z * sight.x), Math.abs(x * sight.x + z * sight.z))
}

/** The place that lies `far` from a point of the ring toward another, but no further than keeps it within `INSIDE_MOST` of the edge when the piece leans so. */
function toward(from: Vec2, to: Vec2, far: number, leans: number): Vec2 {
  const length = Math.hypot(to.x - from.x, to.z - from.z)
  if (length === 0) return from
  const share = Math.min(far, INSIDE_MOST / Math.sin(leans)) / length
  return { x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share }
}

/**
 * The place on the ring furthest to one side of a sight. The point of the ring that lies furthest is where the
 * edge is; the place goes from the middle of the piece before that point to the middle of the piece after it by
 * the share of the turn between the two, so that it never steps from point to point as the sight turns. Along
 * a long straight side it stays within `INSIDE_MOST` of the edge: it slides from one end to the other while the
 * side lies along the sight.
 */
function furthest(ring: readonly Vec2[], sight: Vec2, side: 1 | -1): Vec2 {
  let at = 0
  let most = Number.NEGATIVE_INFINITY
  for (let point = 0; point < ring.length; point++) {
    const across = side * (ring[point].z * sight.x - ring[point].x * sight.z)
    if (across > most) {
      most = across
      at = point
    }
  }
  const here = ring[at]
  const before = ring[(at + ring.length - 1) % ring.length]
  const after = ring[(at + 1) % ring.length]
  const leansBefore = lean(before, here, sight)
  const leansAfter = lean(here, after, sight)
  const turn = leansBefore + leansAfter
  const share = turn > 0 ? leansBefore / turn : 0.5
  if (share < 0.5) return toward(here, before, (Math.hypot(here.x - before.x, here.z - before.z) / 2) * (1 - share * 2), leansBefore)
  return toward(here, after, (Math.hypot(after.x - here.x, after.z - here.z) / 2) * (share * 2 - 1), leansAfter)
}

/**
 * Where the two side lines of a round shape stand for a direction of sight on the ground: the two places on
 * its outline that lie furthest across that direction, each on the ring itself. The direction need not be of
 * length one. One of no length, or with a number that is not finite, is the sight from the south.
 */
export function flankPlaces(ring: readonly Vec2[], sight: Vec2): Flanks {
  const length = Math.hypot(sight.x, sight.z)
  const unit = length > 0 && Number.isFinite(length) ? { x: sight.x / length, z: sight.z / length } : SIGHT_FROM_SOUTH
  return [furthest(ring, unit, 1), furthest(ring, unit, -1)]
}

/** A direction of the world as the ground of a frame has it: `frame` brings that frame into the world, 16 numbers by columns. */
function onGroundOf(frame: ArrayLike<number>, x: number, y: number, z: number): Vec2 {
  const east = frame[0] * frame[0] + frame[1] * frame[1] + frame[2] * frame[2]
  const south = frame[8] * frame[8] + frame[9] * frame[9] + frame[10] * frame[10]
  return { x: (x * frame[0] + y * frame[1] + z * frame[2]) / east, z: (x * frame[8] + y * frame[9] + z * frame[10]) / south }
}

/**
 * The direction of sight on the ground of the frame that a wire lies in, for the camera that draws it: through
 * a lens the line from the eye to the middle of the frame, by a parallel camera the way the camera looks. Both
 * matrices bring their frame into the world, 16 numbers by columns.
 */
export function sightOf(frame: ArrayLike<number>, camera: ArrayLike<number>, lens: boolean): Vec2 {
  if (lens) return onGroundOf(frame, frame[12] - camera[12], frame[13] - camera[13], frame[14] - camera[14])
  return onGroundOf(frame, -camera[8], -camera[9], -camera[10])
}

/** Whether side lines that stand at `stood` are stood anew for `places`: one of them would move further than the slack of a line so wide. */
export function flanksMoved(stood: Flanks, places: Flanks, lineWidth: number): boolean {
  const slack = FLANK_SLACK * lineWidth
  return stood.some((was, side) => !(Math.hypot(places[side].x - was.x, places[side].z - was.z) <= slack))
}

/**
 * Stands the two side lines of a wire at `places`: writes where on the ground each of their points lies into
 * `out`, which holds the numbers of every piece of the wire (x y z a point). The form of a line is what
 * `pieces` holds of it, moved from its home; its heights stay. Answers how many numbers it wrote.
 */
export function standFlanks(pieces: readonly number[], flanks: WireFlanks, places: Flanks, out: { [at: number]: number }): number {
  const first = pieces.length - flanks.each * 2
  for (let side = 0; side < 2; side++) {
    const byX = places[side].x - flanks.home[side].x
    const byZ = places[side].z - flanks.home[side].z
    const from = first + side * flanks.each
    for (let at = from; at < from + flanks.each; at += 3) {
      out[at] = pieces[at] + byX
      out[at + 2] = pieces[at + 2] + byZ
    }
  }
  return (flanks.each * 4) / 3
}
