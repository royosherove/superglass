import { footprintUnion, nodeBaseY, nodeTopY, pointInFootprint } from '../../model/geometry'
import { isNodeEditable } from '../../model/layers'
import type { ArchDocument, ID, NodeItem, Vec3 } from '../../model/types'

/**
 * What the gizmo moves, and where it sits. Pure functions of the document.
 */

/**
 * The shapes that ride along when zones are moved on their layer plane: editable shapes on the zone's own layer,
 * smaller than the zone, whose centre lies inside it; a zone inside a zone brings its own contents too.
 *
 * This is deliberately the same rule dragging a zone by hand follows (interaction module), so that moving a zone
 * with an arrow of the gizmo and moving it with the mouse carry exactly the same shapes.
 */
export function zonePassengers(doc: ArchDocument, ids: readonly ID[]): ID[] {
  const taken = new Set(ids)
  const passengers: ID[] = []
  const zones = ids.map((id) => doc.nodes[id]).filter((n): n is NodeItem => !!n && n.kind === 'zone')
  const all = Object.values(doc.nodes)
  while (zones.length > 0) {
    const zone = zones.pop()!
    const area = zone.size.width * zone.size.depth
    for (const node of all) {
      if (taken.has(node.id) || node.layerId !== zone.layerId) continue
      if (node.size.width * node.size.depth >= area || !isNodeEditable(doc, node)) continue
      if (!pointInFootprint(zone, node.position)) continue
      taken.add(node.id)
      passengers.push(node.id)
      if (node.kind === 'zone') zones.push(node)
    }
  }
  return passengers
}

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
