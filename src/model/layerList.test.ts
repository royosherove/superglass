import { describe, expect, it } from 'vitest'
import { createLayer } from './defaults'
import { addLayerAt, keepLayers, layLayers, moveLayerAt, takeLayerAt } from './layerList'
import type { Layer } from './types'

const stack = (...names: string[]): Layer[] => names.map((name, at) => createLayer(name, at, name))
const names = (layers: readonly Layer[]) => layers.map((layer) => layer.name)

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
