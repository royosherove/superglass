import type { LaidHomeLoop } from '../../geometry/homeLoopLayout'
import type { ID, Vec3 } from '../../model/types'
import { piecesOfHalf } from './drawn'
import { PIECE_NUMBERS, PIECES_ROOM } from './sheaves'
import type { HomeLoopSheaves, LoopSheaf } from './sheaves'

/** A drawn loop under the pointer: its id, and the straight piece of its line that passes nearest, as it is drawn. */
export interface HomeLoopFound {
  id: ID
  piece: [Vec3, Vec3]
}

/** Where the pointer is on a plane, and how far from a line it still is on that line there, in world units. */
export interface PlaceOnPlane {
  x: number
  z: number
  reach: number
}

/** Two gaps that differ by less than this are even: the arrays hold a place to about seven digits. */
const EVEN = 1e-3

/**
 * Whether a place is further from the whole ring of a loop than `reach`, by one sum on the ring's own axes: how
 * far the place is from the ring is never less than what this measures. The drawn line is straight pieces
 * inside the ring, at most `sag` off it.
 */
function passesBy(laid: LaidHomeLoop, place: PlaceOnPlane): boolean {
  const dx = place.x - laid.centre.x
  const dz = place.z - laid.centre.z
  const along = (dx * laid.along.x + dz * laid.along.z) / laid.rx
  const across = (dx * laid.across.x + dz * laid.across.z) / laid.ry
  const sag = Math.max(laid.rx, laid.ry) * (1 - Math.cos(Math.PI / (2 * piecesOfHalf(laid))))
  return Math.abs(Math.hypot(along, across) - 1) * Math.min(laid.rx, laid.ry) > place.reach + sag
}

/** How far a place is from the nearest drawn piece of the loop in this room of a sheaf, and which piece that is. */
function nearestPiece(sheaf: LoopSheaf, seat: number, pieces: number, place: PlaceOnPlane): { gap: number; first: number } {
  const { points } = sheaf
  let gap = Infinity
  let first = -1
  for (let piece = 0; piece < pieces; piece++) {
    const at = (seat * PIECES_ROOM + piece) * PIECE_NUMBERS
    const fromX = points[at]
    const fromZ = points[at + 2]
    const runX = points[at + 3] - fromX
    const runZ = points[at + 5] - fromZ
    const length = runX * runX + runZ * runZ
    const share = length === 0 ? 0 : Math.max(0, Math.min(1, ((place.x - fromX) * runX + (place.z - fromZ) * runZ) / length))
    const away = Math.hypot(place.x - fromX - share * runX, place.z - fromZ - share * runZ)
    if (away < gap) {
      gap = away
      first = at
    }
  }
  return { gap, first }
}

/**
 * The drawn loop whose line passes nearest to the pointer, within its reach, or null. It reads what the sheaves
 * keep of each drawn loop (how it lies, its height, the pieces of its line as they are drawn) and asks no
 * outline: so a loop is found only on the stretches that are drawn of it, not under its two shapes and not in the
 * gap at a name. `where` answers the pointer's place on the plane of a height, with its reach there, or null
 * where it meets no such plane; it is asked once a height. A loop that `reacts` says no to is passed by. Of two
 * loops in reach the nearer line answers; at an even distance the one that lies over: the higher, then the one
 * of the later depth slot.
 */
export function homeLoopAt(drawn: Pick<HomeLoopSheaves, 'sheaves' | 'standing'>, where: (height: number) => PlaceOnPlane | null, reacts: (id: ID) => boolean): HomeLoopFound | null {
  const places = new Map<number, PlaceOnPlane | null>()
  let best: { id: ID; sheaf: LoopSheaf; first: number; gap: number; height: number } | null = null
  for (const sheaf of drawn.sheaves.values()) {
    for (let seat = 0; seat < sheaf.ids.length; seat++) {
      const { laid, height } = sheaf.travelled[seat]
      if (!places.has(height)) places.set(height, where(height))
      const place = places.get(height)
      if (!place || passesBy(laid, place)) continue
      const id = sheaf.ids[seat]
      const { gap, first } = nearestPiece(sheaf, seat, drawn.standing.get(id)?.pieces ?? 0, place)
      if (gap > place.reach) continue
      const even = best !== null && Math.abs(gap - best.gap) <= EVEN
      const over = best !== null && (height > best.height || (height === best.height && sheaf.slot > best.sheaf.slot))
      if (best !== null && (even ? !over : gap > best.gap)) continue
      if (reacts(id)) best = { id, sheaf, first, gap, height }
    }
  }
  if (!best) return null
  const { points } = best.sheaf
  const end = (at: number): Vec3 => ({ x: points[at], y: points[at + 1], z: points[at + 2] })
  return { id: best.id, piece: [end(best.first), end(best.first + 3)] }
}
