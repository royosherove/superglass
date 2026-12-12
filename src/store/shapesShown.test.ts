import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { shapesShownIn } from './selectors'

describe('the shapes that are shown', () => {
  const doc = createDocument('Drawing')
  const upper = { ...createLayer('Upper', 1, 'l_upper'), visible: false }
  doc.layers.push(upper)
  doc.nodes.a = createNode({ id: 'a', layerId: doc.layers[0].id, x: 0, z: 0 })
  doc.nodes.b = createNode({ id: 'b', layerId: doc.layers[0].id, x: 300, z: 0 })
  doc.nodes.up = createNode({ id: 'up', layerId: upper.id, x: 0, z: 300 })

  it('are those on a layer that is visible', () => {
    expect([...shapesShownIn(doc, null)]).toEqual(['a', 'b'])
    expect([...shapesShownIn({ ...doc, layers: doc.layers.map((layer) => ({ ...layer, visible: true })) }, null)]).toEqual(['a', 'b', 'up'])
  })

  it('and, while only some shapes are on the stage, those of them', () => {
    expect([...shapesShownIn(doc, ['b', 'up', 'gone'])]).toEqual(['b'])
    expect([...shapesShownIn(doc, [])]).toEqual([])
  })
})
