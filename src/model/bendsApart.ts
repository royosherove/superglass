import { placeMoved } from './shapeDiffers'
import type { ApartBend, EdgeItem, Vec2 } from './types'
import { WORLD } from './validate'

/**
 * The bend points of a connector between two layers in the flat view that lays the layers apart
 * (`EdgeItem.waypointsApart`). The page has the two shapes at other places than the 3D view, so the line is bent
 * there by points of its own, and those of the 3D view (`waypoints`) stay as they are. Each is kept as far from
 * the middle of the shape that it lies nearer to down the page: when the layers make room for one another, and
 * when a shape is moved, copied or arranged, the point goes with that shape and nobody has to carry it.
 *
 * Pure.
 */

/** The digits that a place keeps when a distance is added to it or taken off. */
const clean = (n: number): number => Number(n.toPrecision(12))

/** The bend points as places of the page, where the two shapes stand at `source` and `target` on it. */
export function apartOnPage(bends: readonly ApartBend[], source: Vec2, target: Vec2): Vec2[] {
  return bends.map(({ end, x, z }) => placeMoved({ x: clean((end === 'source' ? source : target).x + x), z: clean((end === 'source' ? source : target).z + z) }, { x: 0, z: 0 }, WORLD))
}

/** Places of the page as the bend points that the file keeps of them, for shapes that stand at `source` and `target` on it. */
export function apartFromPage(places: readonly Vec2[], source: Vec2, target: Vec2): ApartBend[] {
  return places.map(({ x, z }) => {
    const end = Math.abs(z - target.z) < Math.abs(z - source.z) ? 'target' : 'source'
    const from = end === 'source' ? source : target
    return { end, x: clean(x - from.x), z: clean(z - from.z) }
  })
}

/** The connector with these bend points for the page, or with none. */
export function withApart(edge: EdgeItem, bends: readonly ApartBend[] | undefined): EdgeItem {
  const { waypointsApart: _had, ...rest } = edge
  return bends && bends.length > 0 ? { ...rest, waypointsApart: [...bends] } : rest
}
