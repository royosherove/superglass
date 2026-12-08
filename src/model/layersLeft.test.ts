import { describe, expect, it } from 'vitest'
import { createLayer, createNode } from './defaults'
import { dropEmptyLayers, layersLeftEmpty, leftEmptySentence, leftEmptyTold, thingsOnLayers, type Stack } from './layersLeft'
import type { NodeItem } from './types'

/** Layers low, mid and top (bottom to top, low the ground) with the given things standing on them. */
function stack(things: Array<Partial<NodeItem> & { id: string; layerId: string }>, locked: string[] = []): Stack {
  const layers = [createLayer('Low', 0, 'low'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  for (const layer of layers) layer.locked = locked.includes(layer.id)
  return { layers, groundLayerId: 'low', nodes: Object.fromEntries(things.map((thing) => [thing.id, createNode(thing)])) }
}

const ids = (layers: ReadonlyArray<{ id: string }>) => layers.map((layer) => layer.id)
const left = (before: Stack, after: Stack) => layersLeftEmpty(thingsOnLayers(before.nodes), after)

describe('a layer that loses its last thing', () => {
  const full = () => stack([{ id: 'a', layerId: 'low' }, { id: 'b', layerId: 'low' }, { id: 'm', layerId: 'mid' }])

  it('goes when its last thing is deleted', () => {
    expect(ids(left(full(), stack([{ id: 'a', layerId: 'low' }, { id: 'b', layerId: 'low' }])).gone)).toEqual(['mid'])
  })

  it('goes when its last thing is carried to another layer', () => {
    expect(ids(left(full(), stack([{ id: 'a', layerId: 'low' }, { id: 'b', layerId: 'low' }, { id: 'm', layerId: 'top' }])).gone)).toEqual(['mid'])
  })

  it('stays while one thing of several is left on it', () => {
    expect(left(full(), stack([{ id: 'a', layerId: 'low' }, { id: 'm', layerId: 'mid' }]))).toEqual({ gone: [], locked: [] })
  })

  it('stays when it was empty before: it is the loss that deletes, never emptiness', () => {
    // Top has nothing on it before and after, as a layer just added has, or one that Undo brought back empty.
    expect(left(full(), stack([{ id: 'a', layerId: 'low' }, { id: 'm', layerId: 'mid' }])).gone).toEqual([])
    expect(left(stack([]), stack([])).gone).toEqual([])
  })

  it('stays when it is locked, and is named apart', () => {
    const after = stack([{ id: 'a', layerId: 'low' }, { id: 'b', layerId: 'low' }], ['mid'])
    expect(left(full(), after)).toEqual({ gone: [], locked: [after.layers[1]] })
  })

  it('never takes the last layer: when every layer is emptied at once the ground layer stays', () => {
    expect(ids(left(stack([{ id: 'a', layerId: 'low' }, { id: 'm', layerId: 'mid' }, { id: 't', layerId: 'top' }]), stack([])).gone)).toEqual(['mid', 'top'])
  })

  it('never takes the only layer of a diagram', () => {
    const one = (things: Parameters<typeof stack>[0]): Stack => ({ ...stack(things), layers: [createLayer('Low', 0, 'low')] })
    expect(left(one([{ id: 'a', layerId: 'low' }]), one([])).gone).toEqual([])
  })

  it('counts what the Layers pane counts: a zone, a text or a note alone holds its layer, a connector holds none', () => {
    const zone = stack([{ id: 'a', layerId: 'low' }, { id: 'z', layerId: 'mid', kind: 'zone' }])
    expect(thingsOnLayers(zone.nodes)).toEqual({ low: 1, mid: 1 })
    expect(left(zone, zone).gone).toEqual([])
    expect(ids(left(zone, stack([{ id: 'a', layerId: 'low' }])).gone)).toEqual(['mid'])
  })
})

describe('taking the emptied layers out of the stack', () => {
  it('removes them and moves the ground to the layer that takes its place', () => {
    const diagram = stack([{ id: 'm', layerId: 'mid' }])
    dropEmptyLayers(diagram, ['low', 'top'])
    expect(ids(diagram.layers)).toEqual(['mid'])
    expect(diagram.groundLayerId).toBe('mid')
  })

  it('leaves the last layer where it is', () => {
    const diagram = stack([])
    dropEmptyLayers(diagram, ['low', 'mid', 'top'])
    expect(ids(diagram.layers)).toEqual(['top'])
  })
})

describe('what is said of it', () => {
  const [low, mid, top] = stack([]).layers

  it('names one layer and says that Undo brings it back', () => {
    expect(leftEmptySentence({ gone: [mid], locked: [] })).toBe('The layer “Mid” had nothing left on it and was removed. Undo brings it back.')
  })

  it('says several layers in one sentence', () => {
    expect(leftEmptySentence({ gone: [low, mid, top], locked: [] })).toBe('The layers “Low”, “Mid” and “Top” had nothing left on them and were removed. Undo brings them back.')
  })

  it('says why a locked layer stays', () => {
    expect(leftEmptySentence({ gone: [], locked: [mid] })).toBe('The layer “Mid” has nothing left on it; it is locked, so it stays.')
  })

  it('says nothing when no layer lost its last thing', () => {
    expect(leftEmptySentence({ gone: [], locked: [] })).toBe('')
  })

  it('says the same without the way back, for a deed that names the way back once in its own sentence', () => {
    expect(leftEmptyTold({ gone: [mid], locked: [] })).toBe('The layer “Mid” had nothing left on it and was removed.')
    expect(leftEmptyTold({ gone: [low, mid, top], locked: [] })).toBe('The layers “Low”, “Mid” and “Top” had nothing left on them and were removed.')
    expect(leftEmptyTold({ gone: [mid], locked: [top] })).toBe('The layer “Mid” had nothing left on it and was removed. The layer “Top” has nothing left on it; it is locked, so it stays.')
    expect(leftEmptyTold({ gone: [], locked: [] })).toBe('')
  })
})
