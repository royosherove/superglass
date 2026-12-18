import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'

/**
 * A made-up drawing that lays a cable where its file says `"bundles": true`: two zones side by side with three
 * shapes each. Three curved connectors of one look join the two zones (one of them runs back), a fourth curved
 * one has another look, and a fifth keeps to right angles. One example lays a cable (samples/bikeShare/move.ts);
 * the rows and the pictures of cables are made from this one, which is theirs to turn.
 */

/** The ids of the three connectors that make the cable. */
export const CABLE_STRANDS = ['like1', 'like2', 'like3'] as const

export function cableDrawing(bundles: boolean): ArchDocument {
  const doc = createDocument('Cable')
  const layerId = doc.layers[0].id
  doc.nodes.west = createNode({ id: 'west', layerId, kind: 'zone', x: 0, z: 0, label: 'West', size: { width: 280, depth: 560 } })
  doc.nodes.east = createNode({ id: 'east', layerId, kind: 'zone', x: 760, z: 0, label: 'East', size: { width: 280, depth: 560 } })
  ;[-170, 0, 170].forEach((z, i) => {
    doc.nodes[`w${i + 1}`] = createNode({ id: `w${i + 1}`, layerId, kind: 'box', x: 0, z, label: `W${i + 1}` })
    doc.nodes[`e${i + 1}`] = createNode({ id: `e${i + 1}`, layerId, kind: 'box', x: 760, z, label: `E${i + 1}` })
  })
  doc.edges.like1 = createEdge({ id: 'like1', source: 'w1', target: 'e1', routing: 'curved' })
  doc.edges.like2 = createEdge({ id: 'like2', source: 'w2', target: 'e2', routing: 'curved' })
  doc.edges.like3 = createEdge({ id: 'like3', source: 'e3', target: 'w3', routing: 'curved' })
  doc.edges.unlike = createEdge({ id: 'unlike', source: 'w1', target: 'e2', routing: 'curved', sourceSide: 'e', sourceOffset: -0.6, targetSide: 'w', targetOffset: -0.6, style: { color: '#c2410c', dash: 'dashed' } })
  doc.edges.square = createEdge({ id: 'square', source: 'w3', target: 'e3', sourceSide: 's', targetSide: 's' })
  if (bundles) doc.settings.bundles = true
  return doc
}

/**
 * Two zones `way` apart with `count` shapes each, a row of one against a row of the other, 100 apart down the
 * zones, and a curved connector `c<i>` from each shape `w<i>` of the first zone to its like `e<i>` in the second.
 * `change` may turn the drawing before it is routed.
 */
export function cableRows(count: number, way: number, change?: (doc: ArchDocument) => void): ArchDocument {
  const doc = createDocument('Rows')
  const layerId = doc.layers[0].id
  const depth = count * 100 + 60
  doc.nodes.west = createNode({ id: 'west', layerId, kind: 'zone', x: 0, z: 0, label: '', size: { width: 280, depth } })
  doc.nodes.east = createNode({ id: 'east', layerId, kind: 'zone', x: way + 280, z: 0, label: '', size: { width: 280, depth } })
  for (let i = 0; i < count; i++) {
    const z = (i - (count - 1) / 2) * 100
    doc.nodes[`w${i}`] = createNode({ id: `w${i}`, layerId, kind: 'box', x: 0, z, label: '', size: { width: 120, depth: 60 } })
    doc.nodes[`e${i}`] = createNode({ id: `e${i}`, layerId, kind: 'box', x: way + 280, z, label: '', size: { width: 120, depth: 60 } })
    doc.edges[`c${i}`] = createEdge({ id: `c${i}`, source: `w${i}`, target: `e${i}`, routing: 'curved' })
  }
  doc.settings.bundles = true
  change?.(doc)
  return doc
}
