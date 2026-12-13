import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument, EdgeEnd } from '../model/types'
import { serializeDocument } from '../model/validate'

/**
 * A drawing as a copy of the app saved it while the side of a connector's end was a side of the shape itself and
 * turned with it: what the reader of a file ties once to the sides of the stage. For the rows of the model, of
 * the page and of the server that hold that reading.
 */

/** What a file says on a connector whose end has a side on a rotated shape. */
export const SIDES_MARK = '"sides": "stage"'

/** A wide box, rotated or not, with the connector `line` from the place a person gave it on one of its sides. */
export function boxWithALine(rotation: number, source: Partial<EdgeEnd> = { side: 'e', offset: 0.4 }): ArchDocument {
  const doc = createDocument('Sides')
  const layerId = doc.layers[0].id
  doc.nodes.wide = createNode({ id: 'wide', layerId, kind: 'box', x: 0, z: 0, size: { width: 160, depth: 80 }, rotation })
  doc.nodes.far = createNode({ id: 'far', layerId, kind: 'box', x: 400, z: 0 })
  const edge = createEdge({ id: 'line', source: 'wide', target: 'far' })
  edge.source = { nodeId: 'wide', side: 'auto', ...source }
  doc.edges.line = edge
  return doc
}

/** The text of a drawing as it was saved before: what this build writes, without the mark on any connector. */
export function savedBefore(doc: ArchDocument): string {
  return serializeDocument(doc).replace(new RegExp(`,?\\s*${SIDES_MARK}`, 'g'), '')
}

/** Where the east end at 0.4 of `boxWithALine(90)` stood: the east of a box turned a quarter faced south. */
export const STOOD_AFTER_A_QUARTER: EdgeEnd = { nodeId: 'wide', side: 's', offset: -0.4 }
