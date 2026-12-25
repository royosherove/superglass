import type { DiagramContent, NodeItem, Vec2 } from '../../model/types'
import { footprintBounds } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'

function ceilTo(value: number, grid: number): number {
  // "+ 0" turns a negative zero into a plain one.
  return Math.ceil(value / grid - 1e-9) * grid + 0
}

/**
 * The search for the next free spot as it stood before the spots of a layer were kept in a net: every footprint
 * of the layer is held against every spot. The rows hold the places of the search of today against it; nothing
 * of the app reads it.
 */
export function freeSpotAsItStood(content: DiagramContent, node: NodeItem, grid: number): Vec2 {
  const taken = Object.values(content.nodes)
    .filter((n) => n.layerId === node.layerId)
    .map(footprintBounds)
  const own = footprintBounds({ ...node, position: { x: 0, z: 0 } })
  const width = own.maxX - own.minX
  const depth = own.maxZ - own.minZ
  const origin =
    taken.length === 0
      ? { x: 0, z: 0 }
      : {
          x: ceilTo(Math.min(...taken.map((r) => r.minX)) + width / 2, grid),
          z: ceilTo(Math.min(...taken.map((r) => r.minZ)) + depth / 2, grid),
        }
  const stepX = ceilTo(Math.max(width, 160) + 60, grid)
  const stepZ = ceilTo(Math.max(depth, 80) + 60, grid)
  const margin = 20
  const clear = (p: Vec2): boolean => {
    const r: Rect2 = { minX: p.x - width / 2, maxX: p.x + width / 2, minZ: p.z - depth / 2, maxZ: p.z + depth / 2 }
    return !taken.some((t) => r.minX < t.maxX + margin && r.maxX + margin > t.minX && r.minZ < t.maxZ + margin && r.maxZ + margin > t.minZ)
  }
  for (let row = 0; ; row++) {
    for (let column = 0; column < 5; column++) {
      const p = { x: origin.x + column * stepX, z: origin.z + row * stepZ }
      if (clear(p)) return p
    }
  }
}
