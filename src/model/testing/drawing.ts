import { createDocument, createEdge, createLayer, createNode } from '../defaults'
import { contentOf, newSubDiagram } from '../diagrams'
import { STAGE_GAPS } from '../stageGaps'
import type { ArchDocument, EdgeFactory, EdgeItem, EdgeStyle, ID } from '../types'

/*
 * What the tests of a shape's neighbours share (the reading, ../neighbours.ts, and the map of it,
 * src/ui/neighbours), each written once: a connector with what it says and how it is drawn, and a drawing of
 * boxes in a row. And what the tests of the heights of layers share: a drawing of three layers with a diagram
 * inside one of its shapes.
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

/**
 * A drawing of three layers, low, mid (the ground layer) and top, 240 apart, with a box on each: a, b and c. The
 * box b opens a diagram whose layers have the same three ids, with the box in on its ground layer. With `inside`
 * that diagram is the one on the stage, laid there as the store lays it.
 */
export function storeys(inside = false): ArchDocument {
  const layers = () => [createLayer('Low', 0, 'low'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  const box = (id: ID, layerId: ID) => createNode({ id, layerId, kind: 'box', size: { height: 28 } })
  const doc = createDocument('Storeys')
  doc.layers = layers()
  doc.groundLayerId = 'mid'
  doc.settings.layerSpacing = 240
  doc.nodes = { a: box('a', 'low'), b: { ...box('b', 'mid'), explodesTo: 'g_in' }, c: box('c', 'top') }
  const within = { ...newSubDiagram('Inside b', 'g_in'), layers: layers(), groundLayerId: 'mid', nodes: { in: box('in', 'mid') } }
  doc.diagrams = { g_in: within }
  if (!inside) return doc
  return { ...doc, ...contentOf(within), openDiagramId: 'g_in', trail: [{ ...contentOf(doc), diagramId: null, viaNodeId: 'b' }] }
}

/** A copy of a document that brings `brought`, whatever it is, where the room under its layers is kept. */
export function bringing<D extends object>(doc: D, brought: unknown): D {
  return { ...doc, [STAGE_GAPS]: brought }
}
