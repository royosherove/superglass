import { describe, expect, it } from 'vitest'
import { sampleDocument } from '../commands/defs/testkit'
import { applyOps } from './ops'

/** The commands' sample: layers base (shapes a, b, c and a zone), mid (shape m) and top (empty), bottom to top. */
const layerIds = (doc: { layers: Array<{ id: string }> }) => doc.layers.map((l) => l.id)
const MID_WENT = 'The layer “Mid” had nothing left on it and was removed. Undo brings it back.'

describe('an operation that takes the last thing off a layer', () => {
  it('removeShape: the layer goes with it and the operation says so in its own answer', () => {
    const { doc, results } = applyOps(sampleDocument(), [{ op: 'removeShape', shape: 'm' }])
    expect(layerIds(doc)).toEqual(['base', 'top'])
    expect(results[0].say).toBe(MID_WENT)
  })

  it('moveToLayer: the layer the shape left goes', () => {
    const { doc, results } = applyOps(sampleDocument(), [{ op: 'moveToLayer', shape: 'm', layer: 'top' }])
    expect(layerIds(doc)).toEqual(['base', 'top'])
    expect(doc.nodes.m.layerId).toBe('top')
    expect(results[0].say).toContain(MID_WENT)
  })

  it('says it in the answer of the operation that emptied the layer, and in no other', () => {
    const { results } = applyOps(sampleDocument(), [
      { op: 'updateShape', shape: 'a', label: 'Renamed' },
      { op: 'removeShape', shape: 'm' },
      { op: 'updateShape', shape: 'b', label: 'Renamed too' },
    ])
    expect(results.map((result) => result.say?.includes(MID_WENT) ?? false)).toEqual([false, true, false])
  })

  it('keeps a layer that was empty before, and one that the batch has just added', () => {
    const { doc, results } = applyOps(sampleDocument(), [{ op: 'addLayer', name: 'New' }, { op: 'updateShape', shape: 'a', label: 'Renamed' }])
    expect(doc.layers.map((l) => l.name)).toEqual(expect.arrayContaining(['Top', 'New']))
    expect(results.every((result) => !result.say?.includes('nothing left'))).toBe(true)
  })

  it('keeps a locked layer and says why', () => {
    const { doc, results } = applyOps(sampleDocument(), [{ op: 'updateLayer', layer: 'mid', locked: true }, { op: 'removeShape', shape: 'm' }])
    expect(layerIds(doc)).toEqual(['base', 'mid', 'top'])
    expect(results[1].say).toBe('The layer “Mid” has nothing left on it; it is locked, so it stays.')
  })

  it('keeps the last layer of a diagram', () => {
    const { doc } = applyOps(sampleDocument(), [{ op: 'removeLayer', layer: 'top' }, { op: 'removeShape', shape: 'm' }, ...['a', 'b', 'c'].map((id) => ({ op: 'removeShape', shape: id }))])
    expect(doc.layers.length).toBeGreaterThanOrEqual(1)
    expect(layerIds(doc)).not.toContain('mid')
  })
})
