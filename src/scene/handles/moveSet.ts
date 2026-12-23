import { footprintUnion, nodeBaseY, nodeTopY } from '../../model/geometry'
import type { ArchDocument, NodeItem, Vec3 } from '../../model/types'

/**
 * What the gizmo moves, and where it sits. Pure functions of the document.
 */

/**
 * The shapes that ride along when zones are moved on their layer plane: the model's walk, the one that dragging
 * a zone by hand follows, so that an arrow of the gizmo and the mouse carry exactly the same shapes.
 */
export { zonePassengers } from '../../model/lineUp'

/** Where the handles that sit on top of one shape are anchored: the middle of its top face. */
export function topCentre(doc: ArchDocument, node: NodeItem): Vec3 {
  return { x: node.position.x, y: nodeTopY(doc, node), z: node.position.z }
}

/** Where the gizmo of several shapes sits: the centre of the box around all of them. */
export function centreOfSeveral(doc: ArchDocument, nodes: readonly NodeItem[]): Vec3 | null {
  const plan = footprintUnion(nodes)
  if (!plan) return null
  let low = Infinity
  let high = -Infinity
  for (const node of nodes) {
    low = Math.min(low, nodeBaseY(doc, node))
    high = Math.max(high, nodeTopY(doc, node))
  }
  return { x: (plan.minX + plan.maxX) / 2, y: (low + high) / 2, z: (plan.minZ + plan.maxZ) / 2 }
}
