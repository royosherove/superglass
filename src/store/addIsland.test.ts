import { beforeEach, describe, expect, it } from 'vitest'
import { createLayer } from '../model/defaults'
import { harbourPiers } from '../model/testing/harbourPiers'
import { useDoc } from './docStore'

const store = () => useDoc.getState()
const ISLAND = { floor: 1, box: { x: 0, z: 0, width: 400, depth: 320 } }

describe('the store makes an island', () => {
  beforeEach(() => store().setDocument(harbourPiers()))

  it('adds the layer and moves the shapes in one undo step, named and coloured as a layer that is added', () => {
    const id = store().addIsland(ISLAND, ['buoy', 'nobody'])
    expect(store().past).toHaveLength(1)
    expect(store().doc.layers.map((layer) => layer.id)).toEqual(['water', 'west', 'east', id, 'crane'])
    expect(store().doc.layers[3]).toEqual({ ...createLayer('Layer 5', 4, id!), beside: true, sheetX: 0, sheetZ: 0, sheetWidth: 400, sheetDepth: 320 })
    expect(store().doc.nodes.buoy.layerId).toBe(id)
    store().undo()
    expect(store().doc.layers).toHaveLength(4)
    expect(store().doc.nodes.buoy.layerId).toBe('water')
  })

  it('answers null and writes nothing where the drawing has no such floor', () => {
    const before = store().doc
    expect(store().addIsland({ ...ISLAND, floor: 9 }, ['buoy'])).toBeNull()
    expect(store().doc).toBe(before)
  })
})
