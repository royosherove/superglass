import { createDocument, createEdge, createNode } from '../defaults'
import type { ArchDocument, EdgeFactory, EdgeItem, EdgeStyle, ID } from '../types'

/*
 * What the tests of a shape's neighbours share (the reading, ../neighbours.ts, and the map of it,
 * src/ui/neighbours), each written once: a connector with what it says and how it is drawn, and a drawing of
 * boxes in a row.
 */

/** A connector between two shapes: its text, what is stored on it for a run, how a person drew it. */
export function wire(id: ID, source: ID, target: ID, label = '', factory?: Partial<EdgeFactory>, style?: Partial<EdgeStyle>): EdgeItem {
  return { ...createEdge({ id, source, target, label, style }), ...(factory ? { factory } : {}) }
}

/** A drawing of boxes on one layer, each called by its id, standing in a row in the order given, joined by `edges`. */
export function drawing(ids: readonly ID[], edges: readonly EdgeItem[]): ArchDocument {
  const doc = createDocument()
  ids.forEach((id, at) => (doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, kind: 'box', label: id, x: at * 200, z: 0 })))
  for (const edge of edges) doc.edges[edge.id] = edge
  return doc
}
