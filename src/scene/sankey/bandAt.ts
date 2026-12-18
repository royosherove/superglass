import { bandMiddle, bandPieces } from '../../geometry/sankeyBand'
import { sankeysOf } from '../../model/sankey'
import type { ArchDocument, ID, Vec3 } from '../../model/types'
import type { LineOfSight } from '../homeLoops/homeLoopAt'
import { rayToPolyline } from '../interaction/pick'
import type { Ray3 } from '../interaction/pick'
import { BAND_ROOM, bandArrays, drawnThin, gapsDrawn, type GapDrawn } from './bandArrays'
import { thinBands, type ThinBand } from './thinBands'

/**
 * Which band of a Sankey lies under the pointer, and where a band lies as it is drawn.
 *
 * A band is no object of the scene that takes a press: it is found by numbers, the very numbers that its mesh
 * is written from (./bandArrays.ts). So a band is found where it is drawn and nowhere else: on a staircase on
 * its slide, cut into the gaps that it crosses; not under a bar, and not while its layer is not shown.
 *
 * OF THE BANDS THAT THE SIGHT MEETS THE THINNEST ANSWERS: where two lie over each other the wide one has room
 * beside the thin one, the thin one has none of its own. Of two of one width the one nearer to the eye, then
 * the one made last, which is painted over the other. A band that is drawn as a line (./thinBands.ts) is
 * thinner than every band with a face: it answers wherever the pointer is within its reach.
 */

/** The bands of one Sankey as they stand on the stage: the gaps of its wide bands and the lines of its thin ones. */
export interface BandsStanding {
  gaps: readonly GapDrawn[]
  thin: readonly ThinBand[]
}

/** A band under the pointer: its connector and the place where the sight meets it. */
export interface BandFound {
  id: ID
  at: Vec3
}

/** The two edges of a band as it is drawn, from the bar it leaves to the bar it reaches: the edge toward -z at the ends, then the edge toward +z. */
export interface BandEdges {
  minus: Vec3[]
  plus: Vec3[]
}

/** Two numbers that differ by less than this are even: the arrays hold a place to about seven digits. */
const EVEN = 1e-3
/** Under this a triangle has no face toward the sight. */
const TINY = 1e-9
/** How far past an edge of a triangle, as a share of its side, a sight still meets it: two pieces share an edge, and a sight on that edge must not fall between them by the last digit of a place. */
const ON_EDGE = 1e-4

const ROOM_NUMBERS = BAND_ROOM.points * 3

/** The bands of every Sankey of a drawing as they stand on the stage. Asked again while they are drawn as they were, the very same gaps and lines come back. */
export function bandsStanding(doc: ArchDocument): BandsStanding[] {
  return sankeysOf(doc).map(({ id }) => ({ gaps: gapsDrawn(doc, id), thin: thinBands(doc, id) }))
}

/** The rooms of a gap as its mesh holds them, counted from where the gap stands, and round each room a ball that holds every point of it: its middle and its reach. */
interface Rooms {
  points: Float32Array
  balls: Float32Array
}

/** What was last written for a gap: a gap that is drawn as it was is written once, however often it is asked. */
const written = new WeakMap<GapDrawn, Rooms>()

function roomsOf(gap: GapDrawn): Rooms {
  const before = written.get(gap)
  if (before) return before
  const { points } = bandArrays(gap.bands, undefined, gap.at).arrays
  const balls = new Float32Array(gap.bands.length * 4)
  gap.bands.forEach((_, room) => {
    const low = [Infinity, Infinity, Infinity]
    const high = [-Infinity, -Infinity, -Infinity]
    for (let at = 0; at < ROOM_NUMBERS; at++) {
      const value = points[room * ROOM_NUMBERS + at]
      low[at % 3] = Math.min(low[at % 3], value)
      high[at % 3] = Math.max(high[at % 3], value)
    }
    balls.set([(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2, Math.hypot(high[0] - low[0], high[1] - low[1], high[2] - low[2]) / 2], room * 4)
  })
  const rooms = { points, balls }
  written.set(gap, rooms)
  return rooms
}

/**
 * How far along a sight it meets the triangle between three points of an array, from either side; Infinity
 * where it passes it by, runs along it, or the triangle has no area. The eye is counted from where the points are.
 */
function alongToTriangle(points: Float32Array, a: number, b: number, c: number, eye: Vec3, sight: Vec3): number {
  const oneX = points[b] - points[a]
  const oneY = points[b + 1] - points[a + 1]
  const oneZ = points[b + 2] - points[a + 2]
  const otherX = points[c] - points[a]
  const otherY = points[c + 1] - points[a + 1]
  const otherZ = points[c + 2] - points[a + 2]
  const crossX = sight.y * otherZ - sight.z * otherY
  const crossY = sight.z * otherX - sight.x * otherZ
  const crossZ = sight.x * otherY - sight.y * otherX
  const faces = oneX * crossX + oneY * crossY + oneZ * crossZ
  if (Math.abs(faces) < TINY) return Infinity
  const fromX = eye.x - points[a]
  const fromY = eye.y - points[a + 1]
  const fromZ = eye.z - points[a + 2]
  const first = (fromX * crossX + fromY * crossY + fromZ * crossZ) / faces
  if (first < -ON_EDGE || first > 1 + ON_EDGE) return Infinity
  const turnX = fromY * oneZ - fromZ * oneY
  const turnY = fromZ * oneX - fromX * oneZ
  const turnZ = fromX * oneY - fromY * oneX
  const second = (sight.x * turnX + sight.y * turnY + sight.z * turnZ) / faces
  if (second < -ON_EDGE || first + second > 1 + ON_EDGE) return Infinity
  const along = (otherX * turnX + otherY * turnY + otherZ * turnZ) / faces
  return along > 0 ? along : Infinity
}

/** How far along a sight it first meets the room of a band; Infinity where it passes the ball round the room by, or every piece of the room. */
function alongToRoom({ points, balls }: Rooms, room: number, eye: Vec3, sight: Vec3): number {
  const toX = balls[room * 4] - eye.x
  const toY = balls[room * 4 + 1] - eye.y
  const toZ = balls[room * 4 + 2] - eye.z
  const reach = balls[room * 4 + 3]
  const ahead = toX * sight.x + toY * sight.y + toZ * sight.z
  if (toX * toX + toY * toY + toZ * toZ - ahead * ahead > reach * reach) return Infinity
  let nearest = Infinity
  for (let piece = 0; piece < BAND_ROOM.pieces; piece++) {
    // The two points of this cut and the two of the next: the two triangles of the piece, as the mesh draws them.
    const cut = room * ROOM_NUMBERS + piece * 6
    nearest = Math.min(nearest, alongToTriangle(points, cut, cut + 3, cut + 6, eye, sight), alongToTriangle(points, cut + 3, cut + 9, cut + 6, eye, sight))
  }
  return nearest
}

/** The line of a thin band as it is drawn: the points of its middle, one for each piece and one more. */
const lines = new WeakMap<ThinBand, Vec3[]>()

function lineOf(thin: ThinBand): Vec3[] {
  let line = lines.get(thin)
  if (!line) {
    const middle = bandMiddle(thin.from, thin.to)
    const pieces = bandPieces(middle.length)
    line = Array.from({ length: pieces + 1 }, (_, cut) => middle.pointAt(cut / pieces))
    lines.set(thin, line)
  }
  return line
}

/** The band drawn as a line that the sight passes nearest, within its reach at the place where it passes; of two, the one it passes nearer by the share of the reach. */
function thinAt(sankeys: readonly BandsStanding[], { ray, reach }: LineOfSight): BandFound | null {
  let best: (BandFound & { near: number }) | null = null
  for (const { thin } of sankeys) {
    for (const line of thin) {
      const nearest = rayToPolyline(ray, lineOf(line))
      if (!nearest) continue
      const near = nearest.distance / reach(nearest.point)
      if (near <= 1 && (!best || near < best.near)) best = { id: line.id, at: nearest.point, near }
    }
  }
  return best && { id: best.id, at: best.at }
}

/** The band with a face that the sight meets: the thinnest; of two of one width the nearer to the eye, then the one made last. */
function wideAt(sankeys: readonly BandsStanding[], { origin, direction }: Ray3): BandFound | null {
  let best: { id: ID; width: number; along: number } | null = null
  const eye = { x: 0, y: 0, z: 0 }
  for (const { gaps } of sankeys) {
    for (const gap of gaps) {
      const rooms = roomsOf(gap)
      eye.x = origin.x - gap.at.x
      eye.y = origin.y - gap.at.y
      eye.z = origin.z - gap.at.z
      for (let room = 0; room < gap.bands.length; room++) {
        const band = gap.bands[room]
        if (!band.ends || drawnThin(band) || (best && band.width > best.width + EVEN)) continue
        const along = alongToRoom(rooms, room, eye, direction)
        if (along === Infinity) continue
        if (!best || band.width < best.width - EVEN || along <= best.along + EVEN) best = { id: band.id, width: band.width, along }
      }
    }
  }
  return best && { id: best.id, at: { x: origin.x + direction.x * best.along, y: origin.y + direction.y * best.along, z: origin.z + direction.z * best.along } }
}

/** The band under the pointer's line of sight, with the place where the sight meets it, or null: in the flat view, where the sight is straight down, and in the tilted view alike. */
export function bandAt(sankeys: readonly BandsStanding[], sight: LineOfSight): BandFound | null {
  return thinAt(sankeys, sight) ?? wideAt(sankeys, sight.ray)
}

/**
 * The two edges of a band as it is drawn, through every gap that it crosses, each point once; null for a band
 * that is not seen, for one that is drawn as a line and for a connector that is no band.
 */
export function bandEdges(sankeys: readonly BandsStanding[], id: ID): BandEdges | null {
  const parts = sankeys
    .flatMap(({ gaps }) => gaps)
    .flatMap((gap) => gap.bands.flatMap((band, room) => (band.id === id && band.ends && !drawnThin(band) ? [{ gap, room, from: band.part?.from ?? 0 }] : [])))
    .sort((a, b) => a.from - b.from)
  if (parts.length === 0) return null
  const edges: BandEdges = { minus: [], plus: [] }
  for (const { gap, room } of parts) {
    const { points } = roomsOf(gap)
    const point = (at: number): Vec3 => ({ x: points[at] + gap.at.x, y: points[at + 1] + gap.at.y, z: points[at + 2] + gap.at.z })
    for (let cut = 0; cut <= BAND_ROOM.pieces; cut++) {
      const minus = point(room * ROOM_NUMBERS + cut * 6)
      const plus = point(room * ROOM_NUMBERS + cut * 6 + 3)
      const last = edges.minus.length - 1
      if (last >= 0 && apart(minus, edges.minus[last]) < EVEN && apart(plus, edges.plus[last]) < EVEN) continue
      edges.minus.push(minus)
      edges.plus.push(plus)
    }
  }
  return edges
}

const apart = (one: Vec3, other: Vec3): number => Math.hypot(one.x - other.x, one.y - other.y, one.z - other.z)
