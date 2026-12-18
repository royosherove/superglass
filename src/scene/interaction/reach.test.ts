import { afterEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { edgeReacts, nodeReacts } from './reach'

/** What stands back while other things stand out is not there for the pointer, as what is on a layer out of focus. */

function sample(): ArchDocument {
  const doc = createDocument('Reach')
  const layerId = doc.layers[0].id
  for (const id of ['a', 'b', 'c']) doc.nodes[id] = createNode({ id, layerId })
  for (const [id, source, target] of [['ab', 'a', 'b'], ['bc', 'b', 'c']]) doc.edges[id] = createEdge({ id, source, target })
  return doc
}

const startUi = useUI.getState()
afterEach(() => useUI.setState(startUi, true))

describe('the pointer, while some shapes and connectors stand out', () => {
  it('reaches everything while nothing stands out', () => {
    const doc = sample()
    expect(Object.values(doc.nodes).map((node) => nodeReacts(doc, node))).toEqual([true, true, true])
    expect(Object.values(doc.edges).map((edge) => edgeReacts(doc, edge))).toEqual([true, true])
  })

  it('reaches what stands out and nothing else', () => {
    const doc = sample()
    useUI.getState().setStandOut({ nodeIds: ['a', 'b'], edgeIds: ['ab'] })
    expect(Object.values(doc.nodes).map((node) => nodeReacts(doc, node))).toEqual([true, true, false])
    expect(Object.values(doc.edges).map((edge) => edgeReacts(doc, edge))).toEqual([true, false])
  })

  it('does not reach a connector that stands back between two shapes that stand out', () => {
    const doc = sample()
    useUI.getState().setStandOut({ nodeIds: ['a', 'b', 'c'], edgeIds: ['ab'] })
    expect(edgeReacts(doc, doc.edges.bc)).toBe(false)
  })
})
