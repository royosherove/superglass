import { describe, expect, it, vi } from 'vitest'
import { matchShapes, shapesByName } from '../model/shapeFilter'
import type { ArchDocument } from '../model/types'
import { roomFor } from '../testing/time'
import { listedWork, RULE_THING_WORK, ruleLettersWork } from './batchKindsTell'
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
    // The shapes are listed anew behind an operation that may bring one or take one, and are counted on their layers before and after it.
    const each = listedWork(Object.values(doc.nodes)) + 2 * Object.keys(doc.nodes).length
    const fits = Math.floor(BATCH_WORK_AT_MOST / each)
    let refusal = ''
    try {
      applyOps(doc, many(fits + 1, (nth) => ({ op: 'groupShapes', shapes: [`Bay ${2 * nth}`, `Bay ${2 * nth + 1}`] })))
    } catch (error) {
      if (error instanceof OpError) refusal = error.message
      else throw error
    }
    expect(refusal).toBe(`ops[${fits}] (groupShapes): ${TOO_MUCH_WORK}`)
  }, roomFor(120))

  it('are named by a rule: it tells the letters of the labels that it reads, and none where it names them by ids', () => {
    const [shapes, letters] = [2_000, 1_000]
    const doc = laidByHand(shapes)
    for (const node of Object.values(doc.nodes)) node.label = node.label.padEnd(letters, ' o')
    // Each shape is counted on its layer before a rule and after it, and is held against it.
    const each = (2 + RULE_THING_WORK) * shapes + ruleLettersWork(letters * shapes)
    const fits = Math.floor(BATCH_WORK_AT_MOST / each)
    const sent = (rule: Op): Op[] => many(fits + 1, () => ({ op: 'updateWhere', shapes: rule, set: { locked: true } }))
    expect(() => applyOps(doc, sent({ label: 'Nobody*' }))).toThrow(`ops[${fits}] (updateWhere): ${TOO_MUCH_WORK}`)
    expect(applyOps(doc, sent({ among: ['bay1'] })).results).toHaveLength(fits + 1)
  }, roomFor(120))

  it('2,000 shapes with long names, each renamed by its label in one batch, are listed once and named by their new labels after', () => {
    const [shapes, long] = [2_000, ' and what stands behind it on the quay'.repeat(3)]
    const doc = laidByHand(shapes)
    for (const node of Object.values(doc.nodes)) node.label += long
    const renamed = walked(doc, [
      ...many(shapes, (nth) => ({ op: 'updateShape', shape: `Bay ${nth}${long}`, label: `Pen ${nth}${long}` })),
      ...many(shapes, (nth) => ({ op: 'updateShape', shape: `PEN ${nth}${long}`, lift: 4 })),
    ])
    expect(renamed.walks).toBe(1)
    expect(Object.values(renamed.doc.nodes).map(({ label, lift }) => [label, lift])).toEqual(Array.from({ length: shapes }, (_, nth) => [`Pen ${nth}${long}`, 4]))
  }, roomFor(120))
})
