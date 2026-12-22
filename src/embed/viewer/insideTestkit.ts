import { createDocument, createEdge, createNode } from '../../model/defaults'
import { contentOf, newSubDiagram } from '../../model/diagrams'
import { LINKED_DIAGRAM_CONCEPT } from '../../model/linkedDiagram'
import type { ArchDocument, ID, NodeItem, SubDiagram } from '../../model/types'

/** The shapes and the diagrams of the made-up drawing, by their ids. */
export const MILL = 'n_mill'
export const SIEVE = 'n_sieve'
export const SACKS = 'n_sacks'
export const ELSEWHERE = 'n_elsewhere'
export const IN_THE_MILL = 'g_mill'
export const IN_THE_SIEVE = 'g_sieve'

const shapeIn = (diagram: Pick<SubDiagram, 'layers'>, more: Partial<NodeItem> & Pick<NodeItem, 'id' | 'label'>): NodeItem => ({
  ...createNode({ id: more.id, layerId: diagram.layers[0].id, label: more.label }),
  ...more,
})

/**
 * A made-up drawing for the rows of the way inside a shape. At the top the shape "Mill" holds a diagram, and
 * in that diagram the shape "Sieve" holds one more. "Sacks" holds none, and "Elsewhere" links to a diagram
 * at an address, which the drawing does not carry.
 */
export function drawingOfTwoLevels(): ArchDocument {
  const doc = createDocument('The mill by the river')
  const inTheSieve = newSubDiagram('Inside Sieve', IN_THE_SIEVE)
  inTheSieve.nodes.n_mesh = shapeIn(inTheSieve, { id: 'n_mesh', label: 'Mesh' })
  const inTheMill = newSubDiagram('Inside Mill', IN_THE_MILL)
  inTheMill.nodes[SIEVE] = shapeIn(inTheMill, { id: SIEVE, label: 'Sieve', explodesTo: IN_THE_SIEVE })
  doc.nodes[MILL] = shapeIn(doc, { id: MILL, label: 'Mill', explodesTo: IN_THE_MILL })
  doc.nodes[SACKS] = shapeIn(doc, { id: SACKS, label: 'Sacks' })
  doc.nodes[ELSEWHERE] = shapeIn(doc, { id: ELSEWHERE, label: 'Elsewhere', concept: LINKED_DIAGRAM_CONCEPT, linkedDiagram: 'https://diagrams.example/the-bakery.json' })
  doc.diagrams = { [IN_THE_MILL]: inTheMill, [IN_THE_SIEVE]: inTheSieve }
  return doc
}

/**
 * The drawing that the weights of the bound were measured with (./stillBound.ts): shapes of 160 by 100 in rows
 * of fifty, 200 apart along a row and the rows 140 apart, every seventh a cylinder, and connectors that each
 * join a shape to another far along the rows. `shape` says what each is beyond that.
 */
export function rowsOfFifty(
  shapes: number,
  connectors: number,
  shape: (index: number) => Partial<Parameters<typeof createNode>[0]> = () => ({}),
  connector: Partial<Parameters<typeof createEdge>[0]> = {},
): ArchDocument {
  const doc = createDocument('Made up')
  const layerId = doc.layers[0].id
  for (let index = 0; index < shapes; index++) {
    const node: NodeItem = createNode({
      id: `n${index}`,
      layerId,
      kind: index % 7 === 0 ? 'cylinder' : 'roundedBox',
      x: (index % 50) * 200,
      z: Math.floor(index / 50) * 140,
      label: `S${index}`,
      size: { width: 160, depth: 100, height: 28 },
      ...shape(index),
    })
    doc.nodes[node.id] = node
  }
  for (let index = 0; index < connectors; index++) {
    doc.edges[`e${index}`] = createEdge({ id: `e${index}`, source: `n${index % shapes}`, target: `n${(index * 7 + 1) % shapes}`, ...connector })
  }
  return doc
}

/** A hundred shapes of the rows turned: they leave the connectors no lane between them, and the routes are past the bound of the still stage. */
export const someTurned = (index: number): { rotation?: number } => (index % 7 === 3 && index < 700 ? { rotation: (index * 17) % 360 || 17 } : {})

/** No connector of the rows takes as many search steps as this to find its sides: what their work may run past a bound by. */
export const ONE_CONNECTOR = 5_000_000

/** Lays a made drawing as the diagram `id` inside a shape of another, with the same shapes and connectors. */
export function laidInside(doc: ArchDocument, shape: ID, id: ID, inside: ArchDocument): ArchDocument {
  doc.diagrams = { ...doc.diagrams, [id]: { ...newSubDiagram(`Inside ${doc.nodes[shape].label}`, id), ...contentOf(inside) } }
  doc.nodes[shape].explodesTo = id
  return doc
}
