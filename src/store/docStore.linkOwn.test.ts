import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument, ID } from '../model/types'
import { ANSWERED_BY_EVERY_OBJECT } from '../testing/answeredByEveryObject'
import { useDoc } from './docStore'

/**
 * A shape is linked to a diagram that is one of the drawing's own entries. A name that every object answers to is
 * the name of no diagram: linking by it leaves the drawing as linking by a name that is not there does.
 */

const store = () => useDoc.getState()

/** Two shapes; the first opens the one diagram of the drawing. */
function drawing(): ArchDocument {
  const doc = createDocument()
  const layerId = doc.layers[0].id
  doc.diagrams = { g1: newSubDiagram('Inside', 'g1') }
  doc.nodes = { a: { ...createNode({ layerId, id: 'a' }), explodesTo: 'g1' }, b: createNode({ layerId, id: 'b', x: 300 }) }
  return doc
}

describe('linking shapes to a diagram', () => {
  beforeEach(() => store().setDocument(drawing()))

  it.each(ANSWERED_BY_EVERY_OBJECT)('leaves the drawing as it is for a name that is no diagram of the drawing: name %i', (_place, name) => {
    const before = store().doc
    store().linkSubDiagram(['a', 'b'], name)
    expect(store().doc).toBe(before)
  })

  it('leaves the drawing as it is for a name that nothing answers to', () => {
    const before = store().doc
    store().linkSubDiagram(['a', 'b'], 'gone')
    expect(store().doc).toBe(before)
  })

  it('leaves the drawing as it is for a list of one id, which is no name of a diagram', () => {
    const before = store().doc
    store().linkSubDiagram(['a', 'b'], ['g1'] as unknown as ID)
    expect(store().doc).toBe(before)
  })

  it('links a shape to a diagram that the drawing holds', () => {
    store().linkSubDiagram(['b'], 'g1')
    expect(store().doc.nodes.b.explodesTo).toBe('g1')
  })
})
