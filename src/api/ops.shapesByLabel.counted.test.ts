import { describe, expect, it, vi } from 'vitest'
import { matchShapes, shapesByName } from '../model/shapeFilter'
import type { ArchDocument } from '../model/types'
import { roomFor } from '../testing/time'
import { listedWork } from './batchKindsTell'
import { OpError } from './fields'
import { applyOps, BATCH_WORK_AT_MOST, TOO_MUCH_WORK } from './ops'
import { laidByHand } from './testing/drawingsLaidByHand'

/* An operation may name a shape by its label: the shape that is called so when the operation comes. */

vi.mock('../model/shapeFilter', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/shapeFilter')>()
  return { ...real, matchShapes: vi.fn(real.matchShapes), shapesByName: vi.fn(real.shapesByName) }
})

type Op = Record<string, unknown>

const many = (count: number, make: (nth: number) => Op): Op[] => Array.from({ length: count }, (_, nth) => make(nth))

/** What the batch leaves and answers, and `walks` of the shapes of a diagram. */
function walked(doc: ArchDocument, ops: Op[]) {
  const [listing, asking] = [vi.mocked(shapesByName), vi.mocked(matchShapes)]
  listing.mockClear()
  asking.mockClear()
  const answer = applyOps(doc, ops)
  return { ...answer, walks: listing.mock.calls.length + asking.mock.calls.length }
}

describe('shapes that an operation names by their labels', () => {
  it('are the shapes that their ids name', () => {
    const doc = laidByHand(2_000)
    const labels = Object.values(doc.nodes).map((node) => node.label)
    for (const [shapes, ids] of [[Array.from({ length: 20_000 }, () => 'bay  7'), ['bay7']], [labels, Object.keys(doc.nodes)]]) {
      const byLabel = walked(doc, [{ op: 'updateShape', shapes, size: { width: 90 } }])
      const byId = walked(doc, [{ op: 'updateShape', shapes: ids, size: { width: 90 } }])
      expect([byLabel.walks, byId.walks]).toEqual([1, 0])
      expect(byLabel.doc).toEqual(byId.doc)
      expect(byLabel.results).toEqual(byId.results)
    }
  })

  it('are found among the shapes of the drawing and the ones that the batch brings', () => {
    const batch = [
      ...many(20, (nth) => ({ op: 'updateShape', shape: `Bay ${nth}`, size: { width: 90 + nth } })),
      ...many(20, (nth) => ({ op: 'connect', from: `Bay ${nth}`, to: `bay ${nth + 1}` })),
      { op: 'addShape', id: 'crane', label: 'Crane', kind: 'box', position: { x: 0, z: 9000 } },
      { op: 'connect', from: 'Crane', to: 'Bay 3' },
      { op: 'moveToLayer', shapes: ['crane', 'Bay 4'], layer: 'Layer 1' },
      { op: 'alignShapes', shapes: ['CRANE', 'Bay 5'], how: 'left' },
    ]
    const doc = laidByHand(50)
    doc.layers[0].name = 'Layer 1'
    expect(walked(doc, batch).walks).toBe(1)
  })

  it('are the ones that are called so after the operations before', () => {
    const doc = laidByHand(6)
    const renamed = applyOps(doc, [
      { op: 'updateShape', shape: 'Bay 1', label: 'Dock' },
      { op: 'updateShape', shape: 'Bay 2', label: 'Bay 1' },
      { op: 'updateShape', shape: 'Bay 1', size: { width: 333 } },
      { op: 'updateShape', shape: 'Dock', size: { width: 222 } },
    ]).doc
    expect([renamed.nodes.bay1.size.width, renamed.nodes.bay2.size.width]).toEqual([222, 333])
    const refused = (ops: Op[]): (() => unknown) => () => applyOps(doc, ops)
    expect(refused([{ op: 'updateShape', shape: 'Bay 1', label: 'Dock' }, { op: 'updateShape', shape: 'Bay 1', lift: 4 }])).toThrow('is not the id or the label of a shape')
    expect(refused([{ op: 'removeShape', shape: 'Bay 1' }, { op: 'updateShape', shape: 'Bay 1', lift: 4 }])).toThrow('is not the id or the label of a shape')
    expect(refused([{ op: 'connect', from: 'Bay 1', to: 'Bay 2' }, { op: 'addShape', label: 'Bay 1', kind: 'box' }, { op: 'updateShape', shape: 'Bay 1', lift: 4 }])).toThrow('is ambiguous')
    expect(refused([{ op: 'copyShapes', shapes: ['Bay 1'] }, { op: 'updateShape', shape: 'Bay 1', lift: 4 }])).toThrow('is ambiguous')
  })

  it('are refused where the batch asks for more than one batch may', () => {
    const doc = laidByHand(10_000)
    const each = listedWork(Object.values(doc.nodes))
    const fits = Math.floor(BATCH_WORK_AT_MOST / each)
    let refusal = ''
    try {
      // A new name as long as the old one, so that each listing weighs the same.
      applyOps(doc, many(fits + 1, (nth) => ({ op: 'updateShape', shape: `Bay ${nth}`, label: `Pen ${nth}` })))
    } catch (error) {
      if (error instanceof OpError) refusal = error.message
      else throw error
    }
    expect(refusal).toBe(`ops[${fits}] (updateShape): ${TOO_MUCH_WORK}`)
  }, roomFor(120))

  it('200 operations that each rename one of 2,000 shapes by its label are carried out', () => {
    expect(applyOps(laidByHand(2_000), many(200, (nth) => ({ op: 'updateShape', shape: `Bay ${nth}`, label: `Pen ${nth}` }))).results).toHaveLength(200)
  })
})
