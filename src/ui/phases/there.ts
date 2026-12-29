import type { ArchDocument, ID } from '../../model/types'
import type { PhaseHolds } from '../../store/uiStore'

/**
 * What of the open diagram is there as of the phase that holds the stage, read from what the store holds of the
 * model's answer (`PhaseHolds`: the shapes that are there, and the connectors that are not there though both
 * their ends are). The rule is the model's `thereIn`; nothing here asks it again or writes a clause of it.
 */

/** True for a connector of the open diagram that is not there: the phase took it away, or one of its ends. */
export function connectorGone(doc: ArchDocument, holds: PhaseHolds, there: ReadonlySet<ID>, id: ID): boolean {
  const edge = doc.edges[id]
  return holds.gone.includes(id) || !there.has(edge.source.nodeId) || !there.has(edge.target.nodeId)
}

/** True for a shape or a connector of the open diagram that is not there; false for one that the diagram does not have. */
export function itemGone(doc: ArchDocument, holds: PhaseHolds, item: { node: ID } | { connector: ID }): boolean {
  if ('node' in item) return Object.hasOwn(doc.nodes, item.node) && !holds.shapes.includes(item.node)
  return Object.hasOwn(doc.edges, item.connector) && connectorGone(doc, holds, new Set(holds.shapes), item.connector)
}

/** How many connectors of the open diagram are there: what the status bar counts beside the shapes. */
export function connectorsThere(doc: ArchDocument, holds: PhaseHolds): number {
  const there = new Set(holds.shapes)
  return Object.keys(doc.edges).filter((id) => !connectorGone(doc, holds, there, id)).length
}
