import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { checkContent } from './check'

type Dot = 'n' | 'e' | 's' | 'w'

/** A shape with an arrow to a neighbour on its right, and a loop pulled out of one of its dots: where it comes back in is left to choose. */
function loopOutOf(dot: Dot): ArchDocument {
  const doc = createDocument('Loops')
  for (const [id, x] of [
    ['a', 0],
    ['b', 400],
  ] as const) {
    doc.nodes[id] = createNode({ id, x, z: 0, layerId: doc.layers[0].id })
  }
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
  doc.edges.loop = createEdge({ id: 'loop', source: 'a', target: 'a', sourceSide: dot })
  return doc
}

describe('what the check says of a connector from a shape to itself', () => {
  it.each(['n', 'e', 's', 'w'] as const)('finds no fault in a loop pulled out of the %s dot of a shape', (dot) => {
    const doc = loopOutOf(dot)
    expect(checkContent(doc, doc, null).filter((one) => one.connectors.includes('loop')).map((one) => one.message)).toEqual([])
  })
})
