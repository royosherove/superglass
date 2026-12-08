import { footprintBounds, rectsIntersect } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import type { ArchDocument, ID, NodeItem, Size3, Vec2 } from '../model/types'

/**
 * Where a "connected shape" goes: the shape that Mod+arrow adds next to the selected one, and in the AI factory
 * interface the shape picked from the list or the rail that Enter joins to it (./connectedShape.ts).
 *
 * The first choice is one gap away in the direction that was pressed, level with the source. When something
 * is already there, the new shape becomes a sibling of it: the neighbouring slots across the direction are
 * tried in turn (one side, the other side, two along, …), which fans a second and third branch out the way
 * one would draw them by hand. Only when a whole column of slots is taken does the search step one slot
 * further out. Stepping straight on instead would drop the shape behind its sibling, with the connector
 * running through it.
 *
 * Where the names written under shapes count (`ConnectedPlacement.names`), a slot beside the row may stand a
 * little further out than its place in the fan: a name of several lines reaches into the slot under it.
 */

/** Clear space between a shape and the connected shape added next to it. */
export const CONNECT_GAP = 80
/** Clear space between siblings fanned out from the same shape. */
export const SIBLING_GAP = 40

/** How many slots are tried across the direction on each side before stepping further out. */
const SIDE_SLOTS = 4
/** How many steps further out are tried before giving up and overlapping. */
const OUTWARD_STEPS = 12
/** Shapes closer together than this count as touching. */
export const CLEARANCE = 8

export interface ConnectedPlacement {
  doc: ArchDocument
  /** The shape the new one is connected from. */
  source: NodeItem
  /** Size and rotation of the new shape. */
  size: Size3
  rotation: number
  /** The layer the new shape goes on: the source's layer, the one above / below it, or for a picked shape the layer in hand. */
  layerId: ID
  /** Unit vector along a layer axis: which way from the source, and which way the search steps out. */
  direction: Vec2
  /** Unit vector along the other layer axis: the side the first sibling goes on. Defaults to +z, or +x for a z direction. */
  across?: Vec2
  /**
   * True makes the first choice the source's own plan position instead of the slot next to it:
   * for a shape on the layer above or below, which belongs directly over or under its source.
   */
  stacked?: boolean
  gap?: number
  /** Snapping increment; 0 leaves positions unsnapped. */
  grid?: number
  /**
   * True when a shape of ANY layer that is shown is in the way, not only one of the layer the new shape goes on.
   * So it is where the layers lie in one plane on the screen (the flat view), and for a shape that has to stand
   * clear of every other one when the view is laid flat later.
   */
  everyLayer?: boolean
  /**
   * Given where the names written under shapes count as well: the new shape lies on no name and lays its own on
   * no shape and no name. `roomOf` says where a shape's name lies in plan (null where it has none); `added` is
   * the new shape, asked for its own.
   */
  names?: { roomOf: (node: NodeItem) => Rect2 | null; added: NodeItem }
}

/** One thing the new shape would lie on at a spot: what of the new shape, and what of the drawing. */
interface Clash {
  mine: Rect2
  theirs: Rect2
}

function coordinate(v: Vec2, axis: Vec2): number {
  return v.x * axis.x + v.z * axis.z
}

function extent(rect: Rect2, axis: Vec2): number {
  return Math.abs(axis.x) * (rect.maxX - rect.minX) + Math.abs(axis.z) * (rect.maxZ - rect.minZ)
}

function roundUp(value: number, grid: number): number {
  return grid > 0 ? Math.ceil(value / grid - 1e-9) * grid : value
}

/** A rectangle given from a centre, at that centre, with `air` round it. */
function placed(rect: Rect2, centre: Vec2, air = 0): Rect2 {
  return { minX: centre.x + rect.minX - air, maxX: centre.x + rect.maxX + air, minZ: centre.z + rect.minZ - air, maxZ: centre.z + rect.maxZ + air }
}

/** Where a rectangle begins and ends along an axis of the layer. */
function span(rect: Rect2, axis: Vec2): { from: number; to: number } {
  const one = coordinate({ x: rect.minX, z: rect.minZ }, axis)
  const other = coordinate({ x: rect.maxX, z: rect.maxZ }, axis)
  return { from: Math.min(one, other), to: Math.max(one, other) }
}

/** What stands in a new shape's way, asked of a spot. */
interface Obstacles {
  /** True when the new shape would touch a shape there. */
  touchesAShape: (centre: Vec2) => boolean
  /** Where names count: the names the new shape's footprint would lie on there, and what its own name would lie on. */
  nameClashes: (centre: Vec2) => Clash[]
}

/** Reads from the drawing what is in the way of the new shape; `ghost` is its footprint as if centred on the origin. */
function obstacles(input: ConnectedPlacement, ghost: Rect2): Obstacles {
  const { doc, layerId, names } = input
  const alsoInTheWay = new Set(input.everyLayer ? doc.layers.filter((layer) => layer.visible).map((layer) => layer.id) : [])
  // Zones are backdrops: a shape may sit on one, so they never count as "in the way".
  const inTheWay = Object.values(doc.nodes).filter((n) => (n.layerId === layerId || alsoInTheWay.has(n.layerId)) && n.kind !== 'zone')
  const taken = inTheWay.map(footprintBounds)
  const namesInTheWay = names ? inTheWay.map(names.roomOf).filter((room) => room !== null) : []
  const ownName = names ? names.roomOf({ ...names.added, position: { x: 0, z: 0 } }) : null
  return {
    touchesAShape: (centre) => {
      const rect = placed(ghost, centre, CLEARANCE)
      return taken.some((other) => rectsIntersect(rect, other))
    },
    nameClashes: (centre) => {
      const foot = placed(ghost, centre)
      const underIt = namesInTheWay.filter((name) => rectsIntersect(foot, name)).map((theirs) => ({ mine: foot, theirs }))
      if (!ownName) return underIt
      const mine = placed(ownName, centre)
      const underItsName = [...taken, ...namesInTheWay].filter((other) => rectsIntersect(mine, other)).map((theirs) => ({ mine, theirs }))
      return [...underIt, ...underItsName]
    },
  }
}

function isFree(way: Obstacles, centre: Vec2): boolean {
  return !way.touchesAShape(centre) && way.nameClashes(centre).length === 0
}

/**
 * A slot that only names keep from being free, moved `outward` until it stands clear of them: by less than
 * `limit` (one slot), or it would be the next one. Null where a shape has the slot, where nothing is in the way
 * there (the slot is free as it stands), or where that move does not free it.
 */
function pastTheNames(way: Obstacles, centre: Vec2, outward: Vec2, limit: number, grid: number): Vec2 | null {
  if (way.touchesAShape(centre)) return null
  const clashes = way.nameClashes(centre)
  if (clashes.length === 0) return null
  const reach = Math.max(...clashes.map(({ mine, theirs }) => span(theirs, outward).to - span(mine, outward).from))
  const shift = roundUp(reach + CLEARANCE, grid)
  if (!(shift < limit)) return null
  const moved: Vec2 = { x: centre.x + outward.x * shift, z: centre.z + outward.z * shift }
  return isFree(way, moved) ? moved : null
}

/** The centre for a new shape connected to `source`. */
export function connectedPosition(input: ConnectedPlacement): Vec2 {
  const { source, size, rotation, direction, grid = 0 } = input
  const gap = input.gap ?? CONNECT_GAP
  const across: Vec2 = input.across ?? { x: Math.abs(direction.z), z: Math.abs(direction.x) }

  // The new shape's footprint, as if centred on the origin.
  const ghost = footprintBounds({ ...source, position: { x: 0, z: 0 }, size, rotation })
  const lengthAlong = extent(ghost, direction)
  const lengthAcross = extent(ghost, across)

  let first: Vec2 = { ...source.position }
  if (!input.stacked) {
    let distance = extent(footprintBounds(source), direction) / 2 + gap + lengthAlong / 2
    if (grid > 0) {
      // Snap the stepping coordinate only: the other one stays level with the source so the connector runs straight.
      const target = coordinate(source.position, direction) + distance
      distance += Math.round(target / grid) * grid - target
    }
    first = { x: source.position.x + direction.x * distance, z: source.position.z + direction.z * distance }
  }

  const way = obstacles(input, ghost)
  const pitchAlong = roundUp(lengthAlong + gap, grid)
  const pitchAcross = roundUp(lengthAcross + SIBLING_GAP, grid)
  for (let out = 0; out <= OUTWARD_STEPS; out++) {
    for (let n = 0; n <= SIDE_SLOTS * 2; n++) {
      // 0, +1, −1, +2, −2, …
      const offset = n === 0 ? 0 : n % 2 === 1 ? (n + 1) / 2 : -n / 2
      const centre: Vec2 = {
        x: first.x + direction.x * out * pitchAlong + across.x * offset * pitchAcross,
        z: first.z + direction.z * out * pitchAlong + across.z * offset * pitchAcross,
      }
      if (isFree(way, centre)) return centre
      // A slot beside the row may stand further out, by less than one slot, to get past a name.
      const side = Math.sign(offset)
      const moved = side === 0 ? null : pastTheNames(way, centre, { x: across.x * side, z: across.z * side }, pitchAcross, grid)
      if (moved) return moved
    }
  }
  return first
}
