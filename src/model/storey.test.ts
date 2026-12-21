import { describe, expect, it } from 'vitest'
import { keepBeside, leading, standsBeside, storeyPlaces, storeyRuns, storeySpan } from './storey'
import { layersNamed } from './testing/storeyStack'

const ids = (runs: ReadonlyArray<ReadonlyArray<{ id: string }>>) => runs.map((run) => run.map((layer) => layer.id))

describe('the storeys of a list of layers', () => {
  it('with no mark each layer is a storey of its own', () => {
    expect(ids(storeyRuns(layersNamed('low', 'mid', 'top')))).toEqual([['low'], ['mid'], ['top']])
    expect(storeyRuns([])).toEqual([])
  })

  it('a layer that says so stands on the storey of the layer before it, and so does the next that says so', () => {
    const layers = layersNamed('low', 'west', 'east+', 'far+', 'top')
    expect(ids(storeyRuns(layers))).toEqual([['low'], ['west', 'east', 'far'], ['top']])
    expect(layers.map((_, at) => standsBeside(layers, at))).toEqual([false, false, true, true, false])
  })

  it('a mark on the lowest layer counts for nothing: no layer is under it', () => {
    const layers = layersNamed('low+', 'mid+', 'top')
    expect(standsBeside(layers, 0)).toBe(false)
    expect(ids(storeyRuns(layers))).toEqual([['low', 'mid'], ['top']])
  })

  it('each layer knows the number of its storey, the layers of that storey and which of them it is', () => {
    const layers = layersNamed('low', 'west', 'east+', 'far+', 'top')
    const places = storeyPlaces(layers)
    expect(places.map((place) => [place.storey, place.at])).toEqual([[0, 0], [1, 0], [1, 1], [1, 2], [2, 0]])
    expect(places.map((place) => place.run.map((layer) => layer.id).join(' '))).toEqual(['low', 'west east far', 'west east far', 'west east far', 'top'])
    expect(storeyPlaces([])).toEqual([])
  })

  it('the mark is written as true alone, and a layer that does not stand beside keeps no key', () => {
    const [layer] = layersNamed('low')
    keepBeside(layer, true)
    expect(layer.beside).toBe(true)
    keepBeside(layer, false)
    expect('beside' in layer).toBe(false)
    keepBeside(layer, undefined)
    expect('beside' in layer).toBe(false)
  })

  it('a layer that leads a storey is the very layer where it bears no mark, else a copy without it', () => {
    const [low, east] = layersNamed('low', 'east+')
    expect(leading(low)).toBe(low)
    const led = leading(east)
    expect(led).toEqual({ ...east, beside: undefined })
    expect('beside' in led).toBe(false)
    expect(east.beside).toBe(true)
  })
})

describe('the run of the list that a storey is', () => {
  it('is said from any layer of the storey: the place of its first layer and the place after its last', () => {
    const layers = layersNamed('low', 'west', 'east+', 'far+', 'top')
    expect(storeySpan(layers, 0)).toEqual({ from: 0, to: 1 })
    for (const at of [1, 2, 3]) expect(storeySpan(layers, at)).toEqual({ from: 1, to: 4 })
    expect(storeySpan(layers, 4)).toEqual({ from: 4, to: 5 })
  })

  it('reads the mark of the layers of that storey and of the one after it, however long the list', () => {
    let reads = 0
    const counted = Array.from({ length: 200 }, (_, at) => ({
      get beside() {
        reads++
        return at === 101 ? true : undefined
      },
    }))
    expect(storeySpan(counted, 100)).toEqual({ from: 100, to: 102 })
    expect(reads).toBeLessThanOrEqual(4)
  })
})
