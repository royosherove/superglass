import { footprintBounds } from '../../model/geometry'
import type { NodeItem } from '../../model/types'
import type { RoutedEdge } from '../routeTypes'

/** How much of the drawn path lies strictly inside the node's bounds on the plan, in world units. */
export function lengthInside(r: RoutedEdge, node: NodeItem): number {
  const rect = footprintBounds(node)
  let inside = 0
  for (let i = 0; i + 1 < r.samples.length; i++) {
    const a = r.samples[i]
    const b = r.samples[i + 1]
    const piece = Math.hypot(b.x - a.x, b.z - a.z)
    const steps = Math.max(1, Math.ceil(piece / 2))
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps
      const x = a.x + (b.x - a.x) * t
      const z = a.z + (b.z - a.z) * t
      if (x > rect.minX + 1e-6 && x < rect.maxX - 1e-6 && z > rect.minZ + 1e-6 && z < rect.maxZ - 1e-6) inside += piece / steps
    }
  }
  return inside
}
