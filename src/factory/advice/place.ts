import { nodeLabelPlacement } from '../../model/defaults'
import { rotateLocal, snap } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'
import type { ArchDocument, ID, NodeItem, Vec2 } from '../../model/types'

/**
 * Where a fix, "Next" or a block puts a new shape (docs/design/ai-factory-build.md, 7.1, "Where a fix puts a
 * new shape"): between two shapes, or beside one, and never on top of what is there. The search of the overlay
 * module's `freeSpot`, written again so that this folder takes nothing from the scene.
 *
 * "In the way" is every shape of the layer the new one goes on, zones apart: its footprint, and its name when
 * the name is drawn under it. A shape may land inside a zone, which is what a zone is for. The new shape is
 * kept clear with the name under it too, when the caller says it has one there (`placeSizeOf`).
 */

/** The block a name takes under its shape: how wide it is, and how far south of the footprint it reaches. */
export interface NameBlock {
  width: number
  depth: number
}

/** The footprint of the shape to place, and the name under it when it has one there. */
export interface PlaceSize {
  width: number
  depth: number
  /**
   * The name under the new shape, when its name is drawn there (a person, a picture of a shape theme):
   * `placeSizeOf` works it out for a shape. It is kept as clear of what is there as the footprint is. Left
   * out, the footprint alone is placed, and a name under the new shape can touch a neighbour to its south.
   */
  name?: NameBlock
}

/** The clear space kept between what is placed and what is there: "nothing in the way within 24 units". */
export const PLACE_GAP = 24
/** How far north of the middle a shape goes when the middle is taken. */
export const PLACE_NORTH = 160
/** How far from a shape's centre a shape put beside it goes. */
export const PLACE_BESIDE = 240
/** How far apart the spots tried are. */
export const PLACE_STEP = 40

/* The name under a shape, as the scene lays it out (scene/nodes/labelLayout.ts): 8 south of the footprint,
 * wrapped at the footprint's width or 140, whichever is more, every line 1.2 times the font size. The width of
 * the text is not measured here but guessed a character at a time, in parts of the font size, on the wide side. */
const CAPTION_GAP = 8
const CAPTION_MIN_WIDTH = 140
const CAPTION_LINE = 1.2

/** How wide a line of a name is taken to be, in units of the font size: capitals and digits wider, ideographs a full square. */
function guessedWidth(line: string): number {
  let width = 0
  for (const char of line) {
    const code = char.codePointAt(0) ?? 0
    if (code > 0x2e7f) width += 1
    else if (char === ' ') width += 0.3
    else if ((code >= 0x41 && code <= 0x5a) || (code >= 0x30 && code <= 0x39) || char === 'm' || char === 'w') width += 0.76
    else width += 0.62
  }
  return width
}

/** The block a shape's name takes under it, guessed on the wide side; null when the name is not drawn under the shape, or is empty. */
function nameUnder(node: NodeItem): NameBlock | null {
  const label = node.label.trim()
  if (label === '' || nodeLabelPlacement(node) !== 'below') return null
  const wrapAt = Math.max(node.size.width, CAPTION_MIN_WIDTH)
  let lines = 0
  let widest = 0
  for (const line of label.split('\n')) {
    const width = guessedWidth(line.trim()) * node.style.fontSize
    lines += Math.max(1, Math.ceil(width / wrapAt))
    widest = Math.max(widest, Math.min(width, wrapAt))
  }
  return { width: widest, depth: CAPTION_GAP + lines * node.style.fontSize * CAPTION_LINE }
}

/**
 * What a new shape takes on its layer, to give `placeBetween` and `placeBeside` as its size: its footprint,
 * and the name under it when its name is drawn there, as `roomOf` has it for the shapes that are there. The
 * shape need not be in the document yet, and where it stands does not matter. A new shape is not turned.
 */
export function placeSizeOf(node: NodeItem): PlaceSize {
  const name = nameUnder(node)
  const size: PlaceSize = { width: node.size.width, depth: node.size.depth }
  if (name) size.name = name
  return size
}

/**
 * How far from its middle the room of a shape can reach at the most, reckoned without measuring its name: for
 * whoever sorts out the shapes near a place before asking `roomOf` of each. Never less than the room reaches:
 * a name wraps at `CAPTION_MIN_WIDTH` or wider, and no character is wider than its font size.
 */
export function roomReach(node: NodeItem): number {
  const letters = node.label.length
  const lines = letters + 1 + (letters * node.style.fontSize) / CAPTION_MIN_WIDTH
  const south = node.size.depth / 2 + (letters === 0 ? 0 : CAPTION_GAP + lines * node.style.fontSize * CAPTION_LINE)
  return Math.hypot(Math.max(node.size.width, CAPTION_MIN_WIDTH) / 2, south)
}

/** The room a shape takes on its layer: the bounds of its footprint and of its name when that is drawn under it. */
export function roomOf(node: NodeItem): Rect2 {
  const name = nameUnder(node)
  // The name of a rotated shape lies level under the shape as it stands: it is not in the box that turns.
  const inBox = node.rotation === 0 ? name : null
  const halfWidth = (inBox ? Math.max(node.size.width, inBox.width) : node.size.width) / 2
  const south = node.size.depth / 2 + (inBox ? inBox.depth : 0)
  const north = -node.size.depth / 2
  const room: Rect2 = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
  // The shape may be rotated, so its corners are turned before they are measured.
  for (const [dx, dz] of [
    [-halfWidth, north],
    [halfWidth, north],
    [halfWidth, south],
    [-halfWidth, south],
  ]) {
    const o = rotateLocal(node, dx, dz)
    room.minX = Math.min(room.minX, node.position.x + o.x)
    room.maxX = Math.max(room.maxX, node.position.x + o.x)
    room.minZ = Math.min(room.minZ, node.position.z + o.z)
    room.maxZ = Math.max(room.maxZ, node.position.z + o.z)
  }
  if (!name || inBox) return room
  return { minX: Math.min(room.minX, node.position.x - name.width / 2), maxX: Math.max(room.maxX, node.position.x + name.width / 2), minZ: room.minZ, maxZ: room.maxZ + name.depth }
}

/** What is in the way on a layer: the room of every shape on it, zones apart. */
function takenOn(doc: ArchDocument, layerId: ID): Rect2[] {
  const taken: Rect2[] = []
  for (const node of Object.values(doc.nodes)) {
    if (node.layerId === layerId && node.kind !== 'zone') taken.push(roomOf(node))
  }
  return taken
}

/** How far the new shape reaches from its centre: half its room across, and its room to the north and to the south. */
interface Reach {
  half: number
  north: number
  south: number
}

/** The room of the new shape about its centre: its footprint, and the name under it when it has one, as `roomOf` has it. */
function reachOf(size: PlaceSize): Reach {
  const name = size.name && size.name.depth > 0 ? size.name : null
  return {
    half: (name && name.width > size.width ? name.width : size.width) / 2,
    north: size.depth / 2,
    south: size.depth / 2 + (name ? name.depth : 0),
  }
}

function isFree(spot: Vec2, reach: Reach, taken: readonly Rect2[]): boolean {
  const minX = spot.x - reach.half - PLACE_GAP
  const maxX = spot.x + reach.half + PLACE_GAP
  const minZ = spot.z - reach.north - PLACE_GAP
  const maxZ = spot.z + reach.south + PLACE_GAP
  for (const other of taken) {
    if (minX < other.maxX && maxX > other.minX && minZ < other.maxZ && maxZ > other.minZ) return false
  }
  return true
}

/** How far out, in steps, the search goes: a few steps first, which is nearly always enough, then further. */
const REACHES = [6, 20, 60] as const
const rings = new Map<number, ReadonlyArray<readonly [number, number]>>()

/**
 * The steps between two distances from the spot asked for, nearest first; among equals east, then south, then
 * west, then north, as `freeSpot` has them.
 */
function ring(index: number): ReadonlyArray<readonly [number, number]> {
  const known = rings.get(index)
  if (known) return known
  const reach = REACHES[index]
  const inner = index === 0 ? -1 : REACHES[index - 1] ** 2
  const list: Array<[number, number]> = []
  for (let dz = -reach; dz <= reach; dz++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const far = dx * dx + dz * dz
      if (far > inner && far <= reach * reach) list.push([dx, dz])
    }
  }
  // Clockwise from east, as seen on the screen: 0 east, a quarter turn south, half west, three quarters north.
  const turn = ([dx, dz]: readonly [number, number]): number => (Math.atan2(dz, dx) + Math.PI * 2) % (Math.PI * 2)
  list.sort((a, b) => a[0] ** 2 + a[1] ** 2 - (b[0] ** 2 + b[1] ** 2) || turn(a) - turn(b))
  rings.set(index, list)
  return list
}

/** The free spot nearest to `start`, on the grid when snapping is on. Never on a shape: with no room near, east of everything. */
function freeNear(doc: ArchDocument, start: Vec2, reach: Reach, taken: readonly Rect2[]): Vec2 {
  const grid = doc.settings.snapToGrid && doc.settings.gridSize > 0 ? doc.settings.gridSize : 0
  for (let index = 0; index < REACHES.length; index++) {
    for (const [dx, dz] of ring(index)) {
      const spot = { x: snap(start.x + dx * PLACE_STEP, grid), z: snap(start.z + dz * PLACE_STEP, grid) }
      if (isFree(spot, reach, taken)) return spot
    }
  }
  let east = -Infinity
  for (const other of taken) east = Math.max(east, other.maxX)
  const x = east + PLACE_GAP + reach.half
  return { x: grid > 0 ? Math.ceil(x / grid) * grid : x, z: snap(start.z, grid) }
}

/**
 * A spot between two shapes of the open diagram: the middle between them when nothing is in the way within 24
 * units (the two shapes themselves count), else 160 to the north of it; from there it steps on by 40 until
 * free. On the grid when snapping is on. `size`: the new shape's footprint, with the name under it when it has
 * one (`placeSizeOf`). `layerId`: the layer the new shape goes on, when not the first shape's.
 */
export function placeBetween(doc: ArchDocument, a: ID, b: ID, size: PlaceSize, layerId?: ID): Vec2 {
  const first = Object.hasOwn(doc.nodes, a) ? doc.nodes[a] : undefined
  const second = Object.hasOwn(doc.nodes, b) ? doc.nodes[b] : undefined
  const taken = takenOn(doc, layerId ?? first?.layerId ?? second?.layerId ?? doc.groundLayerId)
  const reach = reachOf(size)
  const one = (first ?? second)?.position ?? { x: 0, z: 0 }
  const other = (second ?? first)?.position ?? one
  const middle = { x: (one.x + other.x) / 2, z: (one.z + other.z) / 2 }
  const grid = doc.settings.snapToGrid && doc.settings.gridSize > 0 ? doc.settings.gridSize : 0
  const snapped = { x: snap(middle.x, grid), z: snap(middle.z, grid) }
  if (isFree(snapped, reach, taken)) return snapped
  return freeNear(doc, { x: middle.x, z: middle.z - PLACE_NORTH }, reach, taken)
}

/**
 * A spot beside a shape of the open diagram: 240 from its centre on the named side (n is up the screen, away
 * from the reader); from there it steps on by 40 until free. On the grid when snapping is on. `size`: the new
 * shape's footprint, with the name under it when it has one (`placeSizeOf`). `layerId`: the layer the new
 * shape goes on, when not the shape's own.
 */
export function placeBeside(doc: ArchDocument, at: ID, side: 'n' | 's' | 'e' | 'w', size: PlaceSize, layerId?: ID): Vec2 {
  const node = Object.hasOwn(doc.nodes, at) ? doc.nodes[at] : undefined
  const taken = takenOn(doc, layerId ?? node?.layerId ?? doc.groundLayerId)
  const from = node?.position ?? { x: 0, z: 0 }
  const start = {
    x: from.x + (side === 'e' ? PLACE_BESIDE : side === 'w' ? -PLACE_BESIDE : 0),
    z: from.z + (side === 's' ? PLACE_BESIDE : side === 'n' ? -PLACE_BESIDE : 0),
  }
  return freeNear(doc, start, reachOf(size), taken)
}
