import { describe, expect, it, vi } from 'vitest'
import type { ArchDocument, NodeItem } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { roomFor } from '../testing/time'
import { ENTRY_AGAIN_WORK, LETTERS_A_UNIT, REMADE_SHAPE_WORK, RULE_THING_WORK, WRITTEN_SHAPE_WORK } from './batchKindsTell'
import { OpError } from './fields'
import { applyOps, BATCH_WORK_AT_MOST, TOO_MUCH_WORK } from './ops'
import { laidByHand } from './testing/drawingsLaidByHand'

/*
 * A batch is weighed by the shapes that its operations write: what an updateShape that names several shapes and
 * an updateWhere tell for them.
 */

type Op = Record<string, unknown>

/** What the operations told for the shapes that they wrote since it was last set to nought. */
const heard = vi.hoisted(() => ({ written: 0 }))

vi.mock('./batchKindsTell', async (importOriginal) => {
  const real = await importOriginal<typeof import('./batchKindsTell')>()
  const writtenWork: typeof real.writtenWork = (...asked) => {
    const told = real.writtenWork(...asked)
    heard.written += told
    return told
  }
  return { ...real, writtenWork }
})

const SHAPES = 10_000
/** An updateWhere may take the last thing off a layer: each shape is counted on its layer before it and after it. */
const LAYERS = 2
/** A drawing of so many boxes in two phases, each with a name of this many letters and so many entries of a later phase. */
function drawing({ letters = 10, entries = 0 }: { letters?: number; entries?: number } = {}, shapes = SHAPES): ArchDocument {
  const doc = laidByHand(shapes)
  doc.phases = Array.from({ length: entries + 2 }, (_, at) => ({ id: `p${at + 1}`, name: `Month ${at + 1}` }))
  for (const node of Object.values(doc.nodes) as NodeItem[]) {
    node.label = 'x'.repeat(letters)
    if (entries > 0) node.later = Array.from({ length: entries }, (_, at) => ({ from: `p${at + 3}`, size: { height: 50 + at } }))
  }
  return doc
}

const many = (count: number, make: (nth: number) => Op): Op[] => Array.from({ length: count }, (_, nth) => make(nth))
const every = (sent: Op): Op => ({ op: 'updateShape', shapes: 'all', ...sent })
const ruled = (set: Op): Op => ({ op: 'updateWhere', shapes: {}, set })

function refusal(doc: ArchDocument, ops: Op[]): string {
  try {
    applyOps(doc, ops)
  } catch (error) {
    if (error instanceof OpError) return error.message
    throw error
  }
  return 'carried out'
}

describe('an operation that writes many shapes tells each of them', () => {
  const letters = Math.floor((SHAPES * 10) / LETTERS_A_UNIT)
  it.each<[string, Parameters<typeof drawing>[0], (nth: number) => Op, number]>([
    ['a size of all', {}, (nth) => every({ size: { width: 80 + nth } }), WRITTEN_SHAPE_WORK * SHAPES + letters],
    ['a concept of all', {}, (nth) => every({ concept: nth % 2 ? 'queue' : 'database' }), REMADE_SHAPE_WORK * SHAPES + letters],
    ['a kind by a rule', {}, (nth) => ruled({ kind: nth % 2 ? 'box' : 'ellipse' }), (REMADE_SHAPE_WORK + RULE_THING_WORK + LAYERS) * SHAPES + letters],
    ['a phase of all, with what each says of later phases', { entries: 5 }, (nth) => every({ phase: nth % 2 ? 'p2' : 'p1' }), (WRITTEN_SHAPE_WORK + 5 * ENTRY_AGAIN_WORK) * SHAPES + letters],
    ['long names', { letters: 2_000 }, () => every({ locked: true }), WRITTEN_SHAPE_WORK * SHAPES + (SHAPES * 2_000) / LETTERS_A_UNIT],
  ])('%s: the batch is refused at the operation that the shapes written say', (_, make, op, each) => {
    const doc = drawing(make)
    const { index, kind } = { index: Math.floor(BATCH_WORK_AT_MOST / each), kind: op(0).op as string }
    expect(index).toBeGreaterThan(20)
    expect(refusal(doc, many(index + 1, op))).toBe(`ops[${index}] (${kind}): ${TOO_MUCH_WORK}`)
  }, roomFor(120))

  it('one shape alone tells nothing, and shapes that a rule passes over tell nothing', () => {
    heard.written = 0
    applyOps(drawing({}, 40), [{ op: 'updateShape', shape: 'bay1', concept: 'queue' }, { op: 'updateWhere', shapes: { kind: 'cylinder' }, set: { rotation: 4 } }])
    expect(heard.written).toBe(0)
    applyOps(drawing({}, 40), [{ op: 'updateShape', shapes: ['bay1', 'bay2'], lift: 4 }])
    expect(heard.written).toBe(2 * WRITTEN_SHAPE_WORK)
  })
})

describe('the batches that somebody sends are carried out', () => {
  it.each<[string, number, number, (nth: number) => Op]>([
    ['200 operations that each size and colour 2,000 shapes', 2_000, 200, (nth) => every({ size: { width: 80 + nth }, style: { fill: nth % 2 ? 'teal' : 'orange' } })],
    ['200 rules that each make 2,000 shapes another concept', 2_000, 200, (nth) => ruled({ concept: nth % 2 ? 'queue' : 'database' })],
    ['one operation on all of 5,000 shapes', 5_000, 1, () => every({ concept: 'database', size: { width: 90 } })],
  ])('%s', (_, shapes, count, op) => {
    expect(refusal(drawing({}, shapes), many(count, op))).toBe('carried out')
  }, roomFor(120))

  it('every example, each shape of its main diagram changed ten times and by ten rules: a quarter of the number at the most', () => {
    for (const { id } of SAMPLES) {
      heard.written = 0
      // A bar of a Sankey has the outline of one: what every shape of an example takes is a word of its own.
      expect(refusal(loadSample(id)!, many(20, (nth) => (nth % 2 ? every({ locked: nth % 4 === 1 }) : ruled({ locked: nth % 4 === 0 })))), id).toBe('carried out')
      expect(heard.written, id).toBeLessThanOrEqual(BATCH_WORK_AT_MOST / 4)
    }
  }, roomFor(120))
})
