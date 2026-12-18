import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { NewNodeInput } from '../model/defaults'
import type { ArchDocument, EdgeRouting } from '../model/types'
import { checkDocument } from './check'

/** Two shapes, a flow from one to the other, and one shape that stands between them. */
function flowAcross(between: Pick<NewNodeInput, 'concept'>, routing: EdgeRouting): ArchDocument {
  const doc = createDocument('A flow')
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId })
  doc.nodes.b = createNode({ id: 'b', x: 480, z: 0, layerId })
  // The rule reads what the shape says it is, whatever pack brings that kind.
  doc.nodes.between = { ...createNode({ id: 'between', x: 240, z: 0, kind: 'box', size: { width: 40, depth: 260 }, layerId }), ...between }
  doc.edges.flow = createEdge({ id: 'flow', source: 'a', target: 'b', routing })
  return doc
}

function through(doc: ArchDocument): string[][] {
  return checkDocument(doc).filter((one) => one.kind === 'through').map((one) => one.shapes)
}

describe('what the check says of a flow across a Trust boundary line', () => {
  it.each(['straight', 'orthogonal', 'curved'] as const)('a %s flow that crosses the line runs through nothing', (routing) => {
    expect(through(flowAcross({ concept: 'threat-trust-line' }, routing))).toEqual([])
  })

  it('a straight flow across any other shape runs through it', () => {
    expect(through(flowAcross({}, 'straight'))).toEqual([['between']])
  })
})
