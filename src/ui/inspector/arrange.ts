import { footprintBounds } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'
import type { ID, NodeItem, Vec2 } from '../../model/types'

/**
 * Align and distribute, as plain maths on footprints.
 *
 * The toolbar's align menu runs the `arrange.*` commands. This is what it does when one of them is not
 * registered, so the menu still works on its own. Layers are ignored: shapes line up as they do in the 2D view.
 */

export type ArrangeMode =
  | 'alignLeft'
  | 'alignCenterX'
  | 'alignRight'
  | 'alignTop'
  | 'alignCenterZ'
  | 'alignBottom'
  | 'distributeX'
  | 'distributeZ'

/** Aligning needs two shapes; spreading them out evenly needs three (the outer two stay put). */
export function arrangeNeeds(mode: ArrangeMode): number {
  return mode === 'distributeX' || mode === 'distributeZ' ? 3 : 2
}

const EPSILON = 1e-6

interface Boxed {
  node: NodeItem
  rect: Rect2
}

function distribute(boxes: Boxed[], axis: 'x' | 'z'): Map<ID, number> {
  const lo = (r: Rect2) => (axis === 'x' ? r.minX : r.minZ)
  const hi = (r: Rect2) => (axis === 'x' ? r.maxX : r.maxZ)
  const sorted = [...boxes].sort((a, b) => lo(a.rect) + hi(a.rect) - (lo(b.rect) + hi(b.rect)))
  const start = lo(sorted[0].rect)
  const end = hi(sorted[sorted.length - 1].rect)
  const occupied = sorted.reduce((sum, b) => sum + (hi(b.rect) - lo(b.rect)), 0)
  // Equal gaps between neighbours (negative when the shapes do not fit: they then overlap evenly).
  const gap = (end - start - occupied) / (sorted.length - 1)
  const shifts = new Map<ID, number>()
  let cursor = start
  for (const b of sorted) {
    shifts.set(b.node.id, cursor - lo(b.rect))
    cursor += hi(b.rect) - lo(b.rect) + gap
  }
  return shifts
}

/** New footprint centres for the shapes that have to move (shapes already in place are left out). */
export function arrangePositions(nodes: readonly NodeItem[], mode: ArrangeMode): Map<ID, Vec2> {
  const out = new Map<ID, Vec2>()
  if (nodes.length < arrangeNeeds(mode)) return out
  const boxes: Boxed[] = nodes.map((node) => ({ node, rect: footprintBounds(node) }))
  const minX = Math.min(...boxes.map((b) => b.rect.minX))
  const maxX = Math.max(...boxes.map((b) => b.rect.maxX))
  const minZ = Math.min(...boxes.map((b) => b.rect.minZ))
  const maxZ = Math.max(...boxes.map((b) => b.rect.maxZ))

  const spreadX = mode === 'distributeX' ? distribute(boxes, 'x') : null
  const spreadZ = mode === 'distributeZ' ? distribute(boxes, 'z') : null

  for (const { node, rect } of boxes) {
    let dx = 0
    let dz = 0
    switch (mode) {
      case 'alignLeft':
        dx = minX - rect.minX
        break
      case 'alignRight':
        dx = maxX - rect.maxX
        break
      case 'alignCenterX':
        dx = (minX + maxX) / 2 - (rect.minX + rect.maxX) / 2
        break
      case 'alignTop':
        dz = minZ - rect.minZ
        break
      case 'alignBottom':
        dz = maxZ - rect.maxZ
        break
      case 'alignCenterZ':
        dz = (minZ + maxZ) / 2 - (rect.minZ + rect.maxZ) / 2
        break
      case 'distributeX':
        dx = spreadX?.get(node.id) ?? 0
        break
      case 'distributeZ':
        dz = spreadZ?.get(node.id) ?? 0
        break
    }
    if (Math.abs(dx) > EPSILON || Math.abs(dz) > EPSILON) {
      out.set(node.id, { x: node.position.x + dx, z: node.position.z + dz })
    }
  }
  return out
}
