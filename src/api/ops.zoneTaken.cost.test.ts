import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { OpError } from './fields'
import { applyOps, BATCH_LAYOUT_WORK_AT_MOST, TOO_MANY_ZONES_TAKEN, TOO_MUCH_ARRANGING } from './ops'

/**
 * What a zone that is asked for the shapes in it costs a batch: under "contents" it tells the budget of arranging
 * the shapes of its diagram, and the count that an answer says without the word has a bound that refuses nothing.
 */

/** Layers l1 and l2, and so many boxes on a third layer, far from everything. */
function withFiller(boxes: number): ArchDocument {
  const doc = createDocument('Filler')
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  doc.layers = applyOps(doc, [{ op: 'addLayer', id: 'l2', name: 'Loft' }, { op: 'addLayer', id: 'l3', name: 'Store' }]).doc.layers
  for (let at = 0; at < boxes; at++) doc.nodes[`f${at}`] = createNode({ id: `f${at}`, layerId: 'l3', kind: 'box', x: 90_000, z: at * 10, label: '' })
  return doc
}

const zoneAt = (doc: ArchDocument, id: string, side: number): void => {
  doc.nodes[id] = createNode({ id, layerId: 'l1', kind: 'zone', x: 0, z: 0, label: id, size: { width: side, depth: side } })
}

const refusal = (doc: ArchDocument, ops: unknown[]): string => {
  try {
    applyOps(doc, ops)
  } catch (error) {
    if (error instanceof OpError) return error.message
    throw error
  }
  return 'applied'
}

describe('the count of what stands in a named zone and is not taken', () => {
  it('is said while a batch has spent two million shapes asked on it, and after that the answer says no count and nothing is refused', () => {
    const doc = withFiller(1_997)
    zoneAt(doc, 'dock', 400)
    doc.nodes.crate = createNode({ id: 'crate', layerId: 'l1', kind: 'box', x: 0, z: 0, label: 'Crate' })
    // A layer that is left with nothing is removed: the loft keeps a shape of its own.
    doc.nodes.beam = createNode({ id: 'beam', layerId: 'l2', kind: 'box', x: 50_000, z: 0, label: 'Beam' })
    const shapes = Object.keys(doc.nodes).length
    // The zone leaves the crate behind and comes back to it, over and over: every other operation has a count to say.
    const there = { op: 'moveToLayer', shape: 'dock', layer: 'l2' }
    const back = { op: 'moveToLayer', shape: 'dock', layer: 'l1' }
    const { results } = applyOps(doc, Array.from({ length: 1_200 }, (_, at) => (at % 2 === 0 ? there : back)))
    const lastCounted = Math.floor(2_000_000 / shapes) - 1
    const even = (at: number): number => at - (at % 2)
    expect(shapes).toBe(2_000)
    expect(results[0].say).toContain('1 shape stands in zone "dock" (dock)')
    expect(results[even(lastCounted)].say).toBe(results[0].say)
    expect(results[even(lastCounted) + 2]).not.toHaveProperty('say')
    expect(results).toHaveLength(1_200)
  })
})

describe('zones taken with what stands in them', () => {
  /** So many zones about one middle, each in the one before, among enough shapes that asking them all passes the budget of a batch. */
  function nest(): ArchDocument {
    const zones = 5_200
    const doc = withFiller(14_700)
    for (let at = 0; at < zones; at++) zoneAt(doc, `z${at}`, 400 + (zones - at) * 10)
    expect(zones * Object.keys(doc.nodes).length).toBeGreaterThan(BATCH_LAYOUT_WORK_AT_MOST)
    return doc
  }

  it('refuses one operation that would ask more zones than the budget of arranging of a batch allows, in a sentence of its own', () => {
    expect(refusal(nest(), [{ op: 'moveToLayer', shape: 'z0', layer: 'l2', contents: true }])).toBe(`ops[0] (moveToLayer): ${TOO_MANY_ZONES_TAKEN}`)
  })

  it('tells that budget for a copy too, and says the sentence of a batch where an operation before told it something', () => {
    const batch = [{ op: 'moveToLayer', shape: 'z5199', layer: 'l2', contents: true }, { op: 'copyShapes', shapes: ['z0'], contents: true }]
    expect(refusal(nest(), batch)).toBe(`ops[1] (copyShapes): ${TOO_MUCH_ARRANGING}`)
  })

  it('refuses nothing without the word: the named zone alone goes, and the answer says no count', () => {
    const { results } = applyOps(nest(), [{ op: 'moveToLayer', shape: 'z0', layer: 'l2' }])
    expect(results[0]).toEqual({ op: 'moveToLayer', ids: ['z0'], id: 'l2' })
  })
})
