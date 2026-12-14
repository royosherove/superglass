import { rectUnion, rotateLocal } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'
import type { NodeItem } from '../../model/types'
import { captionBlock, nameBox, nameOnStage } from '../nodes/labelLayout'

/**
 * Where something brought in from outside (a dropped or pasted picture) can land without covering what is
 * already drawn: the spot asked for when it is free, else the nearest free spot to it.
 * Pure geometry on the layer plane, so it can be tested without a stage.
 */

export interface Spot {
  x: number
  z: number
}

/**
 * The room a shape takes on its layer, as a rectangle on the layer plane: its footprint, and the name under it
 * when it has one (a picture landing on another's caption covers it just as surely as landing on the picture).
 */
export function shapeRoom(node: NodeItem): Rect2 {
  // The name of a rotated shape lies level under the south of the stage: it is not in the box that turns.
  const level = node.rotation === 0 ? null : nameOnStage(node)
  const caption = node.rotation === 0 ? captionBlock(node) : null
  const halfWidth = Math.max(node.size.width, caption?.width ?? 0) / 2
  const north = -node.size.depth / 2
  const south = node.size.depth / 2 + (caption ? caption.gap + caption.depth : 0)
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
  return level ? rectUnion(room, nameBox(level)) : room
}

export interface FreeSpotOptions {
  /** How far apart the spots tried are. The grid size keeps a snapped spot on the grid. */
  step: number
  /** Clear space kept between what lands and what is already there. */
  gap: number
  /** How many steps away from the spot asked for the search goes before it gives up. */
  reach?: number
}

const DEFAULT_REACH = 60

/** Offsets in steps out to `reach`, nearest first; among equals east, then south, then west, then north. */
const rings = new Map<number, ReadonlyArray<readonly [number, number]>>()

function offsets(reach: number): ReadonlyArray<readonly [number, number]> {
  const known = rings.get(reach)
  if (known) return known
  const list: Array<[number, number]> = []
  for (let dz = -reach; dz <= reach; dz++) for (let dx = -reach; dx <= reach; dx++) list.push([dx, dz])
  // Clockwise from east, as seen on the screen: 0 east, a quarter turn south, half west, three quarters north.
  const turn = ([dx, dz]: readonly [number, number]) => (Math.atan2(dz, dx) + Math.PI * 2) % (Math.PI * 2)
  list.sort((a, b) => a[0] ** 2 + a[1] ** 2 - (b[0] ** 2 + b[1] ** 2) || turn(a) - turn(b))
  rings.set(reach, list)
  return list
}

function overlaps(a: Rect2, b: Rect2, gap: number): boolean {
  return a.minX < b.maxX + gap && a.maxX > b.minX - gap && a.minZ < b.maxZ + gap && a.maxZ > b.minZ - gap
}

/**
 * The spot nearest to `at` where a shape taking `room` (a rectangle around its own position, see `shapeRoom`
 * of a shape at the origin) keeps `gap` clear of everything in `taken`. `at` itself when it is free, and also
 * when nothing within reach is: better on top of something where it was asked for than far out of sight.
 */
export function freeSpot(at: Spot, room: Rect2, taken: readonly Rect2[], options: FreeSpotOptions): Spot {
  if (taken.length === 0) return at
  const { step, gap } = options
  for (const [dx, dz] of offsets(options.reach ?? DEFAULT_REACH)) {
    const x = at.x + dx * step
    const z = at.z + dz * step
    const here: Rect2 = { minX: room.minX + x, maxX: room.maxX + x, minZ: room.minZ + z, maxZ: room.maxZ + z }
    if (!taken.some((other) => overlaps(here, other, gap))) return { x, z }
  }
  return at
}
