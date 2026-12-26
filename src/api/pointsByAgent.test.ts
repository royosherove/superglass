import { describe, expect, it } from 'vitest'
import { parseDocument, serializeDocument } from '../model/validate'
import type { ArchDocument, NodeItem } from '../model/types'
import { applyOps } from './ops'
import { harbour, INSIDE, OTHER, POINTS, shapeOf, type Point } from './testing/harbourPoints'
import { refusal } from './testing/refusal'

/**
 * The start point and the end point of a shape, written by an operation: `startPoint` and `endPoint` of
 * addShape, of updateShape and of the set of updateWhere. true and false are written as they are sent, null takes
 * the word off in an update, and a text or a note takes neither.
 */

type Sent = Partial<Record<Point, unknown>>

/** The ways an update names its shapes, each with the shapes of the harbour that take the word through it. */
const UPDATES: readonly (readonly [string, (sent: Sent) => Record<string, unknown>, readonly string[]])[] = [
  ['updateShape with one shape', (sent) => ({ op: 'updateShape', shape: 'pier', ...sent }), ['pier']],
  ['updateShape with a list', (sent) => ({ op: 'updateShape', shapes: ['pier', 'deck'], ...sent }), ['pier', 'deck']],
  ['updateShape with all', (sent) => ({ op: 'updateShape', shapes: 'all', ...sent }), ['pier', 'deck']],
  ['updateWhere in one diagram', (sent) => ({ op: 'updateWhere', shapes: {}, set: sent }), ['pier', 'deck']],
  ['updateWhere everywhere', (sent) => ({ op: 'updateWhere', shapes: {}, everywhere: true, set: sent }), ['pier', 'deck', INSIDE]],
]

const CASES = UPDATES.flatMap(([door, op, shapes]) => POINTS.map((point) => [door, point, op, shapes] as const))

const wordsOf = (doc: ArchDocument, shapes: readonly string[], point: Point): unknown[] => shapes.map((id) => shapeOf(doc, id)[point])
const has = (doc: ArchDocument, shapes: readonly string[], point: Point): boolean[] => shapes.map((id) => point in shapeOf(doc, id))
const each = <T>(shapes: readonly string[], value: T): T[] => shapes.map(() => value)

/** The harbour with a word laid on every shape as a file may hold it. */
function wearing(point: Point, value: boolean): ArchDocument {
  const doc = harbour()
  for (const node of [...Object.values(doc.nodes), ...Object.values(doc.diagrams ?? {}).flatMap((inside) => Object.values(inside.nodes))]) node[point] = value
  return doc
}

describe('a new shape', () => {
  it.each(POINTS.flatMap((point) => [true, false].map((value) => [point, value] as const)))('wears %s %s as it is sent, and the other word is not written', (point, value) => {
    const { doc, warnings } = applyOps(harbour(), [{ op: 'addShape', id: 'crane', label: 'Crane', [point]: value }])
    expect(shapeOf(doc, 'crane')[point]).toBe(value)
    expect(OTHER[point] in shapeOf(doc, 'crane')).toBe(false)
    expect(warnings).toEqual([])
  })

  it.each(POINTS)('says nothing of %s where null is sent, as its state does', (point) => {
    const { doc, warnings } = applyOps(harbour(), [{ op: 'addShape', id: 'crane', label: 'Crane', [point]: null, state: null }])
    expect(point in shapeOf(doc, 'crane')).toBe(false)
    expect(warnings).toEqual([])
  })
})

describe.each(CASES)('%s, %s', (_door, point, op, shapes) => {
  const other = OTHER[point]

  it.each([true, false])('writes %s as it is sent and leaves the other word', (value) => {
    const { doc } = applyOps(wearing(other, true), [op({ [point]: value })])
    expect(wordsOf(doc, shapes, point)).toEqual(each(shapes, value))
    expect(wordsOf(doc, shapes, other)).toEqual(each(shapes, true))
  })

  it('takes the word off by null and leaves the other word', () => {
    const { doc } = applyOps(wearing(point, false), [op({ [other]: true }), op({ [point]: null })])
    expect(has(doc, shapes, point)).toEqual(each(shapes, false))
    expect(wordsOf(doc, shapes, other)).toEqual(each(shapes, true))
  })

  it.each([true, false, null])('changes nothing where %s is sent a second time', (value) => {
    const once = applyOps(harbour(), [op({ [point]: value })]).doc
    expect(serializeDocument(applyOps(once, [op({ [point]: value })]).doc)).toBe(serializeDocument(once))
  })

  it('leaves the words of a shape that the operation does not name', () => {
    const { doc } = applyOps(wearing(point, true), [{ op: 'updateShape', shape: 'pier', state: 'moored' }])
    expect(shapeOf(doc, 'pier')[point]).toBe(true)
  })
})

describe('the file after a batch', () => {
  it('keeps both words through the reader of a file, byte for byte', () => {
    const { doc } = applyOps(harbour(), [
      { op: 'updateShape', shape: 'pier', startPoint: true, endPoint: false },
      { op: 'updateShape', shape: 'deck', startPoint: false },
      { op: 'addShape', id: 'crane', label: 'Crane', endPoint: true },
    ])
    const file = serializeDocument(doc)
    const read = parseDocument(JSON.parse(file))
    expect(read.repairs).toBe(0)
    expect(serializeDocument(read.doc)).toBe(file)
    expect(JSON.parse(file).nodes.pier).toMatchObject({ startPoint: true, endPoint: false })
    expect(JSON.parse(file).nodes.crane).toMatchObject({ endPoint: true })
    expect('endPoint' in JSON.parse(file).nodes.deck).toBe(false)
  })
})

describe('a text and a note', () => {
  it.each([
    ['a new text', { op: 'addShape', kind: 'text', label: 'Tide table', id: 'tide', startPoint: true }, 'ops[0] (addShape): "startPoint" is not for a text or a note, and "Tide table" (tide) is a text: leave "startPoint" out, or give another "kind".'],
    ['a new note', { op: 'addShape', kind: 'note', label: 'Tide table', id: 'tide', endPoint: false }, 'ops[0] (addShape): "endPoint" is not for a text or a note, and "Tide table" (tide) is a note: leave "endPoint" out, or give another "kind".'],
    ['a text named by "shape"', { op: 'updateShape', shape: 'bell', startPoint: false }, 'ops[0] (updateShape): "startPoint" is not for a text or a note, and "Bell" (bell) is a text: leave "startPoint" out, or name a shape that is neither.'],
    ['a note in a list of one', { op: 'updateShape', shapes: ['log'], startPoint: true, endPoint: true }, 'ops[0] (updateShape): "startPoint" and "endPoint" are not for a text or a note, and "Log" (log) is a note: leave "startPoint" and "endPoint" out, or name a shape that is neither.'],
    ['a shape that becomes a text in the same operation', { op: 'updateShape', shape: 'pier', kind: 'text', endPoint: true }, 'ops[0] (updateShape): "endPoint" is not for a text or a note, and "Pier" (pier) is a text: leave "endPoint" out, or name a shape that is neither.'],
  ])('%s is refused alone, in one sentence with the field and the cure', (_what, op, sentence) => {
    expect(refusal(harbour(), op)).toBe(sentence)
  })

  it('a text that stops being a text in the same operation takes the word', () => {
    const { doc, warnings } = applyOps(harbour(), [{ op: 'updateShape', shape: 'bell', kind: 'box', startPoint: true }])
    expect(shapeOf(doc, 'bell')).toMatchObject({ kind: 'box', startPoint: true })
    expect(warnings).toEqual([])
  })

  const SEVERAL: readonly (readonly [string, Record<string, unknown>, readonly string[], readonly string[]])[] = [
    ['a list of two', { op: 'updateShape', shapes: ['pier', 'bell'], startPoint: true }, ['pier'], ['ops[0] (updateShape): "startPoint" is not for a text or a note: "Bell" (bell) is left without it.']],
    ['shapes all', { op: 'updateShape', shapes: 'all', startPoint: true }, ['pier', 'deck'], ['ops[0] (updateShape): "startPoint" is not for a text or a note: 2 of these shapes are left without it, "Bell" (bell) first.']],
    ['updateWhere that matches one text', { op: 'updateWhere', shapes: { kind: 'text' }, set: { endPoint: false } }, [], ['ops[0] (updateWhere): "set.endPoint" is not for a text or a note: "Bell" (bell) is left without it.']],
    [
      'updateWhere everywhere with both words',
      { op: 'updateWhere', shapes: {}, everywhere: true, set: { startPoint: true, endPoint: true } },
      ['pier', 'deck', INSIDE],
      ['ops[0] (updateWhere): "set.startPoint" and "set.endPoint" are not for a text or a note: 3 of these shapes are left without them, "Bell" (bell) first.'],
    ],
  ]

  it.each(SEVERAL)('among several (%s) are left and counted once, while the others take the word', (_what, op, taking, warnings) => {
    const applied = applyOps(harbour(), [op])
    const point: Point = 'startPoint' in ((op.set as Sent | undefined) ?? op) ? 'startPoint' : 'endPoint'
    expect(has(applied.doc, taking, point)).toEqual(each(taking, true))
    expect(has(applied.doc, ['bell', 'log', 'tag'], point)).toEqual([false, false, false])
    expect(applied.warnings).toEqual(warnings)
  })

  it('a shape that becomes a text among several is left and counted', () => {
    const applied = applyOps(harbour(), [{ op: 'updateShape', shapes: ['pier', 'deck'], kind: 'text', startPoint: true }])
    expect(has(applied.doc, ['pier', 'deck'], 'startPoint')).toEqual([false, false])
    expect(applied.warnings.filter((line) => line.includes('startPoint'))).toEqual(['ops[0] (updateShape): "startPoint" is not for a text or a note: 2 of these shapes are left without it, "Pier" (pier) first.'])
  })

  it('two operations of one batch count their shapes in one line', () => {
    const applied = applyOps(harbour(), [
      { op: 'updateShape', shapes: ['pier', 'bell'], startPoint: true },
      { op: 'updateShape', shapes: ['deck', 'log'], startPoint: true },
    ])
    expect(applied.warnings).toEqual(['ops[0] (updateShape): "startPoint" is not for a text or a note: 2 of these shapes are left without it, "Bell" (bell) first.'])
  })

  it('null takes a word that a file left on a text off, alone and among several, and says nothing', () => {
    const alone = applyOps(wearing('startPoint', true), [{ op: 'updateShape', shape: 'bell', startPoint: null }])
    const several = applyOps(wearing('endPoint', false), [{ op: 'updateShape', shapes: 'all', endPoint: null }])
    expect('startPoint' in shapeOf(alone.doc, 'bell')).toBe(false)
    expect(has(several.doc, ['pier', 'bell', 'log'], 'endPoint')).toEqual([false, false, false])
    expect([...alone.warnings, ...several.warnings]).toEqual([])
  })
})

describe('what this change must not refuse', () => {
  it('a file that keeps a word on a text and a note opens as it was, and an operation that says nothing of the points leaves the word', () => {
    const file = serializeDocument(wearing('startPoint', true))
    const read = parseDocument(JSON.parse(file))
    expect(read.repairs).toBe(0)
    const { doc, warnings } = applyOps(read.doc, [
      { op: 'updateShape', shape: 'bell', state: 'rung' },
      { op: 'updateShape', shape: 'log', lift: 4 },
    ])
    expect(wordsOf(doc, ['bell', 'log'], 'startPoint')).toEqual([true, true])
    expect(warnings).toEqual([])
  })

  it('updateShape with all and another field is taken in a drawing with notes', () => {
    const { doc, warnings } = applyOps(harbour(), [{ op: 'updateShape', shapes: 'all', state: 'checked' }])
    expect(Object.values(doc.nodes).map((node: NodeItem) => node.state)).toEqual(each(Object.keys(doc.nodes), 'checked'))
    expect(warnings).toEqual([])
  })

  it('a shape that wears a word and becomes a text keeps the word, as before', () => {
    const { doc, warnings } = applyOps(wearing('endPoint', true), [{ op: 'updateShape', shape: 'pier', kind: 'text' }])
    expect(shapeOf(doc, 'pier')).toMatchObject({ kind: 'text', endPoint: true })
    expect(warnings.filter((line) => line.includes('endPoint'))).toEqual([])
  })
})
