import { describe, expect, it } from 'vitest'
import { createLayer } from './defaults'
import { addLayerAt, addLayerBeside, keepLayers, layLayers, moveLayerAt, takeLayerAt } from './layerList'
import { layerHeights } from './layerRoom'
import { applyLayerMerge, planLayerMerge } from './layers'
import { storeyRuns } from './storey'
import { stackOf, layersNamed } from './testing/storeyStack'
import type { Layer } from './types'

const stack = (...names: string[]): Layer[] => names.map((name, at) => createLayer(name, at, name))
const names = (layers: readonly Layer[]) => layers.map((layer) => layer.name)
const storeys = (layers: readonly Layer[]) => storeyRuns(layers).map(names)

describe('the one writer of a list of layers', () => {
  it.each([
    [0, ['roof', 'ground', 'first', 'second']],
    [1, ['ground', 'roof', 'first', 'second']],
    [3, ['ground', 'first', 'second', 'roof']],
  ])('adds a layer as the %i-th from the lowest, and the list is the list it was', (at, after) => {
    const layers = stack('ground', 'first', 'second')
    const roof = createLayer('roof', 3, 'roof')
    const list = layers
    addLayerAt(layers, at, roof)
    expect(names(layers)).toEqual(after)
    expect(layers).toBe(list)
    expect(layers[at]).toBe(roof)
  })

  it('takes one layer out and leaves the others in their order', () => {
    const layers = stack('ground', 'first', 'second')
    const [ground, , second] = layers
    takeLayerAt(layers, 1)
    expect(layers).toEqual([ground, second])
    expect(layers[1]).toBe(second)
  })

  it.each([
    [0, 2, ['first', 'second', 'ground', 'third']],
    [3, 0, ['third', 'ground', 'first', 'second']],
    [1, 2, ['ground', 'second', 'first', 'third']],
    [2, 2, ['ground', 'first', 'second', 'third']],
  ])('moves the %i-th layer: it is the %i-th afterwards', (from, to, after) => {
    const layers = stack('ground', 'first', 'second', 'third')
    const moved = layers[from]
    moveLayerAt(layers, from, to)
    expect(names(layers)).toEqual(after)
    expect(layers[to]).toBe(moved)
  })

  it('keeps the layers that stay, in their order, in a new list: the list of before is as it was', () => {
    const diagram = { layers: stack('ground', 'first', 'second', 'third') }
    const before = diagram.layers
    const [ground, , second] = before
    keepLayers(diagram, (layer) => layer.name !== 'first' && layer.name !== 'third')
    expect(diagram.layers).not.toBe(before)
    expect(names(before)).toEqual(['ground', 'first', 'second', 'third'])
    expect(diagram.layers).toEqual([ground, second])
    expect(diagram.layers[0]).toBe(ground)
  })

  it('lays the very list that it is handed', () => {
    const diagram = { layers: stack('ground') }
    const next = stack('cellar', 'ground', 'first')
    layLayers(diagram, next)
    expect(diagram.layers).toBe(next)
  })
})

/** The layers as they are written for `layersNamed`: a "+" behind the name of one that stands beside the layer before it. */
const written = (layers: readonly Layer[]) => layers.map((layer) => (layer.beside ? `${layer.name}+` : layer.name))

describe('the one writer of a list of layers keeps the layers of one storey together', () => {
  it.each([
    ['above the first of a shared storey', 2],
    ['above the second', 3],
  ])('a layer added %s lands above the storey', (_where, at) => {
    const layers = layersNamed('low', 'west', 'east+', 'top')
    addLayerAt(layers, at, layersNamed('roof')[0])
    expect(written(layers)).toEqual(['low', 'west', 'east+', 'roof', 'top'])
  })

  it('a layer added under the first of a shared storey lands under the storey', () => {
    const layers = layersNamed('low', 'west', 'east+', 'top')
    addLayerAt(layers, 1, layersNamed('cellar')[0])
    expect(written(layers)).toEqual(['low', 'cellar', 'west', 'east+', 'top'])
  })

  it('a layer that is added keeps no mark, so a copy of a layer that stands beside another has a storey of its own', () => {
    const layers = layersNamed('low', 'west', 'east+', 'top')
    const copy = { ...layers[2], id: 'copy', name: 'copy' }
    addLayerAt(layers, 3, copy)
    expect(written(layers)).toEqual(['low', 'west', 'east+', 'copy', 'top'])
    expect('beside' in layers[3]).toBe(false)
    expect(copy.beside).toBe(true)
  })

  it('the first of a shared storey taken out: the next is first, and its mates keep their height', () => {
    const doc = stackOf(['low', 'west', 'mid+', 'east+', 'top'], [['west', 28]])
    const before = layerHeights(doc, 240)
    takeLayerAt(doc.layers, 1)
    expect(written(doc.layers)).toEqual(['low', 'mid', 'east+', 'top'])
    expect('beside' in doc.layers[1]).toBe(false)
    const after = layerHeights(doc, 240)
    for (const id of ['low', 'mid', 'east', 'top']) expect(after.get(id), id).toBe(before.get(id))
  })

  it('a layer that stands beside another taken out leaves the others as they are', () => {
    const layers = layersNamed('low', 'west', 'mid+', 'east+', 'top')
    const [low, west, , east, top] = layers
    takeLayerAt(layers, 2)
    expect(layers).toEqual([low, west, east, top])
    expect(layers[2]).toBe(east)
  })

  it('layers merged away: what stays of a storey whose first went is led by the next', () => {
    const doc = stackOf(['low', 'west', 'mid+', 'east+', 'top'], [['west', 28]])
    const before = layerHeights(doc, 240)
    applyLayerMerge(doc, planLayerMerge(doc.layers, ['low', 'west'], 'low')!)
    expect(written(doc.layers)).toEqual(['low', 'mid', 'east+', 'top'])
    expect(layerHeights(doc, 240).get('east')).toBe(before.get('east'))
    keepLayers(doc, (layer) => layer.id !== 'low' && layer.id !== 'mid')
    expect(written(doc.layers)).toEqual(['east', 'top'])
  })

  it.each([
    ['up: it lands above the storey over it', 0, 1, ['west', 'east+', 'low', 'top']],
    ['down: it lands under the storey', 3, 2, ['low', 'top', 'west', 'east+']],
    ['the first of a storey moved away: the next is first', 1, 3, ['low', 'east', 'top', 'west']],
    ['one that stands beside moved away: it has a storey of its own', 2, 0, ['east', 'low', 'west', 'top']],
    ['one that stands beside moved by one: it leaves its storey', 2, 3, ['low', 'west', 'top', 'east']],
  ])('a layer moved %s', (_what, from, to, after) => {
    const layers = layersNamed('low', 'west', 'east+', 'top')
    moveLayerAt(layers, from, to)
    expect(written(layers)).toEqual(after)
  })

  it('a layer moved to where it stands moves nothing', () => {
    const layers = layersNamed('low', 'west', 'east+', 'top')
    const before = [...layers]
    moveLayerAt(layers, 2, 2)
    expect(layers).toEqual(before)
    expect(layers[2]).toBe(before[2])
  })

  it('the lowest layer of a list that is laid keeps no mark', () => {
    const diagram = { layers: layersNamed('ground') }
    const next = layersNamed('west+', 'east+', 'top')
    layLayers(diagram, next)
    expect(diagram.layers).toBe(next)
    expect(written(next)).toEqual(['west', 'east+', 'top'])
  })
})

describe('a layer added beside another', () => {
  it('lands right after that layer, on its storey, and the layers above keep their storeys', () => {
    const layers = layersNamed('ground', 'first', 'second')
    const wing = createLayer('wing', 3, 'wing')
    addLayerBeside(layers, 1, wing)
    expect(storeys(layers)).toEqual([['ground'], ['first', 'wing'], ['second']])
    expect(layers[2]).toBe(wing)
  })

  it('follows a layer that itself stands beside another, in the same run, before the mates after it', () => {
    const layers = layersNamed('ground', 'first', 'east+', 'west+', 'second')
    addLayerBeside(layers, 2, createLayer('wing', 5, 'wing'))
    expect(storeys(layers)).toEqual([['ground'], ['first', 'east', 'wing', 'west'], ['second']])
  })

  it('beside the lowest layer leaves the lowest without a mark, and beside the top is the last of the list', () => {
    const layers = layersNamed('ground', 'first')
    addLayerBeside(layers, 0, createLayer('wing', 2, 'wing'))
    addLayerBeside(layers, 2, createLayer('roof', 3, 'roof'))
    expect(storeys(layers)).toEqual([['ground', 'wing'], ['first', 'roof']])
    expect('beside' in layers[0]).toBe(false)
  })

  it('adds nothing where the list has no such layer', () => {
    const layers = layersNamed('ground', 'first')
    addLayerBeside(layers, 2, createLayer('wing', 2, 'wing'))
    addLayerBeside(layers, -1, createLayer('wing', 2, 'wing'))
    expect(names(layers)).toEqual(['ground', 'first'])
  })
})
