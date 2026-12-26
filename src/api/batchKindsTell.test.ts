import { describe, expect, it, vi } from 'vitest'
import { LIMITS } from '../model/validate'
import { BATCH_KINDS_TELL, LEGEND_THING_WORK, MARKING_THING_WORK, toldBeforehand, toldOfDocument } from './batchKindsTell'
import { BATCH_WORK_AT_MOST, INTENDED_WORK_AT_MOST, OP_NAMES } from './ops'

describe('what each kind of operation tells the count of the work of its batch', () => {
  it('every operation has its line, and the table holds no other name', () => {
    expect(Object.keys(BATCH_KINDS_TELL).sort()).toEqual([...OP_NAMES].sort())
  })

  it('a weight is a whole number that is not under nought', () => {
    const whole = (weight: number): boolean => Number.isInteger(weight) && weight >= 0
    for (const [name, { shapes, connectors, document }] of Object.entries(BATCH_KINDS_TELL)) {
      expect([name, whole(shapes), whole(connectors), whole(document)]).toEqual([name, true, true, true])
    }
  })

  it('the weight of a marking is a whole number over nought; one marking of a file full of shapes and connectors, and the most that the markings of one batch read, stay under the number', () => {
    expect([Number.isInteger(MARKING_THING_WORK), MARKING_THING_WORK > 0]).toEqual([true, true])
    expect(MARKING_THING_WORK * (LIMITS.nodes + LIMITS.edges)).toBeLessThanOrEqual(BATCH_WORK_AT_MOST)
    expect(MARKING_THING_WORK * INTENDED_WORK_AT_MOST).toBeLessThanOrEqual(BATCH_WORK_AT_MOST)
    expect(BATCH_KINDS_TELL.markIntended).toEqual({ shapes: 0, connectors: 0, document: 0, inside: true })
  })

  it('a kind that tells nothing reads no size of its diagram', () => {
    const size = vi.fn(() => 7)
    expect(toldBeforehand(BATCH_KINDS_TELL.updateShape, { nodes: {}, edges: {} }, size)).toBe(0)
    expect(size).not.toHaveBeenCalled()
  })

  it('a kind that tells reads each size that it has a weight for once', () => {
    const diagram = { nodes: { a: 1, b: 1, c: 1 }, edges: { ab: 1, bc: 1 } }
    const size = vi.fn((things: object) => Object.keys(things).length)
    expect(toldBeforehand(BATCH_KINDS_TELL.updateConnector, diagram, size)).toBe(2 * BATCH_KINDS_TELL.updateConnector.connectors)
    expect(size.mock.calls).toEqual([[diagram.edges]])
    expect(toldBeforehand(BATCH_KINDS_TELL.addLegend, diagram)).toBe(5 * LEGEND_THING_WORK)
    expect(toldBeforehand(BATCH_KINDS_TELL.alignShapes, diagram)).toBe(3 * BATCH_KINDS_TELL.alignShapes.shapes)
  })

  it('a kind with no weight for the document asks for no diagram of it', () => {
    const diagrams = vi.fn(() => [{ nodes: { a: 1 }, edges: {} }])
    expect(toldOfDocument(BATCH_KINDS_TELL.wrapShapes, diagrams)).toBe(0)
    expect(diagrams).not.toHaveBeenCalled()
  })

  it('an unwrap tells each shape and each connector of every diagram of the document, and nothing of its own diagram beside', () => {
    const page = { nodes: { a: 1, b: 1, c: 1 }, edges: { ab: 1, bc: 1 } }
    const inside = { nodes: { d: 1, e: 1 }, edges: { de: 1 } }
    expect(toldOfDocument(BATCH_KINDS_TELL.unwrapShape, () => [page, inside])).toBe(8 * BATCH_KINDS_TELL.unwrapShape.document)
    expect(toldBeforehand(BATCH_KINDS_TELL.unwrapShape, inside)).toBe(0)
  })
})
