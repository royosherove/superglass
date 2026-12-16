import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { getRoutes } from './routing'

/** Boxes in rows of twelve on one layer, each joined to a box far from it: every connector has shapes to go round. */
function farJoined(count: number): ArchDocument {
  const doc = createDocument('Far joined')
  const layerId = doc.layers[0].id
  for (let i = 0; i < count; i++) {
    doc.nodes[`n${i}`] = createNode({ id: `n${i}`, layerId, label: `Box ${i}`, x: (i % 12) * 260, z: Math.floor(i / 12) * 300 })
  }
  for (let i = 0; i < count; i++) {
    doc.edges[`e${i}`] = createEdge({ id: `e${i}`, source: `n${i}`, target: `n${(i * 37 + 11) % count}` })
  }
  return doc
}

type Lists = Record<'sort' | 'fill', (this: ArrayLike<unknown>, ...given: never[]) => unknown>

/** How many items the lists hold that are handed to a sort or to a fill while `work` runs. */
function itemsHandedTo(lists: Lists, method: keyof Lists, work: () => void): number {
  const real = lists[method]
  let items = 0
  vi.spyOn(lists, method).mockImplementation(function (this: ArrayLike<unknown>, ...given: never[]) {
    items += this.length
    return real.apply(this, given)
  })
  work()
  return items
}

/** What every kind of array of numbers takes its methods from. */
const NUMBER_ARRAYS: Lists = Object.getPrototypeOf(Float64Array.prototype)

describe('the shapes near a path, asked by the routes of a large drawing', () => {
  afterEach(() => vi.restoreAllMocks())

  it('are answered without sorting the layer again for each question', () => {
    const doc = farJoined(600)
    let routed = 0
    const items = itemsHandedTo(Array.prototype, 'sort', () => {
      routed = getRoutes(doc).size
    })
    expect(routed).toBe(600)
    // A sort of the shapes of every square that a path's box reaches, for each question, hands over twice as many as the layer has.
    expect(items / routed).toBeLessThan(600)
  })
})

describe('the search for a way round shapes, asked by the routes of a large drawing', () => {
  afterEach(() => vi.restoreAllMocks())

  it('writes at each pass only the states it comes to: no array as long as its grid is filled first', () => {
    const doc = farJoined(600)
    let routed = 0
    const items = itemsHandedTo(NUMBER_ARRAYS, 'fill', () => {
      routed = getRoutes(doc).size
    })
    expect(routed).toBe(600)
    expect(items).toBe(0)
  })
})
