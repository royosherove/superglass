import type { MovingItem, RestingItem, RunFrame, StationNow } from '../../factory/engine'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { inkFor } from '../../model/colors'
import { nodeBaseY, nodeStandingTopY, rotateLocal } from '../../model/geometry'
import type { ArchDocument, EdgeItem, ID, NodeItem, RunSpan, WorkKindId, WorkMark } from '../../model/types'
import { ringAndForm } from '../../workMark/forms'
import { formatCount } from '../flow/counterBadge'
import { createConnectorFade, FAINTEST, GHOST_SCALE } from '../flow/flowFade'
import type { ConnectorFade, FlowFade } from '../flow/flowFade'
import { linearColor } from '../flow/packetBuffers'
import { routeTable, sampleRoute } from '../flow/routeTable'
import type { RouteTable } from '../flow/routeTable'

/**
 * Where the work of a run stands on the stage, and the flat arrays the GPU draws it from
 * (docs/design/ai-factory-core.md, 5.3, "The work").
 *
 * An item is a small tile in its kind's colour with its kind's glyph: a piece of work 18 units across, a call
 * 11. Moving items ride their connector's route. Resting items stand at their shape: those in line in a row
 * beside the way in, the next one nearest the door; those being worked on in a row on the shape's north edge;
 * those held beside its north-east corner, each with a mark for the reason. A batch carries its count, a lap
 * beyond the first its number, the followed piece of work a ring.
 *
 * Pure number crunching with no three.js and no DOM, written to allocate nothing per frame.
 */

/** How wide a piece of work is drawn, in world units, and a call. */
export const ITEM_SIZE = 18
export const CALL_SIZE = 11
/**
 * On screen a tile is as wide as it is in the world at the zoom, but never under its floor nor over its
 * ceiling, in pixels of the stage (docs/design/ai-factory-spec.md, 6.4): a piece of work 9 to 28, a call 6 to
 * 17. Zoomed far out the work can still be found and counted; zoomed far in it does not cover the drawing.
 */
export const WORK_LEAST_PIXELS = 9
export const WORK_MOST_PIXELS = 28
export const CALL_LEAST_PIXELS = 6
export const CALL_MOST_PIXELS = 17
/**
 * A tile's glyph is printed from this many pixels across up. Under that a glyph is a smudge, and the tile is
 * its kind's colour alone (the legend says which kind a colour is).
 */
export const GLYPH_FROM_PIXELS = 14
/**
 * Where the glyph is gone altogether: a tile of 13 px or less is its colour alone, as 6.4 has it. The glyph
 * fades over the one pixel between the two, so that it does not snap in and out as the view is zoomed.
 */
export const GLYPH_GONE_PIXELS = 13
/**
 * A tile with a half-size under this is a call: between a call's (5.5) and that of a piece of work on a layer
 * that is a ghost, where work is drawn at eight tenths of its size (7.2).
 */
export const CALL_HALF_BELOW = (CALL_SIZE + ITEM_SIZE * GHOST_SCALE) / 4

/**
 * Half the width a tile is drawn at on screen, in pixels of the stage: `half` is its half-size in the world,
 * `pixelsPerUnit` how many pixels of the stage one world unit covers where it stands. What the shader of the
 * work does (`itemMeshes.ts`), for whoever has to know on the processor: the pointer, a plate pinned to a tile.
 */
export function tileHalfOnScreen(half: number, pixelsPerUnit: number): number {
  const call = half < CALL_HALF_BELOW
  const least = (call ? CALL_LEAST_PIXELS : WORK_LEAST_PIXELS) / 2
  const most = (call ? CALL_MOST_PIXELS : WORK_MOST_PIXELS) / 2
  const natural = half * pixelsPerUnit
  return natural < least ? least : natural > most ? most : natural
}

/** How strongly a tile's glyph is printed, 0 to 1, when the tile is `across` pixels of the stage wide. */
export function glyphStrength(across: number): number {
  const t = (across - GLYPH_GONE_PIXELS) / (GLYPH_FROM_PIXELS - GLYPH_GONE_PIXELS)
  const x = t <= 0 ? 0 : t >= 1 ? 1 : t
  return x * x * (3 - 2 * x)
}

/** A tile is found this far in front of what it is drawn over, in world units along the pointer's ray. */
const FOUND_BEFORE = 1

/**
 * How far along the pointer's ray a tile is found. It is drawn `tileAt` along the ray, and the ray meets, at
 * `under`, things that take the pointer and that the work is drawn over (the name tab of a layer: see-through,
 * and drawn before the work). What is seen on top is what is pointed at: the tile is found just in front of the
 * nearest of them that lies in front of it, and where none does, where it is.
 */
export function foundBefore(tileAt: number, under: readonly number[]): number {
  let at = tileAt
  for (const other of under) if (other <= at) at = Math.max(0, other - FOUND_BEFORE)
  return at
}
/** Space between two tiles that stand side by side. */
export const ITEM_GAP = 3
/** From one tile of a row to the next. */
export const ITEM_PITCH = ITEM_SIZE + ITEM_GAP
/**
 * At most this many are drawn at a shape, all told: its line, the work on it, the work held beside it and the
 * tile for the work inside its own diagram. The rest is a count: where more stand there than that, the last
 * tile of the line says how many more ("+28"), whatever the lens (docs/design/ai-factory-spec.md, 6.4).
 */
export const MAX_AT_SHAPE = 12
/** A line wraps into a second row after this many, or sooner beside a short connector. */
export const LINE_ROW = 6
/** The fewest a row of a line holds, however short the connector it stands beside. */
export const LINE_ROW_LEAST = 3
/** Those held stand this many to a row. */
export const HELD_ROW = 4
/** Between the shape's outline and the first in line. */
export const DOOR_CLEAR = 4
/**
 * The same at a door in the shape's north side: there the line begins beyond the work being done on the
 * shape's north edge and the badge above it, which would otherwise stand on the first in line.
 */
export const DOOR_CLEAR_NORTH = 46
/** Between the connector's line and the row that stands beside it. */
const LINE_ASIDE = 5
/** The far end of the connector a line stands beside is left clear for this far: where work sets out. */
const LINE_KEEP_CLEAR = 28
/** How far the tiles being worked on reach onto the shape from its north edge. */
const WORK_INSET = 3
/** A tile's lower edge is held this far above what it stands on. */
const LIFT = 1.5
/** A count, a lap or a reason is a small disc on a corner of its tile: its radius and its place, in tile half-sizes. */
const CHIP_HALF = 0.56
const CHIP_REACH = 0.86
/**
 * The count of the rest ("+28", "+1.2k") is a number of several characters, and it is what a person looks for
 * where a line is long: its chip is a lozenge, wider than it is tall, so that the number can be read at the
 * size work is usually seen at (in a disc on a corner it could not). It lies on the upper edge of its tile,
 * where it covers no neighbour in the row and nothing stands beyond the last tile; over a count or a mark the
 * tile carries on an upper corner, above those. How tall it is and how far its middle is from the tile's, in
 * tile half-sizes.
 */
const REST_HALF = 0.68
const REST_REACH = 0.75 + REST_HALF
/**
 * And it is a number to be read like the other words on the stage: on screen its lozenge is never under this
 * many pixels of the stage tall, which prints its number as tall as the 10 px words of a tag, however small its
 * tile is drawn. From there up it keeps its share of its tile.
 */
export const REST_LEAST_PIXELS = 15

/**
 * How tall the count of the rest is on screen, in pixels of the stage, on a tile drawn `tileAcross` pixels
 * wide: what the shader of the work does (`itemMeshes.ts`).
 */
export function restTallOnScreen(tileAcross: number): number {
  return Math.max(REST_LEAST_PIXELS, REST_HALF * tileAcross)
}
/** Over a count or a mark of the tile's own it lies this far clear of them, in tile half-sizes. */
const REST_CLEAR = 0.06
/** The colour of the disc a lap's number stands on: the warn tone, since a lap is rework. */
const LAP_COLOR = '#ffb627'
/** The colour of the tile that stands for the work inside a shape's own diagram. */
const INSIDE_COLOR = '#8a94a6'
/** Floats per sprite in the arrays below. */
export const SPRITE_FLOATS = 16

/**
 * The mark of a held item, by why it is held: a glyph id (src/glyphs, or one of the run's own in `marks.ts`).
 * Each says what the work waits for, not only that something is wrong: an hourglass (an answer), a plug (a
 * machine), a moon (closed), a puzzle piece (the other parts), a stack (a batch), coins (the budget), a bolt
 * (a crash). The Observe dock strokes the same marks on its bars.
 */
export const REASON_GLYPHS: Record<NonNullable<RunSpan['reason']>, string> = {
  answer: 'hourglass',
  machine: 'plug',
  hours: 'moon',
  parts: 'puzzle',
  batch: 'boxes',
  budget: 'coins',
  crash: 'zap',
  timer: 'hourglass',
}
/** The glyph of the tile that stands for the work inside a shape's own diagram. */
export const INSIDE_GLYPH = 'custom:explode'

export interface ItemBuffers {
  /** Most sprites these arrays hold. A tile is one sprite; each count, lap or reason on it is one more. */
  capacity: number
  /**
   * Per sprite, in the order they are drawn (the farthest first): centre x, y, z and half-size; shift from the
   * centre in the view's plane (x, y), atlas cell and the half-size of the tile a chip belongs to (0 for a
   * tile itself); linear RGB and opacity; linear RGB of what is printed on it, and last, for a tile, its ring
   * and its form as one number (`ringAndForm` of workMark/forms.ts: odd where it wears the ring, so whoever
   * wants the ring alone reads it mod 2), and for a chip how wide it is for its height (0: a disc).
   */
  data: Float32Array
  /** The same sprites as they were found, before they were put in drawing order. */
  staged: Float32Array
  depth: Float32Array
  /** The staged index of each drawn sprite. */
  order: Uint32Array
  /**
   * Per staged sprite, what the pointer finds there: the item it is the tile of; -1 for nothing (a chip); or,
   * for the tile of the work inside a shape's own diagram, `doorwayCode` of that shape's place in `doorways`.
   */
  item: Int32Array
  /** Per staged sprite: the piece of work its item belongs to. */
  case: Int32Array
  /** The shapes whose tile for the work inside them was staged for this picture, in the order they were. */
  doorways: ID[]
}

/** What `ItemBuffers.item` holds for the tile of the work inside the shape at `index` of `doorways`, and back. */
export function doorwayCode(index: number): number {
  return -2 - index
}
export function doorwayIndex(code: number): number {
  return code <= -2 ? -2 - code : -1
}

export function createItemBuffers(capacity: number): ItemBuffers {
  return {
    capacity,
    data: new Float32Array(capacity * SPRITE_FLOATS),
    staged: new Float32Array(capacity * SPRITE_FLOATS),
    depth: new Float32Array(capacity),
    order: new Uint32Array(capacity),
    item: new Int32Array(capacity),
    case: new Int32Array(capacity),
    doorways: [],
  }
}

/** Room for this many sprites: a power of two, so a growing run does not rebuild the buffers every frame. */
export function spriteCapacity(sprites: number): number {
  let capacity = 256
  while (capacity < sprites && capacity < 65536) capacity *= 2
  return capacity
}

/**
 * The most sprites a picture can need: every tile with a count, a lap and a reason, and for every shape the
 * tile of the work inside it with its count, and the counts of the work that stands there undrawn, one for each
 * of its three rows.
 */
export function spritesFor(frame: RunFrame): number {
  return frame.moving.length * 3 + frame.resting.length * 4 + frame.stations.size * 5
}

/* ------------------------------------------------------------------ places */

/** Where the line of a shape stands: at its door, on the side work arrives from. */
export interface Door {
  /** The connector the line stands beside, sampled; null when no hand-off arrives: the row runs straight out. */
  table: RouteTable | null
  /** Where work arrives at the shape. */
  x: number
  y: number
  z: number
  /** Away from the shape, back the way work comes (a unit vector on the layer's plane). */
  outX: number
  outZ: number
  /** To the side of the way in on which the line stands (a unit vector on the layer's plane). */
  sideX: number
  sideZ: number
  /** How many stand in one row before the line wraps. */
  perRow: number
  /** Between the shape's outline and the first in line. */
  clear: number
}

const spot = new Float32Array(3)
const ahead = new Float32Array(3)
const behind = new Float32Array(3)

/**
 * The side of the way in a line stands on, for work travelling in direction (dx, dz): its left, except where
 * that is the south. A name written under a shape lies to the south, and so does the reader's eye in the 3D
 * view as it opens: a row to the north stays clear of both.
 */
export function lineSide(dx: number, dz: number): { x: number; z: number } {
  let x = dz
  let z = -dx
  if (z > 1e-3) {
    x = -x
    z = -z
  }
  return { x, z }
}

/** How many stand in one row of a line beside a connector of this length, the first of them `clear` from the shape. */
export function lineRow(routeLength: number, clear = DOOR_CLEAR): number {
  const room = Math.floor((routeLength - LINE_KEEP_CLEAR - clear) / ITEM_PITCH)
  return Math.max(LINE_ROW_LEAST, Math.min(LINE_ROW, room))
}

/** How far from the shape's outline its line begins, for a door that faces (outX, outZ). */
export function doorClear(node: NodeItem, outX: number, outZ: number): number {
  const north = rotateLocal(node, 0, -1)
  return outX * north.x + outZ * north.z > 0.7 ? DOOR_CLEAR_NORTH : DOOR_CLEAR
}

/**
 * The connectors that arrive at each shape, in the order a line would choose among them: hand-offs before
 * calls and the rest (`handsOn` says which is which: the runtime's reading of a connector's role), and of those
 * the ones that come along the shape's own layer before the ones that come down or up to it (a line cannot
 * stand beside a riser). A line stands beside the first that has a route, and a sign of what work waits for at
 * the south corner away from it (`waitSpot`).
 */
export function arrivalsOf(doc: ArchDocument, handsOn: (edgeId: ID) => boolean): Map<ID, EdgeItem[]> {
  const ranked: Array<{ edge: EdgeItem; rank: number }> = []
  for (const edge of Object.values(doc.edges)) {
    const from = doc.nodes[edge.source.nodeId]
    const to = doc.nodes[edge.target.nodeId]
    if (!from || !to) continue
    ranked.push({ edge, rank: (handsOn(edge.id) ? 0 : 2) + (from.layerId === to.layerId ? 0 : 1) })
  }
  // A stable sort: connectors of one rank stay in the document's order.
  ranked.sort((a, b) => a.rank - b.rank)
  const arrivals = new Map<ID, EdgeItem[]>()
  for (const { edge } of ranked) {
    const list = arrivals.get(edge.target.nodeId)
    if (list) list.push(edge)
    else arrivals.set(edge.target.nodeId, [edge])
  }
  return arrivals
}

/**
 * The door of a shape: the end of the first hand-off that arrives at it (`arrivals`, in document order, the
 * hand-offs first), with the side its line stands on. A shape nothing arrives at has its door in the middle
 * of its west side, and its line runs out westward.
 */
export function doorOf(doc: ArchDocument, node: NodeItem, arrivals: readonly EdgeItem[], routes: ReadonlyMap<ID, RoutedEdge>): Door {
  for (const edge of arrivals) {
    const route = routes.get(edge.id)
    const table = route ? routeTable(route) : null
    if (!table || table.segments === 0) continue
    const points = table.points
    const end = table.segments * 3
    // The way work is travelling as it arrives: from the last sample that is not right on top of the end.
    let dx = 0
    let dz = 0
    for (let i = table.segments - 1; i >= 0; i--) {
      dx = points[end] - points[i * 3]
      dz = points[end + 2] - points[i * 3 + 2]
      if (Math.hypot(dx, dz) > 0.5) break
    }
    const length = Math.hypot(dx, dz)
    // A connector that comes straight down on the shape gives the line no direction: ask the next one.
    if (!(length > 0.5)) continue
    dx /= length
    dz /= length
    const side = lineSide(dx, dz)
    const clear = doorClear(node, -dx, -dz)
    return {
      table,
      x: points[end],
      y: points[end + 1],
      z: points[end + 2],
      outX: -dx,
      outZ: -dz,
      sideX: side.x,
      sideZ: side.z,
      perRow: lineRow(table.length, clear),
      clear,
    }
  }
  const west = rotateLocal(node, -node.size.width / 2, 0)
  const out = rotateLocal(node, -1, 0)
  const side = lineSide(-out.x, -out.z)
  return {
    table: null,
    x: node.position.x + west.x,
    y: nodeBaseY(doc, node) + Math.min(12, node.size.height / 2),
    z: node.position.z + west.z,
    outX: out.x,
    outZ: out.z,
    sideX: side.x,
    sideZ: side.z,
    perRow: LINE_ROW,
    clear: DOOR_CLEAR,
  }
}

/**
 * Where the item at `slot` of a line stands (0 is next): `out[0..2]`, the middle of where it stands on the
 * layer (the caller lifts the tile by half its height). The row runs back from the door along the way work
 * comes, beside the connector and following its bends; after `door.perRow` it wraps into a second row
 * further aside.
 */
export function lineSpot(door: Door, slot: number, out: Float32Array): void {
  const row = Math.floor(slot / door.perRow)
  const column = slot - row * door.perRow
  const back = door.clear + ITEM_SIZE / 2 + column * ITEM_PITCH
  const aside = LINE_ASIDE + ITEM_SIZE / 2 + row * ITEM_PITCH
  const table = door.table
  if (!table || !(table.length > 0)) {
    out[0] = door.x + door.outX * back + door.sideX * aside
    out[1] = door.y
    out[2] = door.z + door.outZ * back + door.sideZ * aside
    return
  }
  // Past the far end of a short connector the row carries straight on, the way the connector set out.
  const t = 1 - back / table.length
  const beyond = t < 0 ? -t * table.length : 0
  sampleRoute(table, t, spot, 0)
  const reach = 2 / table.length
  sampleRoute(table, Math.max(0, t) + reach, ahead, 0)
  sampleRoute(table, Math.max(0, t) - reach, behind, 0)
  let dx = ahead[0] - behind[0]
  let dz = ahead[2] - behind[2]
  const length = Math.hypot(dx, dz)
  let sideX = door.sideX
  let sideZ = door.sideZ
  if (length > 1e-3) {
    dx /= length
    dz /= length
    // The same side of the way as at the door: to the left of travel where the door's side is, else the right.
    const left = -door.outZ * door.sideX + door.outX * door.sideZ >= 0 ? 1 : -1
    sideX = dz * left
    sideZ = -dx * left
  } else {
    dx = -door.outX
    dz = -door.outZ
  }
  out[0] = spot[0] - dx * beyond + sideX * aside
  out[1] = spot[1]
  out[2] = spot[2] - dz * beyond + sideZ * aside
}

/** How many tiles stand side by side on the north edge of a shape this wide. */
export function workRow(width: number): number {
  return Math.max(1, Math.floor((width + ITEM_GAP) / ITEM_PITCH))
}

/**
 * Where the item at `index` of `count` being worked on stands, on the layer's plane: `out[0]` x, `out[2]` z.
 * A row centred on the shape's north edge, clear of a name on its face; more than fit side by side wrap
 * into rows further north.
 */
export function workSpot(node: NodeItem, index: number, count: number, out: Float32Array): void {
  const perRow = workRow(node.size.width)
  const row = Math.floor(index / perRow)
  const inRow = Math.min(perRow, count - row * perRow)
  const column = index - row * perRow
  const dx = (column - (inRow - 1) / 2) * ITEM_PITCH
  const dz = -node.size.depth / 2 + WORK_INSET - row * ITEM_PITCH
  const o = rotateLocal(node, dx, dz)
  out[0] = node.position.x + o.x
  out[2] = node.position.z + o.z
}

/** From the north edge of a shape up to the badge it wears, seen from straight above and seen from the side. */
const RISE_PLAN = 14
const RISE_STANDING = ITEM_SIZE + 10

/**
 * How far above the north edge of a shape its badge stands, in world units: over the rows of work that is
 * being done on the shape, however many there are. `plan`: seen from straight above.
 */
export function badgeRise(node: NodeItem, now: StationNow | null, plan: boolean): number {
  const working = Math.min(MAX_AT_SHAPE, (now?.working ?? 0) + (now && now.inside > 0 ? 1 : 0))
  const rows = Math.max(1, Math.ceil(working / workRow(node.size.width)))
  return (plan ? RISE_PLAN : RISE_STANDING) + (rows - 1) * ITEM_PITCH
}

/**
 * Where the held item at `index` stands, on the layer's plane: beside the shape's north-east corner, in rows
 * of `HELD_ROW` going east, the rows going north.
 */
export function heldSpot(node: NodeItem, index: number, out: Float32Array): void {
  const row = Math.floor(index / HELD_ROW)
  const column = index - row * HELD_ROW
  const dx = node.size.width / 2 + ITEM_GAP + ITEM_SIZE / 2 + column * ITEM_PITCH
  const dz = -node.size.depth / 2 + ITEM_SIZE / 2 - row * ITEM_PITCH
  const o = rotateLocal(node, dx, dz)
  out[0] = node.position.x + o.x
  out[2] = node.position.z + o.z
}

/* ------------------------------------------------------------------ the scene */

/** Where in the atlas a glyph or a short text is printed (`itemMeshes.ts`). */
export interface ItemCells {
  glyph: (id: string) => number
  text: (text: string) => number
}

export interface ItemView {
  /** A parallel camera looking straight down: a riser between two layers is a point, so work rides the plan. */
  plan: boolean
  eye: readonly [number, number, number]
  forward: readonly [number, number, number]
}

/** What the buffers are written from, besides the picture. */
export interface ItemScene {
  doc: ArchDocument
  routes: ReadonlyMap<ID, RoutedEdge>
  /** The connectors that arrive at each shape, hand-offs first. */
  arrivals: ReadonlyMap<ID, readonly EdgeItem[]>
  /** The colour and the glyph of a kind of work (`workKind`). */
  kind: (id: WorkKindId) => { color: string; glyph: string }
  /**
   * The mark a piece of work carries where the picture draws it (`src/workMark`): its tile is drawn in the
   * mark's colour, so that the colour says where it came from; with its kind's glyph, which says what it is,
   * unless the mark has a glyph of its own; and in the mark's form where it has one. Null from the function:
   * it carries none, and is drawn as its kind. Absent or null: no shape is marked.
   */
  mark?: ((piece: MovingItem | RestingItem) => WorkMark | null) | null
  cells: ItemCells
  /** The diagram's background is dark. */
  dark: boolean
  /** A shape, or a connector, that is on the stage: on a visible layer and not taken away by "show only". */
  nodeDrawn: (node: NodeItem) => boolean
  edgeDrawn: (edge: EdgeItem) => boolean
  /** How work on a connector and at a shape fades with its layer, as packets do (`layerFade.ts`); null: all in full. */
  edgeFade: ((edgeId: ID, out: ConnectorFade) => void) | null
  layerFade: ((layerId: ID, out: FlowFade) => void) | null
  /** The camera, for the order sprites are drawn in; null draws them as they come. */
  view: ItemView | null
  /**
   * How strongly a shape and a connector are drawn while something else is lit: the `emphasis` of their looks,
   * 1 as usual and less when stepped back. Work at a shape and on a connector is stepped back with it. Absent:
   * everything as usual.
   */
  nodeEmphasis?: ((nodeId: ID) => number) | null
  edgeEmphasis?: ((edgeId: ID) => number) | null
  /**
   * True for a shape whose sign of what work waits for says how many stand there: the rows at that shape then
   * carry no count of the rest, so that one number stands at a shape and not two that differ ("+356" by "368
   * wait"). Absent: every row says its rest.
   */
  counted?: ((nodeId: ID) => boolean) | null
}

export interface ItemCounts {
  /** Sprites to draw. */
  sprites: number
  /** Of them, the ones that are see-through. */
  faint: number
  /** Items that are in the picture and not drawn: their layer is hidden, out of focus, not revealed or not shown. */
  unseen: number
}

type Rgb = readonly [number, number, number]

const CACHE_LIMIT = 256
const tints = new Map<string, { fill: Rgb; ink: Rgb }>()

/** A colour and the ink that reads on it, in linear RGB. */
function tintOf(color: string): { fill: Rgb; ink: Rgb } {
  let tint = tints.get(color)
  if (!tint) {
    if (tints.size >= CACHE_LIMIT) tints.clear()
    tint = { fill: linearColor(color), ink: linearColor(inkFor(color)) }
    tints.set(color, tint)
  }
  return tint
}

const asked: ConnectorFade = createConnectorFade()
const onLayer: FlowFade = { strength: 1, scale: 1 }
const place = new Float32Array(3)

function unit(value: number): number {
  return value >= 1 ? 1 : value > 0 ? value : 0
}

/** One writer for a frame: remembers where the next sprite goes. */
interface Cursor {
  buffers: ItemBuffers
  scene: ItemScene
  count: number
  faint: number
}

/**
 * Stages one sprite. `tileHalf` is 0 for a tile, and for a chip the half-size of the tile it belongs to (`half`
 * is then half its height). `ring`: for a tile its ring and its form (`ringAndForm`: 1 is a tile as it comes
 * with a ring); for a chip how wide it is for its height (0: a disc).
 */
function stage(
  cursor: Cursor,
  x: number,
  y: number,
  z: number,
  half: number,
  shiftX: number,
  shiftY: number,
  cell: number,
  tileHalf: number,
  fill: Rgb,
  opacity: number,
  ink: Rgb,
  ring: number,
  item: number,
  caseId: number,
  nearer: number,
): void {
  const { buffers, scene } = cursor
  const n = cursor.count
  if (n >= buffers.capacity) return
  const at = n * SPRITE_FLOATS
  const s = buffers.staged
  s[at] = x
  s[at + 1] = y
  s[at + 2] = z
  s[at + 3] = half
  s[at + 4] = shiftX
  s[at + 5] = shiftY
  s[at + 6] = cell
  s[at + 7] = tileHalf
  s[at + 8] = fill[0]
  s[at + 9] = fill[1]
  s[at + 10] = fill[2]
  s[at + 11] = opacity
  s[at + 12] = ink[0]
  s[at + 13] = ink[1]
  s[at + 14] = ink[2]
  s[at + 15] = ring
  const view = scene.view
  // Farther along the camera's line of sight is drawn first; a chip counts as a hair nearer than its tile.
  buffers.depth[n] = view ? (x - view.eye[0]) * view.forward[0] + (y - view.eye[1]) * view.forward[1] + (z - view.eye[2]) * view.forward[2] - nearer : 0
  buffers.item[n] = item
  buffers.case[n] = caseId
  buffers.order[n] = n
  if (opacity < 1) cursor.faint++
  cursor.count = n + 1
}

const DARK_INK = linearColor('#16181d')
const LIGHT_INK = linearColor('#f5f7fb')

/** A tile with what it carries: its count, its lap, the mark of why it is held. */
function stageItem(
  cursor: Cursor,
  x: number,
  y: number,
  z: number,
  size: number,
  kind: WorkKindId,
  opacity: number,
  count: number,
  lap: number,
  followed: boolean,
  reason: RunSpan['reason'] | undefined,
  piece: MovingItem | RestingItem,
  caseId: number,
): void {
  const { scene } = cursor
  const look = scene.kind(kind)
  const mark = scene.mark?.(piece) ?? null
  const tint = tintOf(mark?.color ?? look.color)
  const half = size / 2
  stage(cursor, x, y, z, half, 0, 0, scene.cells.glyph(mark?.glyph ?? look.glyph), 0, tint.fill, opacity, tint.ink, ringAndForm(followed, mark?.form), piece.item, caseId, 0)
  const chip = half * CHIP_HALF
  const reach = half * CHIP_REACH
  // The count of a batch on the tile's upper right corner, in the diagram's ink.
  if (count > 1) {
    const fill = scene.dark ? LIGHT_INK : DARK_INK
    const ink = scene.dark ? DARK_INK : LIGHT_INK
    stage(cursor, x, y, z, chip, reach, reach, scene.cells.text(formatCount(count)), half, fill, opacity, ink, 0, -1, caseId, 0.01)
  }
  // The lap on its lower right corner.
  if (lap > 1) {
    const tone = tintOf(LAP_COLOR)
    stage(cursor, x, y, z, chip, reach, -reach, scene.cells.text(formatCount(lap)), half, tone.fill, opacity, tone.ink, 0, -1, caseId, 0.01)
  }
  // Why it is held on its upper left corner.
  if (reason) {
    const fill = scene.dark ? LIGHT_INK : DARK_INK
    const ink = scene.dark ? DARK_INK : LIGHT_INK
    stage(cursor, x, y, z, chip, -reach, reach, scene.cells.glyph(REASON_GLYPHS[reason]), half, fill, opacity, ink, 0, -1, caseId, 0.01)
  }
}

function sizeOf(item: Pick<MovingItem, 'call'>): number {
  return item.call ? CALL_SIZE : ITEM_SIZE
}

/** What work is doing at a shape, as a number: in line, being worked on, held. */
const IN_LINE = 0
const WORKED_ON = 1
const HELD = 2
const DOING: Record<RestingItem['doing'], number> = { waiting: IN_LINE, working: WORKED_ON, held: HELD }
/** What is known of one shape while its work is placed. */
interface AtShape {
  /** Looked up: `node` is the shape when work is drawn at it, else undefined. */
  ready: boolean
  node: NodeItem | undefined
  door: Door | null
  strength: number
  scale: number
  /** Pieces of work inside the shape's own diagram. */
  inside: number
  /**
   * By what the work is doing there (in line, being worked on, held), how many places it asks for: a line as
   * many as its last place, and one more for each piece of followed work that stands further back than any
   * place drawn.
   */
  asks: [number, number, number]
  /** Followed work in the line that stands further back than any place drawn. */
  far: number
  /** How many places each is given: the shape's twelve, shared between them (`shareRoom`). */
  gets: [number, number, number]
  /** Of those places, the last ones that go to followed work standing further back than that (`keepRoom`). */
  kept: [number, number, number]
  /** How many of those being worked on and of those held have been met so far, and of the followed ones further back. */
  met: [number, number, number]
  keptMet: [number, number, number]
  /** `gets` and `kept` have been worked out. */
  shared: boolean
  /** How many tiles of work are drawn at it in this picture (not the tile for the work inside), and how many of each row. */
  drawn: number
  drawnBy: [number, number, number]
  /**
   * The tiles that say how many more stand here than are drawn, one for each row (the line, those being worked
   * on, those held): the last tile of its row, so that a count stands on the row it counts. For each row: the
   * place of that tile among those doing the same (-1: no tile yet), where it is and its half-size, and whether
   * it carries a count or a mark of its own on an upper corner.
   */
  lastRank: [number, number, number]
  last: [Float32Array, Float32Array, Float32Array]
  lastBatch: [boolean, boolean, boolean]
}

const NO_ARRIVALS: readonly EdgeItem[] = []
const shapes = new Map<ID, AtShape>()
/** The records of earlier frames, used again: a frame makes no new ones once the busiest has been seen. */
const spareShapes: AtShape[] = []
let shapesUsed = 0

function shapeAt(all: Map<ID, AtShape>, id: ID): AtShape {
  let at = all.get(id)
  if (!at) {
    at = spareShapes[shapesUsed]
    if (!at) {
      at = {
        ready: false,
        node: undefined,
        door: null,
        strength: 1,
        scale: 1,
        inside: 0,
        asks: [0, 0, 0],
        far: 0,
        gets: [0, 0, 0],
        kept: [0, 0, 0],
        met: [0, 0, 0],
        keptMet: [0, 0, 0],
        shared: false,
        drawn: 0,
        drawnBy: [0, 0, 0],
        lastRank: [-1, -1, -1],
        last: [new Float32Array(4), new Float32Array(4), new Float32Array(4)],
        lastBatch: [false, false, false],
      }
      spareShapes[shapesUsed] = at
    } else {
      at.ready = false
      at.node = undefined
      at.door = null
      at.strength = 1
      at.scale = 1
      at.inside = 0
      at.far = 0
      at.shared = false
      at.drawn = 0
      for (let doing = 0; doing < 3; doing++) {
        at.asks[doing] = at.gets[doing] = at.kept[doing] = at.met[doing] = at.keptMet[doing] = at.drawnBy[doing] = 0
        at.lastRank[doing] = -1
        at.lastBatch[doing] = false
      }
    }
    shapesUsed++
    all.set(id, at)
  }
  return at
}

/** The followed work that rests somewhere in the picture: its shape, what it is doing there and its place. */
const followedAt: AtShape[] = []
const followedDoing: number[] = []
const followedPlace: number[] = []
let followedCount = 0

/**
 * Shares the places at a shape between its line, the work on it and the work held beside it, as the reader
 * shares its twelve: whoever asks for no more than an equal share gets all it asks for, and the others share
 * what is left equally, so none is crowded out. The tile for the work inside the shape takes one place first.
 */
function shareRoom(at: AtShape): void {
  const { asks, gets } = at
  let room = MAX_AT_SHAPE - (at.inside > 0 ? 1 : 0)
  let left = 0
  for (let doing = 0; doing < 3; doing++) {
    gets[doing] = 0
    if (asks[doing] > 0) left++
  }
  while (left > 0) {
    const share = Math.floor(room / left)
    let settled = 0
    let taken = 0
    for (let doing = 0; doing < 3; doing++) {
      if (gets[doing] > 0 || asks[doing] <= 0 || asks[doing] > share) continue
      gets[doing] = asks[doing]
      taken += asks[doing]
      settled++
    }
    if (settled === 0) {
      // None asks for as little as an equal share: each gets one, and the first of them what is left over.
      let spare = room - share * left
      for (let doing = 0; doing < 3; doing++) if (gets[doing] === 0 && asks[doing] > 0) gets[doing] = share + (spare-- > 0 ? 1 : 0)
      return
    }
    room -= taken
    left -= settled
  }
}

/**
 * How many of the last places of one kind at a shape are kept for followed work that stands further back than
 * the places drawn: the followed piece of work always has its ring (5.3), so it is drawn in the last place of
 * its line when its own is out of sight. The fewest that will do: a place is kept only for followed work that
 * would otherwise have none.
 */
function keepRoom(at: AtShape, doing: number): number {
  const gets = at.gets[doing]
  let kept = 0
  while (kept < gets) {
    let beyond = 0
    for (let i = 0; i < followedCount; i++) if (followedAt[i] === at && followedDoing[i] === doing && followedPlace[i] >= gets - kept) beyond++
    if (beyond <= kept) break
    kept = Math.min(gets, beyond)
  }
  return kept
}

/** Works out, once for a shape, how many of each are drawn there and which places are kept for followed work. */
function settle(at: AtShape): void {
  at.shared = true
  at.asks[IN_LINE] += at.far
  shareRoom(at)
  for (let doing = 0; doing < 3; doing++) at.kept[doing] = keepRoom(at, doing)
}

/**
 * How many more pieces of work stand at a shape than are drawn there: what waits, what is being worked on and
 * what is held, less the `drawn` tiles; 0 while twelve places hold all of it (`inside`: one of the twelve is
 * the tile for the work inside the shape).
 */
export function restAt(now: StationNow | undefined, drawn: number, inside: boolean): number {
  if (!now) return 0
  const all = now.waiting + now.working + now.held
  if (!(all + (inside ? 1 : 0) > MAX_AT_SHAPE)) return 0
  return Math.max(0, Math.floor(all - drawn))
}

/**
 * The rest of a shape (`restAt`), row by row: how many more wait in line, are being worked on and are held
 * there than the tiles of that row drawn (`drawn`, in that order), into `out`. So a count stands on the row it
 * counts: 733 held beside a shape are counted on the held, not on the work that is being done there.
 *
 * The rows add up to `rest`, the count as one number: a row that has no tile cannot say its own, and the first
 * row that has one says it too (the line before those being worked on, those before the held, as the one count
 * stood); and where the picture and the totals differ by a piece of work that is still on its way, that first
 * row carries the difference.
 */
export function restByRow(
  now: Pick<StationNow, 'waiting' | 'working' | 'held'>,
  drawn: readonly [number, number, number],
  rest: number,
  out: [number, number, number] = [0, 0, 0],
): [number, number, number] {
  out[0] = Math.max(0, Math.floor(now.waiting - drawn[0]))
  out[1] = Math.max(0, Math.floor(now.working - drawn[1]))
  out[2] = Math.max(0, Math.floor(now.held - drawn[2]))
  const first: number = drawn[0] > 0 ? 0 : drawn[1] > 0 ? 1 : drawn[2] > 0 ? 2 : -1
  if (first < 0) {
    out[0] = out[1] = out[2] = 0
    return out
  }
  for (let doing = 0; doing < 3; doing++) {
    if (drawn[doing] > 0 || doing === first) continue
    out[first] += out[doing]
    out[doing] = 0
  }
  out[first] = Math.max(0, out[first] + Math.max(0, Math.floor(rest)) - (out[0] + out[1] + out[2]))
  return out
}
const restRows: [number, number, number] = [0, 0, 0]

/** What the tile that speaks for the rest carries: "+28". */
export function restWords(rest: number): string {
  return `+${formatCount(rest)}`
}

/** How wide the chip of the rest is for its height, by how many characters it says: "+5", "+28", "+372", "+1.2k". */
export function restWide(words: string): number {
  return words.length <= 2 ? 1.5 : words.length === 3 ? 2 : words.length === 4 ? 2.4 : 2.8
}

/** Finds the shape, and how strongly work on its layer is drawn; no shape when none is drawn there. */
function readyShape(at: AtShape, id: ID, scene: ItemScene): void {
  at.ready = true
  const node = scene.doc.nodes[id]
  if (!node || !scene.nodeDrawn(node)) return
  if (scene.layerFade) {
    scene.layerFade(node.layerId, onLayer)
    at.strength = unit(onLayer.strength)
    at.scale = unit(onLayer.scale)
    if (at.strength <= FAINTEST || at.scale === 0) return
  }
  // Stepped back with its shape while something else is lit.
  if (scene.nodeEmphasis) at.strength *= unit(scene.nodeEmphasis(id))
  at.node = node
}

/**
 * Fills `buffers` from the picture and returns how many sprites to draw. Work whose connector has no route,
 * or whose shape is not on the stage, is left out; so is work on a layer where none is drawn (out of focus,
 * not revealed), which is counted as `unseen`. At most twelve tiles stand at one shape, the followed piece of
 * work always among them. Call `buffers.capacity >= spritesFor(frame)` first.
 */
export function writeItems(frame: RunFrame, scene: ItemScene, buffers: ItemBuffers): ItemCounts {
  const cursor: Cursor = { buffers, scene, count: 0, faint: 0 }
  const { doc, routes } = scene
  let unseen = 0

  /* Moving: along the connector's route, an answer the other way (its `t` already runs backwards). */
  let edgeId: ID | null = null
  let table: RouteTable | null = null
  let drawn = false
  let fromStrength = 1
  let fromScale = 1
  let toStrength = 1
  let toScale = 1
  let fromY = 0
  let climb = 0
  let emphasis = 1
  for (const item of frame.moving) {
    if (item.edgeId !== edgeId) {
      // Items on one connector sit together in the list, so the last lookup is remembered.
      edgeId = item.edgeId
      const edge = doc.edges[edgeId]
      const route = edge ? routes.get(edgeId) : undefined
      drawn = !!edge && scene.edgeDrawn(edge)
      table = route ? routeTable(route) : null
      if (table && scene.view?.plan && table.plan) table = table.plan
      if (scene.edgeFade) {
        scene.edgeFade(edgeId, asked)
        fromStrength = unit(asked.from.strength)
        fromScale = unit(asked.from.scale)
        toStrength = unit(asked.to.strength)
        toScale = unit(asked.to.scale)
      } else {
        fromStrength = fromScale = toStrength = toScale = 1
      }
      if (table && table.segments > 0) {
        fromY = table.points[1]
        climb = table.points[table.segments * 3 + 1] - fromY
      }
      // Stepped back with its connector while something else is lit.
      emphasis = scene.edgeEmphasis ? unit(scene.edgeEmphasis(edgeId)) : 1
    }
    if (!drawn || !table || table.segments === 0) {
      unseen++
      continue
    }
    sampleRoute(table, item.t, place, 0)
    // Between two layers that are drawn differently: as far along as the item has climbed, as packets are.
    const along = fromStrength === toStrength && fromScale === toScale ? 0 : Math.abs(climb) > 1e-3 ? unit((place[1] - fromY) / climb) : unit(item.t)
    const strength = fromStrength + (toStrength - fromStrength) * along
    const scale = fromScale + (toScale - fromScale) * along
    if (strength <= FAINTEST || scale === 0) {
      unseen++
      continue
    }
    const size = sizeOf(item) * scale
    stageItem(cursor, place[0], place[1] + size / 2 + LIFT, place[2], size, item.kind, strength * emphasis, item.count, item.lap, item.followed, undefined, item, item.case)
  }

  /* Resting: in line at the door, on the shape, or held beside it. */
  shapes.clear()
  shapesUsed = 0
  followedCount = 0
  buffers.doorways.length = 0
  for (const [id, now] of frame.stations) if (now.inside > 0) shapeAt(shapes, id).inside = now.inside
  // First what each shape is asked to show, and where the followed work stands among it.
  for (const item of frame.resting) {
    const at = shapeAt(shapes, item.nodeId)
    const doing = DOING[item.doing]
    let rank: number
    if (doing === IN_LINE) {
      rank = Math.max(0, item.slot)
      // A line asks for its places as far as they can be drawn; further back, only followed work asks for one.
      if (rank < MAX_AT_SHAPE) at.asks[IN_LINE] = Math.max(at.asks[IN_LINE], rank + 1)
      else if (item.followed) at.far++
    } else {
      rank = at.asks[doing]++
    }
    if (item.followed) {
      followedAt[followedCount] = at
      followedDoing[followedCount] = doing
      followedPlace[followedCount] = rank
      followedCount++
    }
  }
  for (const item of frame.resting) {
    const at = shapeAt(shapes, item.nodeId)
    if (!at.ready) readyShape(at, item.nodeId, scene)
    const shape = at.node
    if (!shape) {
      unseen++
      continue
    }
    if (!at.shared) settle(at)
    const doing = DOING[item.doing]
    // Its place among those doing the same there: where it stands in the line, or how many came before it.
    let rank = doing === IN_LINE ? Math.max(0, item.slot) : at.met[doing]++
    const own = at.gets[doing] - at.kept[doing]
    if (rank >= own) {
      // Further back than the places drawn: one of those the badge counts. Not the followed work: it takes the
      // last place, so that its ring is there to see (5.3).
      if (!item.followed || at.keptMet[doing] >= at.kept[doing]) continue
      rank = own + at.keptMet[doing]++
    }
    const size = sizeOf(item) * at.scale
    let y: number
    if (doing === IN_LINE) {
      at.door ??= doorOf(doc, shape, scene.arrivals.get(item.nodeId) ?? NO_ARRIVALS, routes)
      lineSpot(at.door, rank, place)
      y = place[1] + size / 2 + LIFT
      stageItem(cursor, place[0], y, place[2], size, item.kind, at.strength, item.count, item.lap, item.followed, undefined, item, item.case)
    } else if (doing === WORKED_ON) {
      // The work inside the shape's own diagram is the first of those being worked on.
      const ahead = at.inside > 0 ? 1 : 0
      workSpot(shape, ahead + rank, ahead + at.gets[WORKED_ON], place)
      y = nodeStandingTopY(doc, shape) + size / 2 + LIFT
      stageItem(cursor, place[0], y, place[2], size, item.kind, at.strength, item.count, item.lap, item.followed, undefined, item, item.case)
    } else {
      heldSpot(shape, rank, place)
      y = nodeBaseY(doc, shape) + size / 2 + LIFT
      stageItem(cursor, place[0], y, place[2], size, item.kind, at.strength, item.count, item.lap, item.followed, item.reason ?? 'answer', item, item.case)
    }
    at.drawn++
    at.drawnBy[doing]++
    // The tile that will say how many more stand in its row: the last of the row.
    if (rank > at.lastRank[doing]) {
      at.lastRank[doing] = rank
      const last = at.last[doing]
      last[0] = place[0]
      last[1] = y
      last[2] = place[2]
      last[3] = size / 2
      at.lastBatch[doing] = item.count > 1 || doing === HELD
    }
  }
  // The work inside a shape's own diagram: one tile on the shape, with how much there is. It is not a piece of
  // work, but the pointer finds it: it stands for its shape.
  for (const [id, at] of shapes) {
    if (!(at.inside > 0)) continue
    if (!at.ready) readyShape(at, id, scene)
    const shape = at.node
    if (!shape) continue
    if (!at.shared) settle(at)
    workSpot(shape, 0, at.gets[WORKED_ON] + 1, place)
    const half = (ITEM_SIZE * at.scale) / 2
    const tint = tintOf(INSIDE_COLOR)
    const y = nodeStandingTopY(doc, shape) + half + LIFT
    const code = doorwayCode(buffers.doorways.length)
    buffers.doorways.push(id)
    stage(cursor, place[0], y, place[2], half, 0, 0, scene.cells.glyph(INSIDE_GLYPH), 0, tint.fill, at.strength, tint.ink, 0, code, -1, 0)
    const fill = scene.dark ? LIGHT_INK : DARK_INK
    const ink = scene.dark ? DARK_INK : LIGHT_INK
    stage(cursor, place[0], y, place[2], half * CHIP_HALF, half * CHIP_REACH, half * CHIP_REACH, scene.cells.text(formatCount(at.inside)), half, fill, at.strength, ink, 0, -1, -1, 0.01)
  }
  // Twelve at a shape, the rest as a count (6.4): where more stand at a shape than twelve places hold, the last
  // tile of a row says how many more stand in that row than its tiles drawn, in the colours a batch says its
  // count in. A count stands on the row it counts: what waits in line on the line, what is held on the held.
  // Not at a shape whose sign says how many stand there: the sign's is the one number (`ItemScene.counted`).
  for (const [id, at] of shapes) {
    if (at.drawn === 0 || scene.counted?.(id)) continue
    const now = frame.stations.get(id)
    const rest = restAt(now, at.drawn, at.inside > 0)
    if (rest <= 0 || !now) continue
    restByRow(now, at.drawnBy, rest, restRows)
    const fill = scene.dark ? LIGHT_INK : DARK_INK
    const ink = scene.dark ? DARK_INK : LIGHT_INK
    for (let doing = 0; doing < 3; doing++) {
      if (!(restRows[doing] > 0)) continue
      const last = at.last[doing]
      const half = last[3]
      const words = restWords(restRows[doing])
      // On the tile's upper edge; above a count or a mark the tile carries on an upper corner.
      const up = at.lastBatch[doing] ? CHIP_REACH + CHIP_HALF + REST_CLEAR + REST_HALF : REST_REACH
      stage(cursor, last[0], last[1], last[2], half * REST_HALF, 0, half * up, scene.cells.text(words), half, fill, at.strength, ink, restWide(words), -1, -1, 0.02)
    }
  }

  /* In drawing order: the farthest first, and what was found later over what was found earlier. */
  const { count } = cursor
  const order = buffers.order.subarray(0, count)
  if (scene.view) {
    const depth = buffers.depth
    order.sort((a, b) => depth[b] - depth[a] || a - b)
  }
  const { data, staged } = buffers
  for (let i = 0; i < count; i++) {
    const from = order[i] * SPRITE_FLOATS
    const to = i * SPRITE_FLOATS
    for (let k = 0; k < SPRITE_FLOATS; k++) data[to + k] = staged[from + k]
  }
  return { sprites: count, faint: cursor.faint, unseen }
}
