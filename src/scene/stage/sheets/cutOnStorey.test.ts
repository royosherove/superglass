import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { layersNamed, stackOf } from '../../../model/testing/storeyStack'
import type { Layer } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { layersAboveCut } from '../../layerDive'
import { cutIn, pinCut, raiseCutTo } from './layerCut'

/** Bottom → top: a cellar, a storey of three (yard, barn, shed), a loft and an attic. */
const farm = () => layersNamed('cellar', 'yard', 'barn+', 'shed+', 'loft', 'attic')
const pinnedAt = (id: string) => ({ layerCutId: id, layerCutHeldId: null })
const hide = (layers: Layer[], ...ids: string[]) => layers.forEach((layer) => (layer.visible = !ids.includes(layer.id)))

describe('a cut at a layer that shares its storey', () => {
  it('takes away the layers of the storeys above, the same at each layer of the storey, shown or hidden', () => {
    const layers = farm()
    hide(layers, 'barn', 'attic')
    for (const at of ['yard', 'barn', 'shed']) expect(layersAboveCut({ layers }, at)).toEqual(['loft', 'attic'])
    expect(layersAboveCut({ layers }, 'cellar')).toEqual(['yard', 'barn', 'shed', 'loft', 'attic'])
    expect(layersAboveCut({ layers }, 'loft')).toEqual(['attic'])
    expect(layersAboveCut({ layers }, 'attic')).toEqual([])
    expect(layersAboveCut({ layers }, 'gone')).toEqual([])
    expect(layersAboveCut({ layers }, null)).toEqual([])
  })

  it('counts beneath the shown layers of the storeys beneath, the same at each layer of the storey', () => {
    const layers = farm()
    for (const at of ['yard', 'barn', 'shed']) expect(cutIn(pinnedAt(at), { layers })?.beneath).toBe(1)
    expect(cutIn(pinnedAt('loft'), { layers })?.beneath).toBe(4)
    hide(layers, 'cellar', 'barn')
    for (const at of ['yard', 'barn', 'shed']) expect(cutIn(pinnedAt(at), { layers })?.beneath).toBe(0)
    expect(cutIn(pinnedAt('loft'), { layers })?.beneath).toBe(2)
  })

  it('names the layers of its storey that show, in the order of the list, and not a hidden one', () => {
    const layers = farm()
    expect(cutIn(pinnedAt('yard'), { layers })?.mates).toEqual(['barn', 'shed'])
    expect(cutIn(pinnedAt('barn'), { layers })?.mates).toEqual(['yard', 'shed'])
    expect(cutIn(pinnedAt('shed'), { layers })?.mates).toEqual(['yard', 'barn'])
    hide(layers, 'barn')
    expect(cutIn(pinnedAt('yard'), { layers })?.mates).toEqual(['shed'])
    expect(cutIn(pinnedAt('barn'), { layers })).toMatchObject({ hidden: true, mates: ['yard', 'shed'] })
    expect(cutIn(pinnedAt('cellar'), { layers })?.mates).toEqual([])
    expect(cutIn(pinnedAt('attic'), { layers })?.mates).toEqual([])
  })

  it('has the last layer of its storey as the top of what is left, which alone bears the rule line', () => {
    const layers = farm()
    for (const at of ['yard', 'barn', 'shed']) expect(cutIn(pinnedAt(at), { layers })?.top).toBe('shed')
    expect(cutIn(pinnedAt('cellar'), { layers })?.top).toBe('cellar')
    expect(cutIn(pinnedAt('attic'), { layers })?.top).toBe('attic')
  })
})

describe('a pinned cut and a layer of its own storey', () => {
  beforeEach(() => {
    useDoc.getState().setDocument(stackOf(['cellar', 'yard', 'barn+', 'loft']))
    useUI.setState({ layerCutId: null, layerCutHeldId: null })
  })
  afterEach(() => useUI.setState({ layerCutId: null, layerCutHeldId: null }))

  it('stays where it is when that layer becomes the place of work, and goes up to a layer of a storey above', () => {
    pinCut('yard')
    expect(raiseCutTo('barn')).toBe(false)
    expect(useUI.getState().layerCutId).toBe('yard')
    expect(raiseCutTo('loft')).toBe(true)
    expect(useUI.getState().layerCutId).toBe('loft')
  })
})

/** A sequence of numbers from 0 up to 1 that is the same in every run. */
function sequence(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

describe('a list in which no layer stands beside another', () => {
  it('is cut as before in 2,000 lists with layers hidden at random', () => {
    const next = sequence(2398)
    let differ = 0
    for (let round = 0; round < 2000; round++) {
      const count = 1 + Math.floor(next() * 9)
      const layers = layersNamed(...Array.from({ length: count }, (_, at) => `l${at}`))
      layers.forEach((layer) => (layer.visible = next() > 0.3))
      const at = Math.floor(next() * count)
      const id = layers[at].id
      const above = layers.slice(at + 1).map((layer) => layer.id)
      const beneath = layers.slice(0, at).filter((layer) => layer.visible).length
      const cut = cutIn(pinnedAt(id), { layers })
      const same =
        JSON.stringify(layersAboveCut({ layers }, id)) === JSON.stringify(above) &&
        JSON.stringify(cut?.above) === JSON.stringify(above) &&
        cut?.beneath === beneath &&
        cut.mates.length === 0 &&
        cut.top === id &&
        cut.hidden === !layers[at].visible
      if (!same) differ++
    }
    expect(differ).toBe(0)
  })
})
