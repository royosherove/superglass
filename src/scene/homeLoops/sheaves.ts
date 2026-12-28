import { archHeights, passedHeights } from '../../geometry/homeLoopArch'
import type { ArchHeights, LoopTrip, PassedFoot, PassedHeights, Storey } from '../../geometry/homeLoopArch'
import type { HomeLoopSpan, LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { risenPieces, risingWayBack, writeRisen } from '../../geometry/homeLoopRise'
import type { RisingWayBack } from '../../geometry/homeLoopRise'
import { backgroundOf } from '../../model/backgroundOf'
import { hiddenHomeLoopTrip, homeLoopsOf } from '../../model/homeLoop'
import type { HomeLoopTrip } from '../../model/homeLoop'
import { layerElevation } from '../../model/layers'
import type { ArchDocument, Color, ID, NodeItem, Vec3 } from '../../model/types'
import { LIMITS } from '../../model/validate'
import type { HeadPlacement } from '../edges/layout'
import type { EdgeLayers } from '../edges/rules'
import { linearColor } from '../flow/packetBuffers'
import { archedTrip } from './arched'
import { archedHomeLoop, drawnHomeLoop, headAtSwitch, HOME_LOOP_LOOK, HOME_LOOP_TRAVEL, hopStep, lapSecondsOf, piecesOfHalf, risingOver, slideAngle, switchHeads, travellerAt } from './drawn'
import type { ArchedWayBack, DrawnHomeLoop, DrawnHop, LeastLength, LoopShadow, SwitchHeads } from './drawn'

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
 * one of its two shapes, its colour, the background, the height of its layer, a height of its arch or a height
 * of one of its hops (the top of a shape that it passes, the room over its layer) is another object or value.
 *
 * The loop that is picked wears the editor's mark: the colour of the selection, written over its own room. It is
 * drawn once, by the line and the meshes that draw every loop, where it lay.
 *
 * Where the loops stand as arches, a sheaf also holds the shadow of each, for one dashed line more: its pieces,
 * their colour (the shadow's own, whatever mark its loop wears), and how far along its own stretch each piece
 * begins and ends, so that the dashes of a stretch begin where it begins. A shadow has a room of its own, apart
 * from the pieces of its loop. While the loops lie flat these arrays have no length.
 *
 * While the view switches between the flat view and the 3D view, the loops are drawn by how far the switch has
 * come (`turn`): the arrays have the form of the 3D view, and a frame writes into the room of each loop the trip
 * that stands as it is in that moment (its one arch, or each of its hops where it passes more shapes: every one
 * turns about the line between its own two feet), its arrowheads where they are on their way, its upright pieces
 * as far as they have grown and the colour of its dashed line on its way from the colour of the loop. What a loop
 * needs for that beside its drawing is worked out once; a frame makes nothing.
 */

/**
 * A loop that is drawn: how it lies, its two shapes, its colour on this background, the height of its home's layer
 * and its depth slot. `arch`: the heights of its arch where one of its trips stands up as one; null where it lies flat.
 * `behind`: how much of a lap its travellers are behind those of the first loop of its home (`shareLap`); the
 * first loop of a home has none. `passed`: what its hops stand on and rise by, where one of its trips stands up
 * and it passes shapes that are shown; a loop that passes none has no such field.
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
  behind?: number
  passed?: PassedHeights
  /** The trip that the loop hides: nothing of it is drawn. Left out where it shows both. */
  hidden?: HomeLoopTrip
}

/**
 * Shares a lap out among the loops of one home, in the order they come in: the part of a lap that lies between
 * two travellers of one loop is cut into as many parts as the home has loops, and each loop is one part further
 * behind than the loop before it. So their travellers leave the home one after another when it begins to play;
 * after that each loop keeps the seconds of its own lap. A loop alone at its home is behind by nothing.
 */
function shareLap(loops: LoopToDraw[]): LoopToDraw[] {
  const atHome = new Map<ID, LoopToDraw[]>()
  for (const loop of loops) {
    const earlier = atHome.get(loop.home.id)
    if (earlier) earlier.push(loop)
    else atHome.set(loop.home.id, [loop])
  }
  for (const those of atHome.values()) {
    for (let place = 1; place < those.length; place++) those[place].behind = place / (those.length * HOME_LOOP_TRAVEL.travellers)
  }
  return loops
}

/**
 * The laid loops of a diagram that have something to draw, in the order the diagram holds them. Loops take turns
 * in `slots` depth slots by their place among all the loops of the diagram, so that two that cross at one height
 * do not fight over the crossing. `arched`: whether one trip of each stands up as an arch, as the 3D view
 * draws it. The loops of one home share a lap out among them (`shareLap`).
 */
export function loopsToDraw(doc: ArchDocument, laid: ReadonlyMap<ID, LaidHomeLoop>, slots: number, arched = false): LoopToDraw[] {
  const background = backgroundOf(doc)
  // The height of a layer is asked once for each layer: the answer walks every shape of the diagram.
  const levels = new Map<ID, number>()
  const levelOf = (layerId: ID): number => {
    if (!levels.has(layerId)) levels.set(layerId, layerElevation(doc, layerId))
    return levels.get(layerId) ?? 0
  }
  const drawn = homeLoopsOf(doc).flatMap((loop, index): LoopToDraw[] => {
    const ring = laid.get(loop.id)
    if (!ring || ring.unseen) return []
    const home = doc.nodes[loop.home]
    const arch = arched ? archHeights(doc, ring) : null
    const passed = arched ? passedHeights(doc, ring) : undefined
    const hidden = hiddenHomeLoopTrip(loop)
    return [{ id: loop.id, laid: ring, home, end: doc.nodes[loop.end], color: loop.color, background, level: levelOf(home.layerId), slot: index % slots, arch, ...(passed && { passed }), ...(hidden && { hidden }) }]
  })
  return shareLap(drawn)
}

/**
 * The hops of a trip that stands share the pieces of the room of their loop, from its first piece on: its dashed
 * line lies in the room of its shadow. A half is cut into `mostPieces` at the most, each hop has one piece more
 * than its share of them or `leastHopPieces` and one, and a loop passes `LIMITS.loopMembers` shapes at the most:
 * seven hops are 139 pieces at the most, of 148.
 *
 * The stretches a half of a loop has room for. The room of a name is a rectangle, which an ellipse enters four
 * times at the most: a half between two shapes is at most nine stretches, its own and one more for each time the
 * name under either shape cuts it. Each shape that a loop may pass between its two is given three more: one where
 * the line goes under it and two at its name. Of a line that is bent to such shapes nothing is proven: whoever
 * writes a loop into its room cuts what does not fit, so the end of its line is lost and no other loop is written over.
 */
const MOST_STRETCHES = 9 + 3 * LIMITS.loopMembers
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
/** The pieces of its shadow a loop has room for: the dashed line of its arch on the floor, which is never more than one half of the loop as the flat view draws it, and two upright pieces. */
export const SHADOW_ROOM = PIECES_ROOM / 2 + 2
/** The numbers that say how far along its stretch a piece of a shadow begins and ends. */
export const DISTANCE_NUMBERS = 2
/** The numbers of an arrowhead: its tip, the way it points, then how wide, how long and how thick it is. A head that is not there is all zeros. */
export const HEAD_NUMBERS = 9
const COLOUR_NUMBERS = 3

/**
 * What travels on a loop reads of it: how it lies, the seconds of its lap at speed 1 (`lapSecondsOf`: by its ring,
 * the same in both views), the stretches of both its halves that are shown, and its height.
 * With them the highest point of its drawn line, for whoever asks how high the loop stands; how much of a lap it
 * is behind the first loop of its home; and the trip that stands up as an arch, where one does. A loop that lies flat
 * keeps none.
 */
export interface TravelledLoop {
  laid: LaidHomeLoop
  lapSeconds: number
  shown: readonly HomeLoopSpan[]
  height: number
  top: number
  behind: number
  arch?: ArchedWayBack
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
  /**
   * The shadows of its loops where they stand as arches: their pieces, the colours of those, and how far along
   * its own stretch each piece begins and ends. Of no length while its loops lie flat.
   */
  shadows: Float32Array
  shadowColours: Float32Array
  shadowDistances: Float32Array
  /** One more whenever a place was written or the count of its loops changed, and whenever a colour was. */
  written: number
  tinted: number
  /** How far the switch between the views had come when its loops were last turned: 1 in the flat view, 0 in the 3D view. */
  flat: number
}

/**
 * Where a drawn loop stands: its sheaf, its first piece there and how many it has, its first arrowhead and how
 * many, and the first piece of its shadow and how many.
 */
export interface LoopStanding {
  sheaf: string
  firstPiece: number
  pieces: number
  firstHead: number
  heads: number
  firstShadow: number
  shadows: number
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
   * room, and its own colour again when the mark goes: a mark moves no loop and makes nothing. So has the loop
   * under the pointer (`lit`), in the colour of its light; a loop that is both keeps the mark.
   */
  take(loops: readonly LoopToDraw[], mark?: HomeLoopMark | null, lit?: HomeLoopMark | null): void
  /**
   * Draws the loops that stand as arches by how far the switch between the views has come (`flat`: 1 in the flat
   * view, 0 in the 3D view): at 1 as the flat view draws them, at 0 as the 3D view does, between the two with the
   * trip that stands turning, the arrowheads on their way and the dashed line on its way from the colour of the loop. A
   * loop that is drawn for that number already is not written, and only numbers are written: nothing is made but
   * once, when a loop is first turned, what it needs for the switch.
   */
  turn(flat: number): void
}

const ARRAYS = [
  ['points', PIECES_ROOM * PIECE_NUMBERS],
  ['colours', PIECES_ROOM * PIECE_NUMBERS],
  ['heads', HEADS_ROOM * HEAD_NUMBERS],
  ['headColours', HEADS_ROOM * COLOUR_NUMBERS],
  ['travellerColours', TRAVELLERS_ROOM * COLOUR_NUMBERS],
] as const

const SHADOW_ARRAYS = [
  ['shadows', SHADOW_ROOM * PIECE_NUMBERS],
  ['shadowColours', SHADOW_ROOM * PIECE_NUMBERS],
  ['shadowDistances', SHADOW_ROOM * DISTANCE_NUMBERS],
] as const

/** How many loops the arrays of a sheaf have room for. */
export const roomOf = (sheaf: Pick<LoopSheaf, 'points'>): number => sheaf.points.length / (PIECES_ROOM * PIECE_NUMBERS)

/** Whether a sheaf holds the shadows of its loops: it does where they stand as arches. */
export const holdsShadows = (sheaf: Pick<LoopSheaf, 'shadows'>): boolean => sheaf.shadows.length > 0

/** How far the loops of a sheaf have stood up as its arrays stand: 0 where they lie flat, 1 where they stand as arches, between the two while the view switches. */
export const stoodUp = (sheaf: Pick<LoopSheaf, 'shadows' | 'flat'>): number => (holdsShadows(sheaf) ? 1 - sheaf.flat : 0)

/** Gives these arrays of a sheaf the room of this many loops: what stands in them stays. */
function lengthen(sheaf: LoopSheaf, arrays: typeof ARRAYS | typeof SHADOW_ARRAYS, loops: number): void {
  for (const [name, numbers] of arrays) {
    const longer = new Float32Array(loops * numbers)
    longer.set(sheaf[name])
    sheaf[name] = longer
  }
}

function grow(sheaf: LoopSheaf): void {
  lengthen(sheaf, ARRAYS, 2 * sheaf.ids.length)
  if (holdsShadows(sheaf)) lengthen(sheaf, SHADOW_ARRAYS, 2 * sheaf.ids.length)
}

/** Moves what stands in one room of a sheaf's arrays into another. */
function carry(sheaf: LoopSheaf, from: number, to: number): void {
  for (const [name, numbers] of [...ARRAYS, ...SHADOW_ARRAYS]) sheaf[name].copyWithin(to * numbers, from * numbers, (from + 1) * numbers)
}

const held = (value: number) => Number.isFinite(Math.fround(value))
const heldPoint = (point: Vec3) => held(point.x) && held(point.y) && held(point.z)

/** Whether every number drawn of a loop can stand in the arrays: one that cannot would spoil the bounds of all. */
function finite({ segments, heads, shadow }: DrawnHomeLoop): boolean {
  return (
    segments.every(heldPoint) &&
    (shadow?.pieces.every(heldPoint) ?? true) &&
    heads.every(({ at, direction, width, length, thickness }) => [at.x, at.y, at.z, direction.x, direction.y, direction.z, width, length, thickness].every(held))
  )
}

const NOWHERE = { x: 0, y: 0, z: 0 }

/** Writes a piece into an array from `at`: where it begins and where it ends. */
function writePiece(array: Float32Array, at: number, from: Vec3, to: Vec3): void {
  array[at] = from.x
  array[at + 1] = from.y
  array[at + 2] = from.z
  array[at + 3] = to.x
  array[at + 4] = to.y
  array[at + 5] = to.z
}

/** Writes an arrowhead into an array from `first`; one that is not there is all zeros. */
function writeHead(heads: Float32Array, first: number, placed: HeadPlacement | undefined): void {
  if (!placed) {
    heads.fill(0, first, first + HEAD_NUMBERS)
    return
  }
  heads[first] = placed.at.x
  heads[first + 1] = placed.at.y
  heads[first + 2] = placed.at.z
  heads[first + 3] = placed.direction.x
  heads[first + 4] = placed.direction.y
  heads[first + 5] = placed.direction.z
  heads[first + 6] = placed.width
  heads[first + 7] = placed.length
  heads[first + 8] = placed.thickness
}

/** Writes the pieces and the arrowheads of a loop into its room. Returns how many pieces it has there. */
function writePlaces(sheaf: LoopSheaf, seat: number, { segments, heads }: DrawnHomeLoop): number {
  const pieces = Math.min(segments.length / 2, PIECES_ROOM)
  // A spare piece begins and ends at one point, the loop's first: a piece of no length draws nothing.
  const rest = segments[0] ?? NOWHERE
  const first = seat * PIECES_ROOM
  for (let piece = 0; piece < PIECES_ROOM; piece++) {
    const drawn = piece < pieces
    writePiece(sheaf.points, (first + piece) * PIECE_NUMBERS, drawn ? segments[2 * piece] : rest, drawn ? segments[2 * piece + 1] : rest)
  }
  for (let head = 0; head < HEADS_ROOM; head++) writeHead(sheaf.heads, (seat * HEADS_ROOM + head) * HEAD_NUMBERS, heads[head])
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

const NO_SHADOWS = new Float32Array(0)

/**
 * Writes the shadow of a loop into its room: its pieces, their colour, and how far along its stretch each piece
 * begins and ends. A piece that begins where the piece before it ended goes on along that stretch; every other
 * begins a stretch of its own at 0, so the dashes of a stretch begin where it begins, whatever was written
 * before it. The first shadow of a sheaf makes the room of all; a loop that lies flat has none, and its sheaf
 * lets the room go. Returns how many pieces the shadow has there.
 */
function writeShadow(sheaf: LoopSheaf, seat: number, shadow: LoopShadow | undefined): number {
  if (!shadow) {
    for (const [name] of SHADOW_ARRAYS) sheaf[name] = NO_SHADOWS
    return 0
  }
  if (!holdsShadows(sheaf)) lengthen(sheaf, SHADOW_ARRAYS, roomOf(sheaf))
  const { shadows, shadowColours, shadowDistances } = sheaf
  const pieces = Math.min(shadow.pieces.length / 2, SHADOW_ROOM)
  const rest = shadow.pieces[0] ?? NOWHERE
  const [red, green, blue] = linearColor(shadow.color)
  const first = seat * SHADOW_ROOM
  let before = NOWHERE
  let along = 0
  for (let piece = 0; piece < SHADOW_ROOM; piece++) {
    const drawn = piece < pieces
    const from = drawn ? shadow.pieces[2 * piece] : rest
    const to = drawn ? shadow.pieces[2 * piece + 1] : rest
    const goesOn = piece > 0 && from.x === before.x && from.y === before.y && from.z === before.z
    const begins = goesOn ? along : 0
    along = begins + Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z)
    before = to
    const at = (first + piece) * PIECE_NUMBERS
    writePiece(shadows, at, from, to)
    for (let end = 0; end < PIECE_NUMBERS; end += COLOUR_NUMBERS) {
      shadowColours[at + end] = red
      shadowColours[at + end + 1] = green
      shadowColours[at + end + 2] = blue
    }
    shadowDistances[(first + piece) * DISTANCE_NUMBERS] = begins
    shadowDistances[(first + piece) * DISTANCE_NUMBERS + 1] = along
  }
  return pieces
}

/** The one arrowhead that every traveller is stood as, one after another, before its matrix is written. */
const traveller: HeadPlacement = { kind: 'arrow', at: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 0 }, length: 0, width: 0, thickness: 0 }

/** Where a loop is measured for how many travellers it carries: its middle, on its layer. */
const middle: Vec3 = { x: 0, y: 0, z: 0 }

/**
 * How many travellers a loop carries: as many as lie end to end along half its length, each as long as `least`,
 * the least that a traveller is drawn at where the loop stands. Never more than a loop with room carries, and
 * never fewer than one. A loop that has travellers at all is longer than three of them at their own size, so only
 * their least on the screen makes a loop carry fewer.
 */
const carriedBy = (laid: LaidHomeLoop, least: number): number => Math.max(1, Math.min(TRAVELLERS_ROOM, Math.floor(laid.rx / Math.max(least, 1e-6))))

/**
 * Places the travellers of a sheaf for a frame: writes the matrix of each into `matrices`, sixteen numbers each,
 * in the rooms of its loops. `lapOf` says how much of a lap is behind the first traveller of a loop of these
 * seconds, 0 up to 1 (the clock's): a shorter loop is further round. Traveller k of a loop is k parts of a lap
 * ahead of that, so they stand evenly apart; a loop that is not the first of its home is its share of a lap
 * behind (`shareLap`), so the loops of one home begin apart. A
 * loop that is short on the screen carries fewer (`carriedBy`, asked once a loop, at its middle): the last go
 * first and those that stay keep their places. A traveller has its tip on the line, turned as the house turns an
 * arrowhead that points that way: across the line and level, along it, and thin; one that lies flat is thin from
 * above, one on an arch climbs with it. One that is shorter than `least` says is grown back from its tip to that
 * length, as far as its line runs back under it (`travellerAt`). `least` is asked for a loop by its middle alone,
 * and for a traveller by its tip and the way it points. One that has no place now has no size. Only numbers are
 * written: nothing is made.
 */
export function placeTravellers(sheaf: LoopSheaf, lapOf: (lapSeconds: number) => number, least: LeastLength, matrices: Float32Array): void {
  for (let seat = 0; seat < sheaf.ids.length; seat++) {
    const { laid, lapSeconds, shown, height, arch, behind } = sheaf.travelled[seat]
    const lap = lapOf(lapSeconds)
    middle.x = laid.centre.x
    middle.y = height
    middle.z = laid.centre.z
    const carried = carriedBy(laid, least(middle))
    for (let k = 0; k < TRAVELLERS_ROOM; k++) {
      const first = (seat * TRAVELLERS_ROOM + k) * TRAVELLER_NUMBERS
      const place = lap - behind + k / TRAVELLERS_ROOM
      matrices.fill(0, first, first + TRAVELLER_NUMBERS)
      matrices[first + 15] = 1
      if (k >= carried || !travellerAt(laid, shown, place - Math.floor(place), height, traveller, arch, least)) continue
      const { at, direction } = traveller
      // How much of its direction is level: all of it where it lies flat.
      const level = direction.y === 0 ? 1 : Math.hypot(direction.x, direction.z) || 1
      matrices[first] = (direction.z / level) * traveller.width
      matrices[first + 2] = (-direction.x / level) * traveller.width
      matrices[first + 4] = direction.x * traveller.length
      matrices[first + 6] = direction.z * traveller.length
      matrices[first + 9] = -level * traveller.thickness
      if (direction.y !== 0) {
        matrices[first + 5] = direction.y * traveller.length
        matrices[first + 8] = ((direction.x * direction.y) / level) * traveller.thickness
        matrices[first + 10] = ((direction.z * direction.y) / level) * traveller.thickness
      }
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

const sameStorey = (one: Storey, other: Storey): boolean => one.room === other.room && one.plane === other.plane && one.floor === other.floor
const sameFeet = (one: readonly PassedFoot[], other: readonly PassedFoot[]): boolean =>
  one.length === other.length && one.every((foot, at) => foot.top === other[at].top && foot.base === other[at].base && sameStorey(foot.on, other[at].on))

/** Whether the hops of two loops stand on tops as high and rise under as much room, or neither loop passes a shape. */
const samePassed = (one: PassedHeights | undefined, other: PassedHeights | undefined): boolean =>
  one === other ||
  (one !== undefined && other !== undefined && sameFeet(one.out, other.out) && sameFeet(one.back, other.back) && sameStorey(one.home, other.home) && sameStorey(one.end, other.end))

/** Whether two arches stand as high as each other, over ends whose bases stand as high, or neither loop has one. */
const sameArch = (one: ArchHeights | null, other: ArchHeights | null): boolean =>
  one === other ||
  (one !== null && other !== null && one.endTop === other.endTop && one.homeTop === other.homeTop && one.rise === other.rise && one.endBase === other.endBase)

/**
 * What was last drawn of a loop, and from what; `wears`: the colour of the mark it was written in, null for its
 * own. `trip`: the trip that stood as an arch when it was drawn. `turnedTo`: how far the switch between the views
 * had come when its room was last written, 0 as it is taken; `switched`: what it needs for a switch, from the
 * first frame of one on.
 */
interface Kept extends LoopToDraw {
  drawn: DrawnHomeLoop
  sheaf: LoopSheaf
  wears: Color | null
  trip: LoopTrip
  turnedTo: number
  switched?: Switched
}

/** An upright piece of a shadow: which piece it is, which of its six numbers is the height of its end off the floor, and the heights of its two ends. */
interface Upright {
  piece: number
  end: 1 | 4
  floor: number
  reaches: number
}

/** A line that turns in a switch: the one arch of a trip or one of its hops (`of`), as the line that it is between the views, with the piece of its loop's room at which that line begins. */
interface Turning {
  rising: RisingWayBack
  from: number
  of: DrawnHop
}

/**
 * The lines of a drawn loop that turn in a switch. The one arch of a trip is the last of its pieces, and of pieces
 * that did not all fit, the last of its room. The hops of a trip are its pieces from the first on, one hop after
 * another, each cut as it is drawn: a hop that did not fit whole in the room does not turn, and none after it.
 */
function turningOf(laid: LaidHomeLoop, { arch, height, segments }: DrawnHomeLoop): Turning[] {
  if (!arch || arch.away) return []
  const written = Math.min(segments.length / 2, PIECES_ROOM)
  if (!arch.hops) {
    const rising = risingWayBack(laid, arch.outside, arch.heights, height, Math.PI / piecesOfHalf(laid))
    return [{ rising, from: written - risenPieces(rising), of: arch }]
  }
  const turning: Turning[] = []
  let from = 0
  for (const hop of arch.hops) {
    const rising = risingWayBack(laid, hop.outside, hop.heights, height, hopStep(laid, hop.outside))
    if (from + risenPieces(rising) > written) break
    turning.push({ rising, from, of: hop })
    from += risenPieces(rising)
  }
  return turning
}

/** Lets the lines that turn go: the trip is drawn and travelled as it stands at rest. */
function settle(arch: ArchedWayBack | undefined): void {
  if (!arch) return
  delete arch.rising
  if (arch.hops) for (const hop of arch.hops) delete hop.rising
}

/**
 * What a loop that stands as an arch needs for the switch between the views beside its drawing, worked out once:
 * what the flat view draws of it, the lines of the trip that stands that turn (none where it has no arch), where
 * its arrowheads go, the upright pieces of its shadow, and the colour of its shadow as the linear numbers a
 * vertex is coloured by.
 */
interface Switched {
  lying: DrawnHomeLoop
  turning: readonly Turning[]
  heads: SwitchHeads
  uprights: Upright[]
  shadow: ArrayLike<number>
}

function switchedOf({ laid, home, end, color, background, level, drawn, trip, hidden }: Kept): Switched {
  const { arch, height } = drawn
  const pieces = drawn.shadow?.pieces ?? []
  const uprights: Upright[] = []
  for (let piece = 0; piece < Math.min(pieces.length / 2, SHADOW_ROOM); piece++) {
    const [from, to] = [pieces[2 * piece], pieces[2 * piece + 1]]
    // The pieces of the dashed line lie at one height; an upright piece has one end on the floor of the loop.
    if (from.y === to.y) continue
    uprights.push(from.y === height ? { piece, end: 4, floor: from.y, reaches: to.y } : { piece, end: 1, floor: to.y, reaches: from.y })
  }
  return {
    lying: drawnHomeLoop(laid, home, end, color, background, level, hidden),
    turning: turningOf(laid, drawn),
    heads: switchHeads(laid, home, end, arch, trip, hidden),
    uprights,
    shadow: linearColor(drawn.shadow?.color ?? drawn.color),
  }
}

/** The one arrowhead that each of the two of a loop is stood as for a moment of the switch, before its numbers are written. */
const sliding: HeadPlacement = { kind: 'arrow', at: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 0 }, length: 0, width: 0, thickness: 0 }

/**
 * Writes a loop into its room as it is at `flat` of the switch between the views, strictly between the two: the
 * trip that stands as the lines that turn (its one arch, or each of its hops), its two arrowheads on their way,
 * each upright piece of its shadow as far as it has grown from the floor, and over the `shadows` pieces of its
 * shadow the colour between the one its loop wears and the shadow's own. The dashed line on the floor is not
 * moved. The arrowhead of the trip that rises is on the line over its angle: where that angle lies under a shape
 * that the trip passes it is not drawn. Returns the highest point of its line.
 */
function writeSwitch(sheaf: LoopSheaf, seat: number, { laid, drawn }: Kept, { turning, heads, uprights, shadow }: Switched, flat: number, shadows: number): number {
  const stood = 1 - flat
  let top = drawn.height
  for (const { rising, from, of } of turning) {
    of.rising = rising
    top = Math.max(top, writeRisen(rising, flat, sheaf.points, (seat * PIECES_ROOM + from) * PIECE_NUMBERS))
  }
  const tip = slideAngle(heads.rises, flat)
  const rising = tip === null ? undefined : risingOver(drawn.arch, tip)
  writeHead(sheaf.heads, seat * HEADS_ROOM * HEAD_NUMBERS, headAtSwitch(laid, heads.lies, flat, drawn.height, sliding) ? sliding : undefined)
  writeHead(sheaf.heads, (seat * HEADS_ROOM + 1) * HEAD_NUMBERS, rising && headAtSwitch(laid, heads.rises, flat, drawn.height, sliding, rising) ? sliding : undefined)
  for (const { piece, end, floor, reaches } of uprights) {
    const at = seat * SHADOW_ROOM + piece
    sheaf.shadows[at * PIECE_NUMBERS + end] = floor + stood * (reaches - floor)
    sheaf.shadowDistances[at * DISTANCE_NUMBERS + 1] = sheaf.shadowDistances[at * DISTANCE_NUMBERS] + stood * Math.abs(reaches - floor)
  }
  // The first colour of its room is the one the loop wears: its own, or the mark's.
  const worn = seat * PIECES_ROOM * PIECE_NUMBERS
  const first = seat * SHADOW_ROOM * PIECE_NUMBERS
  for (let at = 0; at < shadows * PIECE_NUMBERS; at++) sheaf.shadowColours[first + at] = flat * sheaf.colours[worn + (at % COLOUR_NUMBERS)] + stood * shadow[at % COLOUR_NUMBERS]
  return top
}

/** The highest point of the line of a drawn loop. */
const topOf = (drawn: DrawnHomeLoop): number => drawn.segments.reduce((most, point) => Math.max(most, point.y), drawn.height)

/**
 * What is drawn of a loop: flat, or with one trip as an arch where it has the heights of one. The trip is the one
 * that the stage is told (`archedTrip`) where none is handed.
 */
export const drawLoop = ({ laid, home, end, color, background, level, arch, passed, hidden }: Omit<LoopToDraw, 'id' | 'slot'>, trip: LoopTrip = archedTrip()): DrawnHomeLoop =>
  arch ? archedHomeLoop(laid, home, end, color, background, level, arch, trip, passed, hidden) : drawnHomeLoop(laid, home, end, color, background, level, hidden)

export function createHomeLoopSheaves(): HomeLoopSheaves {
  const sheaves = new Map<string, LoopSheaf>()
  const standing = new Map<ID, LoopStanding>()
  const kept = new Map<ID, Kept>()
  const writes = { points: 0, colours: 0 }

  const stand = (sheaf: LoopSheaf, id: ID, seat: number, { pieces, heads, shadows }: Pick<LoopStanding, 'pieces' | 'heads' | 'shadows'>) =>
    standing.set(id, { sheaf: sheaf.key, firstPiece: seat * PIECES_ROOM, pieces, firstHead: seat * HEADS_ROOM, heads, firstShadow: seat * SHADOW_ROOM, shadows })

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
      if (was) stand(sheaf, moved, seat, was)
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
      shadows: NO_SHADOWS,
      shadowColours: NO_SHADOWS,
      shadowDistances: NO_SHADOWS,
      written: 0,
      tinted: 0,
      flat: 0,
    }
    sheaves.set(key, made)
    return made
  }

  /** The room of a loop in a sheaf it is new to. */
  const enter = (sheaf: LoopSheaf, id: ID): number => {
    if (sheaf.ids.length === roomOf(sheaf)) grow(sheaf)
    return sheaf.ids.push(id) - 1
  }

  const take = (loops: readonly LoopToDraw[], mark: HomeLoopMark | null = null, lit: HomeLoopMark | null = null): void => {
    const here = new Set<ID>()
    // Asked once for all of them: a loop that stands as an arch is drawn anew when the other trip is to stand.
    const trip = archedTrip()
    const changed: { loop: LoopToDraw; key: string; drawn: DrawnHomeLoop; wears: Color | null; places: boolean; colours: boolean }[] = []
    for (const loop of loops) {
      const was = kept.get(loop.id)
      const key = JSON.stringify([loop.slot, loop.home.layerId, loop.end.layerId])
      const lies = was !== undefined && was.laid === loop.laid && was.home === loop.home && was.end === loop.end && was.level === loop.level && sameArch(was.arch, loop.arch) && samePassed(was.passed, loop.passed) && was.hidden === loop.hidden && (loop.arch === null || was.trip === trip)
      const tinted = was !== undefined && was.color === loop.color && was.background === loop.background
      const stays = was?.sheaf.key === key
      const wears = [mark, lit].find((one) => one?.id === loop.id)?.color ?? null
      const marked = was?.wears === wears
      if (was && lies && tinted && marked && stays) {
        // Its share of the lap goes with the loops of its home: one number is kept, and nothing of the loop is written.
        was.sheaf.travelled[seatOf(loop.id)].behind = loop.behind ?? 0
        here.add(loop.id)
        continue
      }
      const drawn = was && lies && tinted ? was.drawn : drawLoop(loop, trip)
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
      const before = kept.get(loop.id)
      const switched = before?.drawn === drawn ? before.switched : undefined
      // It is written as it is at rest: a switch that is under way turns it again in its next frame.
      settle(drawn.arch)
      const seat = was ? seatOf(loop.id) : enter(sheaf, loop.id)
      if (places) writes.points++
      if (colours) writes.colours++
      const pieces = places ? writePlaces(sheaf, seat, drawn) : (was?.pieces ?? 0)
      if (colours) writeColours(sheaf, seat, wears ?? drawn.color)
      // The shadow is in its own colour whatever its loop wears, and is written with either: its colour is of both.
      const shadows = writeShadow(sheaf, seat, drawn.shadow)
      stand(sheaf, loop.id, seat, { pieces, heads: Math.min(drawn.heads.length, HEADS_ROOM), shadows })
      sheaf.travelled[seat] = { laid: loop.laid, lapSeconds: lapSecondsOf(loop.laid), shown: drawn.shown, height: drawn.height, top: topOf(drawn), behind: loop.behind ?? 0, ...(drawn.arch && { arch: drawn.arch }) }
      kept.set(loop.id, { ...loop, drawn, sheaf, wears, trip, turnedTo: 0, ...(switched && { switched }) })
    }
    for (const sheaf of [...sheaves.values()]) if (sheaf.ids.length === 0) sheaves.delete(sheaf.key)
  }

  /** Writes a loop that stands as an arch into its room as it is at `flat` of the switch, and keeps true where it stands and how high. */
  const turnLoop = (one: Kept, flat: number): void => {
    const { id, drawn, sheaf } = one
    const seat = seatOf(id)
    const stands = standing.get(id)
    if (!stands) return
    const travelled = sheaf.travelled[seat]
    if (flat === 0) {
      settle(drawn.arch)
      stand(sheaf, id, seat, { pieces: writePlaces(sheaf, seat, drawn), heads: Math.min(drawn.heads.length, HEADS_ROOM), shadows: writeShadow(sheaf, seat, drawn.shadow) })
      travelled.top = topOf(drawn)
    } else {
      const switched = (one.switched ??= switchedOf(one))
      if (flat < 1) {
        // Before the first frame between the two views its room may hold the flat drawing: the pieces beside the trip that rises are those of the 3D view.
        if (one.turnedTo === 1) stand(sheaf, id, seat, { pieces: writePlaces(sheaf, seat, drawn), heads: Math.min(drawn.heads.length, HEADS_ROOM), shadows: stands.shadows })
        travelled.top = writeSwitch(sheaf, seat, one, switched, flat, stands.shadows)
        sheaf.written++
      } else {
        // The camera has arrived in the flat view: the flat drawing, to the number, until the arrays are taken anew.
        for (const { rising, of } of switched.turning) {
          rising.flat = 1
          of.rising = rising
        }
        stand(sheaf, id, seat, { pieces: writePlaces(sheaf, seat, switched.lying), heads: Math.min(switched.lying.heads.length, HEADS_ROOM), shadows: stands.shadows })
        travelled.top = drawn.height
      }
    }
    one.turnedTo = flat
    sheaf.tinted++
    writes.points++
  }

  const turn = (flat: number): void => {
    for (const sheaf of sheaves.values()) sheaf.flat = flat
    for (const one of kept.values()) if (one.drawn.shadow && one.turnedTo !== flat) turnLoop(one, flat)
  }

  return { sheaves, standing, writes, take, turn }
}
