import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { pictureNames } from './pictureNames'

const CONNECTORS = 640
const BEND_POINTS = 200

/** Two boxes on one layer and 640 straight connectors between them, each with 200 bend points: 128,000 in all. */
function drawingOfManyBendPoints(): ArchDocument {
  const doc = createDocument('Many bend points')
  const layerId = doc.layers[0].id
  const from = createNode({ kind: 'box', layerId, x: 0, z: 0, label: 'From' })
  const to = createNode({ kind: 'box', layerId, x: 4000, z: 0, label: 'To' })
  doc.nodes[from.id] = from
  doc.nodes[to.id] = to
  for (let nth = 0; nth < CONNECTORS; nth += 1) {
    const waypoints = Array.from({ length: BEND_POINTS }, (_, at) => ({ x: 200 + at * 18, z: (at % 2 === 0 ? 100 : 140) + nth * 20 }))
    const edge = createEdge({ source: from.id, target: to.id, routing: 'straight', waypoints })
    doc.edges[edge.id] = edge
  }
  return doc
}

describe('the names of a flat picture of a drawing with very many corner points', () => {
  it('are said for a file of 640 connectors of 200 bend points, which is read without a repair', () => {
    const read = parseDocument(serializeDocument(drawingOfManyBendPoints()))
    expect(read.warnings).toEqual([])
    expect(pictureNames(read.doc, { diagram: null, width: 1280, height: 800, flat: true, facing: false })).toContain('"From", "To"')
  })
})
