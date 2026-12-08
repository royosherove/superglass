import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from './defaults'
import { halfShownEdges } from './halfShown'
import type { ArchDocument } from './types'

/** Three layers, bottom to top, a shape on each and a connector up from each to the next: `ab` and `bc`; `aa` stays on the lowest. */
function stack(): ArchDocument {
  const doc = createDocument('half shown')
  const [low] = doc.layers
  const mid = createLayer('Middle', 1, 'mid')
  const top = createLayer('Top', 2, 'top')
  doc.layers.push(mid, top)
  doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId: low.id })
  doc.nodes.a2 = createNode({ id: 'a2', x: 300, z: 0, layerId: low.id })
  doc.nodes.b = createNode({ id: 'b', x: 0, z: 0, layerId: mid.id })
  doc.nodes.c = createNode({ id: 'c', x: 0, z: 0, layerId: top.id })
  doc.edges.aa = createEdge({ id: 'aa', source: 'a', target: 'a2' })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
  doc.edges.bc = createEdge({ id: 'bc', source: 'b', target: 'c' })
  return doc
}

function hide(doc: ArchDocument, ...ids: string[]): void {
  for (const layer of doc.layers) if (ids.includes(layer.id)) layer.visible = false
}

describe('the connectors of which one end is shown', () => {
  it('are none while every layer is shown', () => {
    expect(halfShownEdges(stack())).toEqual([])
  })

  it('are those into a hidden layer, each with the end that is seen and the layer of the other', () => {
    const doc = stack()
    hide(doc, 'mid')
    expect(halfShownEdges(doc)).toEqual([
      { edge: doc.edges.ab, shown: 'source', awayLayerId: 'mid' },
      { edge: doc.edges.bc, shown: 'target', awayLayerId: 'mid' },
    ])
  })

  it('come in the order of the document, whichever end is seen', () => {
    const doc = stack()
    hide(doc, 'top')
    expect(halfShownEdges(doc).map((half) => [half.edge.id, half.shown, half.awayLayerId])).toEqual([['bc', 'source', 'top']])
  })

  it('leave out a connector with both ends hidden, and one with both shown', () => {
    const doc = stack()
    hide(doc, 'mid', 'top')
    expect(halfShownEdges(doc).map((half) => half.edge.id)).toEqual(['ab'])
  })

  it('leave out a connector whose shape is gone', () => {
    const doc = stack()
    hide(doc, 'mid')
    delete doc.nodes.c
    expect(halfShownEdges(doc).map((half) => half.edge.id)).toEqual(['ab'])
  })

  it('ask whoever knows more than the eye which layers are shown', () => {
    const doc = stack()
    // Every eye is open: a way of looking takes the top layer away.
    expect(halfShownEdges(doc, (layer) => layer.id !== 'top')).toEqual([{ edge: doc.edges.bc, shown: 'source', awayLayerId: 'top' }])
    // And it may be asked for the eye and that way together.
    hide(doc, 'mid')
    expect(halfShownEdges(doc, (layer) => layer.visible && layer.id !== 'top').map((half) => half.edge.id)).toEqual(['ab'])
  })

  it('store nothing: the document is as it was', () => {
    const doc = stack()
    hide(doc, 'mid')
    const before = JSON.stringify(doc)
    halfShownEdges(doc)
    expect(JSON.stringify(doc)).toBe(before)
  })
})
