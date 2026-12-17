import type { Rect2 } from '../../model/geometry'

/** Where a shape stands, as the rule of holding asks it: the bounds of its footprint, and the layer that it lies on. */
export interface Standing {
  bounds: Rect2
  layer: number
}

/** Whether `inner` lies wholly inside `outer` and is not the same rectangle: of two that are the same, neither holds the other. */
function holds(outer: Rect2, inner: Rect2): boolean {
  const inside = inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minZ >= outer.minZ && inner.maxZ <= outer.maxZ
  return inside && (inner.minX > outer.minX || inner.maxX < outer.maxX || inner.minZ > outer.minZ || inner.maxZ < outer.maxZ)
}

/**
 * THE RULE OF HOLDING: which of the shapes that may hold another wholly hold a shape of their own layer. Such a
 * shape is drawn as a zone round what stands in it: as a body it would lie over its steps or under them, by the
 * order of the file alone.
 *
 * A layer is a sheet of its own, so what lies on another layer is not held. The cost is one asking of every
 * other shape for each shape that may hold: the square of the count at the most.
 */
export function holders(standing: readonly Standing[], mayHold: (at: number) => boolean): Set<number> {
  const found = new Set<number>()
  standing.forEach(({ bounds, layer }, at) => {
    if (mayHold(at) && standing.some((other, row) => row !== at && other.layer === layer && holds(bounds, other.bounds))) found.add(at)
  })
  return found
}
