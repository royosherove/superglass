import { unrotateLocal } from '../../model/geometry'
import type { NodeItem, Vec2 } from '../../model/types'

/** How far a point lies from the footprint of a shape, turned as the shape stands: 0 where it lies on it. */
function away(shape: NodeItem, point: Vec2): number {
  const own = unrotateLocal(shape, point.x - shape.position.x, point.z - shape.position.z)
  return Math.hypot(Math.max(0, Math.abs(own.x) - shape.size.width / 2), Math.max(0, Math.abs(own.z) - shape.size.depth / 2))
}

/**
 * THE RULE OF TYING: the shape that an end of a line is tied to where its file ties that end to nothing. It is
 * the one shape, no zone, that the end lies on or within `within` units of. Null where there is no such shape,
 * and where there are two or more: nothing says which of them was meant.
 *
 * A zone is never the answer: an end that lies in one lies on the floor between its shapes. The cost is one
 * asking of every shape for an end.
 */
export function tiedTo(end: Vec2, shapes: readonly NodeItem[], within: number): number | null {
  let found: number | null = null
  for (let at = 0; at < shapes.length; at++) {
    if (shapes[at].kind === 'zone' || away(shapes[at], end) > within) continue
    if (found !== null) return null
    found = at
  }
  return found
}
