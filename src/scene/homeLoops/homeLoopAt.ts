import { underArchAt } from '../../geometry/homeLoopArch'
import type { HomeLoopTrip } from '../../model/homeLoop'
import type { ID, Vec3 } from '../../model/types'
import type { Ray3 } from '../interaction/pick'
import { piecesOfHalf } from './drawn'
import type { ArchedWayBack } from './drawn'
import { standingTrip, tripAtPlace } from './labelPlace'
import { PIECE_NUMBERS } from './sheaves'
import type { HomeLoopSheaves, LoopSheaf, TravelledLoop } from './sheaves'

/** A drawn loop under the pointer: its id, the straight piece of its line or of its dashed line that passes nearest, as it is drawn, and the trip that the piece is of. */
export interface HomeLoopFound {
  id: ID
  piece: [Vec3, Vec3]
  trip: HomeLoopTrip
}

/** The pointer's line of sight, and how far from a line the pointer still is on that line at a place, in world units. */
export interface LineOfSight {
  ray: Ray3
  reach: (at: Vec3) => number
}

/** Two gaps that differ by less than this are even: the arrays hold a place to about seven digits. */
const EVEN = 1e-3
/** Under this a length is none. */
const TINY = 1e-9

const within = (share: number): number => Math.max(0, Math.min(1, share))

/** Places that are written over for every loop: a loop that is passed by makes no object. */
const spot: Vec3 = { x: 0, y: 0, z: 0 }
const foot: Vec3 = { x: 0, y: 0, z: 0 }
const otherFoot: Vec3 = { x: 0, y: 0, z: 0 }
const unread: Vec3 = { x: 0, y: 0, z: 0 }

/**
 * How far a place is, seen from above, from the straight line between the two feet of an arch that stands
 * upright. Further than any place where the loop has no such arch: it lies flat, or its arch winds round its pair
 * over its ring.
 */
function offUprightArch(laid: TravelledLoop['laid'], arch: ArchedWayBack | undefined, x: number, z: number): number {
  if (!arch || arch.outside.winds) return Infinity
  underArchAt(laid, arch.outside, arch.outside.from, foot, unread)
  underArchAt(laid, arch.outside, arch.outside.to, otherFoot, unread)
  const runX = otherFoot.x - foot.x
  const runZ = otherFoot.z - foot.z
  const length = runX * runX + runZ * runZ
  const share = length > TINY ? within(((x - foot.x) * runX + (z - foot.z) * runZ) / length) : 0
  return Math.hypot(x - foot.x - runX * share, z - foot.z - runZ * share)
}

/**
 * Whether the line of sight passes the whole loop by, further than its reach, by one sum. Seen from above the
 * drawn line is straight pieces inside the ring of the loop, at most `sag` off it (its dashed curve on the floor
 * too), and, where one of its trips stands up as an upright arch, on the straight line between the two feet of the
 * arch; all of it between the height of
 * its floor and its top. Seen from above, what of the line of sight runs between those two heights is a stretch,
 * a point where the sight is straight down: its middle is held against the ring on the ring's own axes, which
 * never measures more than how far the middle is from the ring, and against the line between the feet. A place
 * of the drawn line within the reach of the sight is, at its own height, no further from the sight than the
 * reach over the slope of the sight. Where the sight runs level the sum is no number, and the loop is not passed
 * by. Neither is a loop with a trip that is turning between the floor and its arch while the view switches: its
 * line is then neither on the ring nor on the line between the feet, and its pieces are asked as they are drawn.
 * Nor is a loop that passes more shapes than its two: its line is bent off its ellipse to them.
 */
function passesBy({ laid, height, top, arch }: TravelledLoop, { ray, reach }: LineOfSight): boolean {
  if (arch?.rising || laid.bend) return false
  const { origin, direction } = ray
  const low = (height - origin.y) / direction.y
  const high = (top - origin.y) / direction.y
  const middle = (low + high) / 2
  // A pixel is worth most where the sight is furthest from the eye.
  const furthest = Math.max(low, high)
  spot.x = origin.x + direction.x * furthest
  spot.y = origin.y + direction.y * furthest
  spot.z = origin.z + direction.z * furthest
  const stretch = (Math.abs(high - low) / 2) * Math.hypot(direction.x, direction.z)
  const x = origin.x + direction.x * middle
  const z = origin.z + direction.z * middle
  const along = ((x - laid.centre.x) * laid.along.x + (z - laid.centre.z) * laid.along.z) / laid.rx
  const across = ((x - laid.centre.x) * laid.across.x + (z - laid.centre.z) * laid.across.z) / laid.ry
  const sag = Math.max(laid.rx, laid.ry) * (1 - Math.cos(Math.PI / (2 * piecesOfHalf(laid))))
  const offRing = Math.abs(Math.hypot(along, across) - 1) * Math.min(laid.rx, laid.ry)
  return Math.min(offRing, offUprightArch(laid, arch, x, z)) > (reach(spot) + sag) / Math.abs(direction.y) + stretch
}

/** The nearest drawn piece to a line of sight: how near the sight passes it, where it begins in its array, and how far along the sight it is passed. */
interface NearestPiece {
  gap: number
  points: Float32Array
  first: number
  along: number
}

/**
 * How near the line of sight passes to the nearest of these drawn pieces of a loop (`pieces` of them in `points`,
 * from the piece `from` on), which piece that is, and how far along the sight it is passed: where it is nearer
 * than `nearest`, which is written over. The sum is that of `rayToPolyline` (interaction/pick.ts), on the numbers
 * of the array.
 */
function nearestPiece(points: Float32Array, from: number, pieces: number, { origin, direction }: Ray3, nearest: NearestPiece): void {
  for (let piece = 0; piece < pieces; piece++) {
    const at = (from + piece) * PIECE_NUMBERS
    const runX = points[at + 3] - points[at]
    const runY = points[at + 4] - points[at + 1]
    const runZ = points[at + 5] - points[at + 2]
    const fromX = origin.x - points[at]
    const fromY = origin.y - points[at + 1]
    const fromZ = origin.z - points[at + 2]
    const sightOnRun = direction.x * runX + direction.y * runY + direction.z * runZ
    const length = runX * runX + runY * runY + runZ * runZ
    const sightOnFrom = direction.x * fromX + direction.y * fromY + direction.z * fromZ
    const runOnFrom = runX * fromX + runY * fromY + runZ * fromZ
    // The nearest places of the two lines, then pulled back onto the piece and onto the sight ahead of the eye.
    const skew = length - sightOnRun * sightOnRun
    let share = skew > TINY ? within((runOnFrom - sightOnRun * sightOnFrom) / skew) : 0
    const far = Math.max(0, sightOnRun * share - sightOnFrom)
    if (length > TINY) share = within((sightOnRun * far + runOnFrom) / length)
    const away = Math.hypot(fromX + direction.x * far - runX * share, fromY + direction.y * far - runY * share, fromZ + direction.z * far - runZ * share)
    if (away < nearest.gap) {
      nearest.gap = away
      nearest.points = points
      nearest.first = at
      nearest.along = far
    }
  }
}

/**
 * The trip of a loop that a drawn piece is of. A piece of the solid line that is off the floor is of the arch, so
 * of the trip that stands. Every other piece lies on the floor or stands on it (a half of the flat line, the dashed
 * line and its upright pieces): it is of the trip on whose half of the ring it lies. So the dashed line beside an
 * upright arch is the other trip, and the one under an arch that winds round its pair is the trip that stands.
 */
function tripOfPiece({ laid, height, arch }: TravelledLoop, solid: boolean, [from, to]: [Vec3, Vec3]): HomeLoopTrip {
  const stands = standingTrip(arch)
  const offFloor = Math.abs(from.y - height) > EVEN || Math.abs(to.y - height) > EVEN
  return solid && stands && offFloor ? stands : tripAtPlace(laid, (from.x + to.x) / 2, (from.z + to.z) / 2)
}

/** Written over for every loop that is not passed by: such a loop makes no object. */
const nearest: NearestPiece = { gap: Infinity, points: new Float32Array(0), first: -1, along: 0 }

/**
 * The drawn loop whose line the pointer's line of sight passes nearest, within its reach, or null: in the flat
 * view, where the sight is straight down, and in the 3D view, on the arch and on its dashed line on the floor alike.
 * It reads what the sheaves keep of each drawn loop (how it lies, its two heights, the pieces of its line and of
 * its shadow as they are drawn) and asks no outline: so a loop is found only on the stretches that are drawn of
 * it, not under its two shapes and not in the gap at a name. The reach is asked at the piece that passes nearest. A loop that `reacts` says
 * no to is passed by. Of two loops in reach the one that passes nearer as it is seen answers, by its share of
 * its reach; of two that are even the one nearer to the eye, then the one of the later depth slot.
 */
export function homeLoopAt(drawn: Pick<HomeLoopSheaves, 'sheaves' | 'standing'>, sight: LineOfSight, reacts: (id: ID) => boolean): HomeLoopFound | null {
  let best: { id: ID; sheaf: LoopSheaf; seat: number; points: Float32Array; first: number; near: number; along: number } | null = null
  for (const sheaf of drawn.sheaves.values()) {
    for (let seat = 0; seat < sheaf.ids.length; seat++) {
      if (passesBy(sheaf.travelled[seat], sight)) continue
      const id = sheaf.ids[seat]
      const stands = drawn.standing.get(id)
      if (!stands) continue
      nearest.gap = Infinity
      nearest.first = -1
      nearestPiece(sheaf.points, stands.firstPiece, stands.pieces, sight.ray, nearest)
      nearestPiece(sheaf.shadows, stands.firstShadow, stands.shadows, sight.ray, nearest)
      const { gap, points, first, along } = nearest
      if (first < 0) continue
      const reach = sight.reach({ x: points[first], y: points[first + 1], z: points[first + 2] })
      if (gap > reach) continue
      const near = gap / reach
      const even = best !== null && Math.abs(near - best.near) * reach <= EVEN
      const inFront = best !== null && (along < best.along - EVEN || (along <= best.along + EVEN && sheaf.slot > best.sheaf.slot))
      if (best !== null && (even ? !inFront : near > best.near)) continue
      if (reacts(id)) best = { id, sheaf, seat, points, first, near, along }
    }
  }
  if (!best) return null
  const { points } = best
  const end = (at: number): Vec3 => ({ x: points[at], y: points[at + 1], z: points[at + 2] })
  const piece: [Vec3, Vec3] = [end(best.first), end(best.first + 3)]
  return { id: best.id, piece, trip: tripOfPiece(best.sheaf.travelled[best.seat], points === best.sheaf.points, piece) }
}
