import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, EdgeRouting } from '../model/types'
import { checkDocument } from './check'

/** A flow from the lower layer to the upper one, and one shape of the layer `of` that stands between its two ends. */
function flowUp(of: 'lower' | 'upper', routing: EdgeRouting): ArchDocument {
  const doc = createDocument('A flow between two layers')
  doc.layers.push(createLayer('Upper', 1, 'upper'))
  const [lower, upper] = doc.layers.map((layer) => layer.id)
  doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId: lower })
  doc.nodes.b = createNode({ id: 'b', x: 480, z: 0, layerId: upper })
  doc.nodes.between = createNode({ id: 'between', x: 240, z: 0, kind: 'box', size: { width: 40, depth: 260 }, layerId: of === 'lower' ? lower : upper })
  doc.edges.flow = createEdge({ id: 'flow', source: 'a', target: 'b', routing })
  return doc
}

function through(doc: ArchDocument): string[][] {
  return checkDocument(doc).filter((one) => one.kind === 'through').map((one) => one.shapes)
}

describe('what the check says of a flow between two layers that a person led round a shape of one of them', () => {
  it('a flow with held sides and bend points round the shape does not go round its own end: the shape makes it turn back', () => {
    const doc = createDocument('Led round by hand')
    doc.layers.push(createLayer('Upper', 1, 'upper'))
    const [lower, upper] = doc.layers.map((layer) => layer.id)
    doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId: lower })
    doc.nodes.b = createNode({ id: 'b', x: 480, z: -480, layerId: upper })
    // As wide as the gap between the two shapes, on the layer of the far end.
    doc.nodes.wall = createNode({ id: 'wall', x: 250, z: -240, kind: 'box', size: { width: 330, depth: 100 }, layerId: upper })
    doc.edges.flow = createEdge({ id: 'flow', source: 'a', target: 'b', sourceSide: 'e', targetSide: 'w', waypoints: [{ x: 120, z: -140 }, { x: 40, z: -140 }] })
    expect(checkDocument(doc).filter((one) => one.kind === 'loop' || one.kind === 'through')).toEqual([])
  })
})

describe('what the check says of a flow between two layers with a shape of one of them between its ends', () => {
  it.each(['orthogonal', 'curved'] as const)('a %s flow runs through no shape of the upper layer and none of the lower', (routing) => {
    expect(through(flowUp('upper', routing))).toEqual([])
    expect(through(flowUp('lower', routing))).toEqual([])
  })

  it('a straight flow runs through it, as on one layer', () => {
    expect(through(flowUp('upper', 'straight'))).toEqual([['between']])
  })
})
