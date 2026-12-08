import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { NewEdgeInput, NewNodeInput } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'

/** A drawing for a test of the router: the one place that makes it. */

/** A shape of such a drawing: what `createNode` takes, under its id, on the lowest layer (0) unless it names another. */
export type NodeSpec = Omit<NewNodeInput, 'layerId'> & { id: string; layer?: number }

/** A connector of such a drawing: from `a` to `b`, called `e1`, `e2`, … in the order given, unless it says otherwise. */
export type EdgeSpec = Omit<NewEdgeInput, 'source' | 'target'> & { id?: string; source?: string; target?: string }

/** A document of `layers` layers (bottom to top: the first on the ground, then `l2`, `l3`, …) with these shapes and connectors. */
export function makeDoc(nodes: readonly NodeSpec[], edges: readonly EdgeSpec[] = [], layers = 1): ArchDocument {
  const doc = createDocument('test')
  for (let i = 1; i < layers; i++) doc.layers.push(createLayer(`Layer ${i + 1}`, i, `l${i + 1}`))
  for (const { layer, ...spec } of nodes) {
    const node = createNode({ ...spec, layerId: doc.layers[layer ?? 0].id })
    doc.nodes[node.id] = node
  }
  edges.forEach((spec, i) => {
    const edge = createEdge({ id: `e${i + 1}`, source: 'a', target: 'b', ...spec })
    doc.edges[edge.id] = edge
  })
  return doc
}
