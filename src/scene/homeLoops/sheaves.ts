import { archHeights } from '../../geometry/homeLoopArch'
import type { ArchHeights } from '../../geometry/homeLoopArch'
import type { HomeLoopSpan, LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { homeLoopsOf } from '../../model/homeLoop'
import { layerElevation } from '../../model/layers'
import type { ArchDocument, Color, ID, NodeItem } from '../../model/types'
import type { HeadPlacement } from '../edges/layout'
import type { EdgeLayers } from '../edges/rules'
import { linearColor } from '../flow/packetBuffers'
import { archedHomeLoop, drawnHomeLoop, HOME_LOOP_LOOK, HOME_LOOP_TRAVEL, travellerAt } from './drawn'
import type { DrawnHomeLoop } from './drawn'

/**
 * Many loops drawn by few meshes, as numbers: this half knows no mesh (HomeLoopSheaf.tsx draws what it packs).
 *
 * A sheaf is the loops of a diagram that one line and one mesh of arrowheads can draw together: those of one
 * depth slot between one pair of layers. The slot is a number of the material, and so is how faint the loops of
 * two layers are at any moment. Everything else of a loop is numbers of its own in the arrays of its sheaf: its
 * pieces and its arrowheads (their height among them) and its colour.
 *
 * Each loop of a sheaf has a room of a fixed size in the arrays, so a loop that lies otherwise is written into
 * its own room and no other loop moves. What is drawn of a loop is worked out again only when its laid entry,
 * one of its two shapes, its colour, the background, the height of its layer or a height of its arch is another
 * object or value.
 *
 * The loop that is picked wears the editor's mark: the colour of the selection, written over its own room. It is
 * drawn once, by the line and the meshes that draw every loop, where it lay.
 */

/**
 * A loop that is drawn: how it lies, its two shapes, its colour on this background, the height of its home's layer
 * and its depth slot. `arch`: the heights of its way back where it stands up as an arch; null where it lies flat.
 */
export interface LoopToDraw {
  id: ID
  laid: LaidHomeLoop
  home: NodeItem
  end: NodeItem
  color: Color
  background: Color
  level: number
  slot: number
  arch: ArchHeights | null
}

/**
 * The laid loops of a diagram that have something to draw, in the order the diagram holds them. Loops take turns
 * in `slots` depth slots by their place among all the loops of the diagram, so that two that cross at one height
 * do not fight over the crossing. `arched`: whether the way back of each stands up as an arch, as the 3D view
 * draws it.
 */
export function loopsToDraw(doc: ArchDocument, laid: ReadonlyMap<ID, LaidHomeLoop>, slots: number, arched = false): LoopToDraw[] {
  const { background } = doc.settings
  // The height of a layer is asked once for each layer: the answer walks every shape of the diagram.
  const levels = new Map<ID, number>()
  const levelOf = (layerId: ID): number => {
    if (!levels.has(layerId)) levels.set(layerId, layerElevation(doc, layerId))
    return levels.get(layerId) ?? 0
  }
  return homeLoopsOf(doc).flatMap((loop, index) => {
    const ring = laid.get(loop.id)
    if (!ring || ring.unseen) return []
    const home = doc.nodes[loop.home]
    const arch = arched ? archHeights(doc, ring) : null
    return [{ id: loop.id, laid: ring, home, end: doc.nodes[loop.end], color: loop.color, background, level: levelOf(home.layerId), slot: index % slots, arch }]
  })
}

/**
 * The room of a name is a rectangle, which a ring enters four times at the most: so a half of a loop is at most
 * this many stretches, its own and one more for each time the name under either shape cuts it.
 */
const MOST_STRETCHES = 9
/** The straight pieces a loop has room for: each half cut as finely as a half is, and one piece more for each stretch. */
export const PIECES_ROOM = 2 * (HOME_LOOP_LOOK.mostPieces - 1 + MOST_STRETCHES)
/** The arrowheads a loop has room for. */
export const HEADS_ROOM = 2
/** The travellers a loop has room for while it plays. */
export const TRAVELLERS_ROOM = HOME_LOOP_TRAVEL.travellers
/** The numbers of a traveller where it is drawn from: a matrix, as a mesh of many holds one for each. */
export const TRAVELLER_NUMBERS = 16
/** The numbers of a piece: where it begins and where it ends. Its two colours are as many. */
export const PIECE_NUMBERS = 6
/** The numbers of an arrowhead: its tip, the way it points, then how wide, how long and how thick it is. A head that is not there is all zeros. */
export const HEAD_NUMBERS = 9
const COLOUR_NUMBERS = 3

/** What travels on a loop reads of it: how it lies, the stretches of both its halves that are shown, and its height. */
export interface TravelledLoop {
  laid: LaidHomeLoop
  shown: readonly HomeLoopSpan[]
  height: number
}

/** The loops that are drawn together, as the arrays their line and their arrowheads are drawn from. */
export interface LoopSheaf {
  readonly key: string
  readonly slot: number
  readonly layers: EdgeLayers
  /** The loops that stand in it: each has the room of its place in this list. */
  readonly ids: ID[]
  /** What travels on each of them reads, by its place in `ids`: kept from when the loop was last written, so that no frame asks an outline. */
  readonly travelled: TravelledLoop[]
  /**
   * The pieces of its loops and their colours, the arrowheads and theirs, and the colours of what travels on
   * them. Made anew, with twice the room, when a loop comes and finds none: never when a loop only lies otherwise.
   */
  points: Float32Array
  colours: Float32Array
  heads: Float32Array
  headColours: Float32Array
  travellerColours: Float32Array
  /** One more whenever a place was written or the count of its loops changed, and whenever a colour was. */
  written: number
  tinted: number
}

/** Where a drawn loop stands: its sheaf, its first piece there and how many it has, its first arrowhead and how many. */
export interface LoopStanding {
  sheaf: string
  firstPiece: number
  pieces: number
  firstHead: number
  heads: number
}

export interface HomeLoopSheaves {
  /** The sheaves that hold a loop. */
  readonly sheaves: ReadonlyMap<string, LoopSheaf>
  /** Where each drawn loop stands. */
  readonly standing: ReadonlyMap<ID, LoopStanding>
  /** How many times the places of a loop were written into the arrays since the beginning, and its colours. */
  readonly writes: { readonly points: number; readonly colours: number }
  /**
   * Brings the arrays in line with these loops: writes those that are new or drawn otherwise, lets go of those
   * that are gone. The loop that wears the editor's mark (`mark`) has the mark's colour written over its own
   * room, and its own colour again when the mark goes: a mark moves no loop and makes nothing.
   */
  take(loops: readonly LoopToDraw[], mark?: HomeLoopMark | null): void
}

const ARRAYS = [
  ['points', PIECES_ROOM * PIECE_NUMBERS],
  ['colours', PIECES_ROOM * PIECE_NUMBERS],
  ['heads', HEADS_ROOM * HEAD_NUMBERS],
  ['headColours', HEADS_ROOM * COLOUR_NUMBERS],
  ['travellerColours', TRAVELLERS_ROOM * COLOUR_NUMBERS],
] as const

/** How many loops the arrays of a sheaf have room for. */
export const roomOf = (sheaf: Pick<LoopSheaf, 'points'>): number => sheaf.points.length / (PIECES_ROOM * PIECE_NUMBERS)

function grow(sheaf: LoopSheaf): void {
  for (const [name, numbers] of ARRAYS) {
    const longer = new Float32Array(2 * sheaf.ids.length * numbers)
    longer.set(sheaf[name])
    sheaf[name] = longer
  }
}

/** Moves what stands in one room of a sheaf's arrays into another. */
function carry(sheaf: LoopSheaf, from: number, to: number): void {
  for (const [name, numbers] of ARRAYS) sheaf[name].copyWithin(to * numbers, from * numbers, (from + 1) * numbers)
}

const held = (value: number) => Number.isFinite(Math.fround(value))

/** Whether every number drawn of a loop can stand in the arrays: one that cannot would spoil the bounds of all. */
function finite({ segments, heads }: DrawnHomeLoop): boolean {
  return (
    segments.every((point) => held(point.x) && held(point.y) && held(point.z)) &&
    heads.every(({ at, direction, width, length, thickness }) => [at.x, at.y, at.z, direction.x, direction.y, direction.z, width, length, thickness].every(held))
  )
}

const NOWHERE = { x: 0, y: 0, z: 0 }

/** Writes the pieces and the arrowheads of a loop into its room. Returns how many pieces it has there. */
function writePlaces(sheaf: LoopSheaf, seat: number, { segments, heads }: DrawnHomeLoop): number {
  const { points } = sheaf
  const pieces = Math.min(segments.length / 2, PIECES_ROOM)
  // A spare piece begins and ends at one point, the loop's first: a piece of no length draws nothing.
  const rest = segments[0] ?? NOWHERE
  let at = seat * PIECES_ROOM * PIECE_NUMBERS
  for (let piece = 0; piece < PIECES_ROOM; piece++) {
    const from = piece < pieces ? segments[2 * piece] : rest
    const to = piece < pieces ? segments[2 * piece + 1] : rest
    points[at++] = from.x
    points[at++] = from.y
    points[at++] = from.z
    points[at++] = to.x
    points[at++] = to.y
    points[at++] = to.z
  }
  for (let head = 0; head < HEADS_ROOM; head++) {
    const first = (seat * HEADS_ROOM + head) * HEAD_NUMBERS
    const placed = heads[head]
    if (!placed) sheaf.heads.fill(0, first, first + HEAD_NUMBERS)
    else sheaf.heads.set([placed.at.x, placed.at.y, placed.at.z, placed.direction.x, placed.direction.y, placed.direction.z, placed.width, placed.length, placed.thickness], first)
  }
  sheaf.written++
  return pieces
}

/** Writes the colour of a loop over its room, as the linear numbers a vertex is coloured by. */
function writeColours(sheaf: LoopSheaf, seat: number, color: Color): void {
  const rgb = linearColor(color)
  const paint = (array: Float32Array, first: number, colours: number) => {
    for (let at = 0; at < colours * COLOUR_NUMBERS; at++) array[first + at] = rgb[at % COLOUR_NUMBERS]
  }
  paint(sheaf.colours, seat * PIECES_ROOM * PIECE_NUMBERS, 2 * PIECES_ROOM)
  paint(sheaf.headColours, seat * HEADS_ROOM * COLOUR_NUMBERS, HEADS_ROOM)
  paint(sheaf.travellerColours, seat * TRAVELLERS_ROOM * COLOUR_NUMBERS, TRAVELLERS_ROOM)
  sheaf.tinted++
}

/** The one arrowhead that every traveller is stood as, one after another, before its matrix is written. */
const traveller: HeadPlacement = { kind: 'arrow', at: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 0 }, length: 0, width: 0, thickness: 0 }

/**
 * Places the travellers of a sheaf for a frame: writes the matrix of each into `matrices`, sixteen numbers each,
 * in the rooms of its loops. Traveller k of a loop is k parts of a lap ahead of `lap` (how much of a lap is
 * behind the first, 0 up to 1), so they stand evenly apart and every loop is at the same place of its lap. A
 * traveller lies flat with its tip on the line, as the house turns an arrowhead that points that way: across the
 * line on the plane, along it, and thin from above. One that is shorter than `least` says for its tip is grown
 * back from the tip to that length. One that has no place now has no size. Only numbers are written:
 * nothing is made.
 */
export function placeTravellers(sheaf: LoopSheaf, lap: number, least: (tip: HeadPlacement['at']) => number, matrices: Float32Array): void {
  for (let seat = 0; seat < sheaf.ids.length; seat++) {
    const { laid, shown, height } = sheaf.travelled[seat]
    for (let k = 0; k < TRAVELLERS_ROOM; k++) {
      const first = (seat * TRAVELLERS_ROOM + k) * TRAVELLER_NUMBERS
      const place = lap + k / TRAVELLERS_ROOM
      matrices.fill(0, first, first + TRAVELLER_NUMBERS)
      matrices[first + 15] = 1
      if (!travellerAt(laid, shown, place - Math.floor(place), height, traveller)) continue
      const { at, direction } = traveller
      const grow = Math.max(1, least(at) / traveller.length)
      matrices[first] = direction.z * traveller.width * grow
      matrices[first + 2] = -direction.x * traveller.width * grow
      matrices[first + 4] = direction.x * traveller.length * grow
      matrices[first + 6] = direction.z * traveller.length * grow
      matrices[first + 9] = -traveller.thickness * grow
      matrices[first + 12] = at.x
      matrices[first + 13] = at.y
      matrices[first + 14] = at.z
    }
  }
}

/** The loop that wears the editor's mark, and the colour of the mark. */
export interface HomeLoopMark {
  id: ID
  color: Color
}

/** Whether two arches stand as high as each other, or neither loop has one. */
const sameArch = (one: ArchHeights | null, other: ArchHeights | null): boolean =>
  one === other || (one !== null && other !== null && one.endTop === other.endTop && one.homeTop === other.homeTop && one.rise === other.rise)

/** What was last drawn of a loop, and from what; `wears`: the colour of the mark it was written in, null for its own. */
interface Kept extends LoopToDraw {
  drawn: DrawnHomeLoop
  sheaf: LoopSheaf
  wears: Color | null
}

/** What is drawn of a loop: flat, or with its way back as an arch where it has the heights of one. */
const drawLoop = ({ laid, home, end, color, background, level, arch }: LoopToDraw): DrawnHomeLoop =>
  arch ? archedHomeLoop(laid, home, end, color, background, level, arch) : drawnHomeLoop(laid, home, end, color, background, level)

export function createHomeLoopSheaves(): HomeLoopSheaves {
  const sheaves = new Map<string, LoopSheaf>()
  const standing = new Map<ID, LoopStanding>()
  const kept = new Map<ID, Kept>()
  const writes = { points: 0, colours: 0 }

  const stand = (sheaf: LoopSheaf, id: ID, seat: number, pieces: number, heads: number) =>
    standing.set(id, { sheaf: sheaf.key, firstPiece: seat * PIECES_ROOM, pieces, firstHead: seat * HEADS_ROOM, heads })

  const seatOf = (id: ID): number => (standing.get(id)?.firstPiece ?? 0) / PIECES_ROOM

  /** Takes a loop out of its sheaf. The last loop of the sheaf takes the room it leaves, so the rooms in use stay together. */
  const leave = (id: ID): void => {
    const sheaf = kept.get(id)?.sheaf
    if (!sheaf) return
    const seat = seatOf(id)
    const last = sheaf.ids.length - 1
    if (seat !== last) {
      const moved = sheaf.ids[last]
      const was = standing.get(moved)
      carry(sheaf, last, seat)
      sheaf.ids[seat] = moved
      sheaf.travelled[seat] = sheaf.travelled[last]
      if (was) stand(sheaf, moved, seat, was.pieces, was.heads)
      sheaf.tinted++
    }
    sheaf.ids.pop()
    sheaf.travelled.pop()
    sheaf.written++
    standing.delete(id)
    kept.delete(id)
  }

  const sheafOf = ({ slot, home, end }: LoopToDraw, key: string): LoopSheaf => {
    const found = sheaves.get(key)
    if (found) return found
    const made: LoopSheaf = {
      key,
      slot,
      layers: { source: home.layerId, target: end.layerId },
      ids: [],
      travelled: [],
      points: new Float32Array(PIECES_ROOM * PIECE_NUMBERS),
      colours: new Float32Array(PIECES_ROOM * PIECE_NUMBERS),
      heads: new Float32Array(HEADS_ROOM * HEAD_NUMBERS),
      headColours: new Float32Array(HEADS_ROOM * COLOUR_NUMBERS),
      travellerColours: new Float32Array(TRAVELLERS_ROOM * COLOUR_NUMBERS),
      written: 0,
      tinted: 0,
    }
    sheaves.set(key, made)
    return made
  }

  /** The room of a loop in a sheaf it is new to. */
  const enter = (sheaf: LoopSheaf, id: ID): number => {
    if (sheaf.ids.length === roomOf(sheaf)) grow(sheaf)
    return sheaf.ids.push(id) - 1
  }

  const take = (loops: readonly LoopToDraw[], mark: HomeLoopMark | null = null): void => {
    const here = new Set<ID>()
    const changed: { loop: LoopToDraw; key: string; drawn: DrawnHomeLoop; wears: Color | null; places: boolean; colours: boolean }[] = []
    for (const loop of loops) {
      const was = kept.get(loop.id)
      const key = JSON.stringify([loop.slot, loop.home.layerId, loop.end.layerId])
      const lies = was !== undefined && was.laid === loop.laid && was.home === loop.home && was.end === loop.end && was.level === loop.level && sameArch(was.arch, loop.arch)
      const tinted = was !== undefined && was.color === loop.color && was.background === loop.background
      const stays = was?.sheaf.key === key
      const wears = mark?.id === loop.id ? mark.color : null
      const marked = was?.wears === wears
      if (was && lies && tinted && marked && stays) {
        here.add(loop.id)
        continue
      }
      const drawn = was && lies && tinted ? was.drawn : drawLoop(loop)
      // A loop with a number that is no number is left out, and the others are drawn.
      if (!finite(drawn)) continue
      if (stays) here.add(loop.id)
      changed.push({ loop, key, drawn, wears, places: !lies || !stays, colours: !tinted || !marked || !stays })
    }
    // Those that go leave before any comes: a loop that changes its sheaf then finds the room another left.
    for (const id of [...kept.keys()]) if (!here.has(id)) leave(id)
    for (const { loop, key, drawn, wears, places, colours } of changed) {
      const sheaf = sheafOf(loop, key)
      const was = standing.get(loop.id)
      const seat = was ? seatOf(loop.id) : enter(sheaf, loop.id)
      if (places) writes.points++
      if (colours) writes.colours++
      const pieces = places ? writePlaces(sheaf, seat, drawn) : (was?.pieces ?? 0)
      if (colours) writeColours(sheaf, seat, wears ?? drawn.color)
      stand(sheaf, loop.id, seat, pieces, Math.min(drawn.heads.length, HEADS_ROOM))
      sheaf.travelled[seat] = { laid: loop.laid, shown: drawn.shown, height: drawn.height }
      kept.set(loop.id, { ...loop, drawn, sheaf, wears })
    }
    for (const sheaf of [...sheaves.values()]) if (sheaf.ids.length === 0) sheaves.delete(sheaf.key)
  }

  return { sheaves, standing, writes, take }
}
