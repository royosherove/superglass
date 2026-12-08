import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument, ID } from '../model/types'
import { useDoc } from './docStore'

/** What the store does with a loop's logic: laid on a loop alone, gone when the loop is one no more. */

function drawing(): ArchDocument {
  const doc = createDocument('Loop logic')
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, kind: 'box', x: 0, z: 0, label: 'Tests' })
  doc.nodes.b = createNode({ id: 'b', layerId, kind: 'box', x: 400, z: 0, label: 'Merge' })
  doc.edges.loop = createEdge({ id: 'loop', source: 'a', target: 'a' })
  doc.edges.line = createEdge({ id: 'line', source: 'a', target: 'b' })
  return doc
}

const store = () => useDoc.getState()
const edge = (id: ID) => store().doc.edges[id]

beforeEach(() => store().setDocument(drawing()))

describe('the logic of a loop in the store', () => {
  it('is laid on a loop in one step, and one undo takes it back', () => {
    const steps = store().past.length
    store().updateEdge('loop', { logic: 'while' })
    expect(edge('loop').logic).toBe('while')
    expect(store().past.length).toBe(steps + 1)
    store().undo()
    expect('logic' in edge('loop')).toBe(false)
  })

  it('is not laid on a line between two shapes', () => {
    store().updateEdge('line', { logic: 'recursive' })
    expect('logic' in edge('line')).toBe(false)
  })

  it('goes off a connector whose ends become two shapes, and is not there when they are one shape again', () => {
    store().updateEdge('loop', { logic: 'while' })
    store().updateEdge('loop', { target: { nodeId: 'b' } })
    expect('logic' in edge('loop')).toBe(false)
    store().updateEdge('loop', { target: { nodeId: 'a' } })
    expect('logic' in edge('loop')).toBe(false)
  })

  it('stays while an end moves along its own shape', () => {
    store().updateEdge('loop', { logic: 'recursive' })
    store().updateEdge('loop', { source: { side: 's' } })
    expect(edge('loop').logic).toBe('recursive')
  })

  it('is taken off by a change that says nothing, and leaves no empty key behind', () => {
    store().updateEdge('loop', { logic: 'while' })
    store().updateEdge('loop', { logic: undefined })
    expect('logic' in edge('loop')).toBe(false)
  })
})
