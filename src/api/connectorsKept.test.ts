import { beforeEach, describe, expect, it, vi } from 'vitest'
import { oneOf, seeded } from '../definition/testing'
import type { ArchDocument } from '../model/types'
import { applyOps, createFromOps, OP_NAMES } from './ops'
import { DEALT_FROM, dealtBy } from './testing/dealtOperations'
import { FIELD_EXAMPLES } from './testing/opExamples'

/**
 * A batch keeps what `connect` has read of a diagram for the next `connect` (./connectorsKept.ts). Whatever stands
 * between two of them, the document and the answers are those of a batch in which each `connect` reads anew.
 */

/** Where `anew` is on nothing is kept: every `connect` reads its diagram. */
const reading = vi.hoisted(() => ({ anew: false, times: 0 }))
vi.mock('./connectorsKept', async (original) => {
  const real = await original<typeof import('./connectorsKept')>()
  const connectorsRead: typeof real.connectorsRead = (kept, content) => {
    if (reading.anew) kept.clear()
    return real.connectorsRead(kept, content)
  }
  return { ...real, connectorsRead }
})
vi.mock('../model/factory', async (original) => {
  const real = await original<typeof import('../model/factory')>()
  const readAsItGrows: typeof real.readAsItGrows = (content) => {
    reading.times += 1
    return real.readAsItGrows(content)
  }
  return { ...real, readAsItGrows }
})
beforeEach(() => {
  reading.anew = false
  reading.times = 0
})

type Sent = Record<string, unknown> & { op: string }

/** What a batch leaves and answers, or how it is refused. */
function outcome(doc: ArchDocument, ops: readonly Sent[], anew: boolean): { refused?: string; left?: unknown } {
  reading.anew = anew
  try {
    return { left: applyOps(doc, ops) }
  } catch (error) {
    return { refused: String(error) }
  } finally {
    reading.anew = false
  }
}

/** Without the times and the ids that every run makes for itself. */
const told = (of: unknown): string => JSON.stringify(of).replaceAll(/"(createdAt|updatedAt|savedAt|at)":"\d{4}-[^"]+"/g, '"$1":""')

/** Every sort of end, so that a connector further on turns the ones before it. */
const BAKERY: Sent[] = [
  { op: 'addShape', id: 'baker', concept: 'agent', label: 'Baker' },
  { op: 'addShape', id: 'recipes', concept: 'folder', label: 'Recipes' },
  { op: 'addShape', id: 'orders', concept: 'folder', label: 'Orders' },
  { op: 'addShape', id: 'flour', label: 'E' },
  { op: 'addShape', id: 'sieve', label: 'F' },
  { op: 'addShape', id: 'oven', kind: 'box', label: 'Oven' },
  { op: 'wrapShapes', shapes: ['flour', 'sieve'], label: 'E and F' },
  { op: 'groupShapes', shapes: ['b', 'g'], id: 'crew' },
]
/** The group that stood goes first: an example makes one of its name. */
const FROM = applyOps(applyOps(DEALT_FROM, [{ op: 'ungroupShapes', shape: 'b' }]).doc, BAKERY).doc

/** Shapes of the drawing's Sankey: a connector between two of them may be a band. */
const BARS = ['Well', 'Tank', 'Yard']

describe('what stands between two connects', () => {
  it.each(OP_NAMES)('%s: they are read as in a batch that reads anew', (op) => {
    let applied = 0
    for (const example of FIELD_EXAMPLES[op]) {
      const ops: Sent[] = [
        { op: 'connect', id: 'k1', from: 'baker', to: 'recipes' },
        { op: 'connect', id: 'k2', from: 'recipes', to: 'orders' },
        { op: 'connect', id: 'k3', from: 'a', to: 'recipes' },
        { ...example, op },
        { op: 'connect', id: 'k4', from: 'orders', to: 'oven' },
        { op: 'connect', id: 'k5', from: 'baker', to: 'note' },
      ]
      const kept = outcome(FROM, ops, false)
      expect(told(kept)).toBe(told(outcome(FROM, ops, true)))
      if (kept.left) applied += 1
    }
    expect(applied).toBeGreaterThan(0)
  })

  it('a shape that takes part from now on, or no more, is read so', () => {
    const between: Sent[] = [
      { op: 'updateShape', shape: 'orders', factory: { role: 'none' } },
      { op: 'updateShape', shape: 'recipes', concept: 'person' },
      { op: 'updateConnector', connector: 'k2', factory: { role: 'flow' } },
      { op: 'updateConnector', connector: 'k2', to: 'oven' },
      { op: 'updateConnector', connector: 'k1', reverse: true },
      { op: 'removeConnector', connector: 'k2' },
      { op: 'removeShape', shape: 'orders' },
      { op: 'updateWhere', shapes: { concept: 'folder' }, set: { concept: 'agent' } },
      { op: 'connect', id: 'round', from: 'orders', to: 'orders', logic: 'while' },
    ]
    for (const op of between) {
      const ops: Sent[] = [{ op: 'connect', id: 'k1', from: 'baker', to: 'recipes' }, { op: 'connect', id: 'k2', from: 'recipes', to: 'orders' }, op, { op: 'connect', id: 'k4', from: 'recipes', to: 'baker' }, { op: 'connect', id: 'k5', from: 'recipes', to: 'oven' }, ...(op.op === 'removeShape' ? [] : [{ op: 'connect', id: 'k6', from: 'orders', to: 'oven' }])]
      const kept = outcome(FROM, ops, false)
      expect(kept.refused, JSON.stringify(op)).toBeUndefined()
      expect(told(kept), JSON.stringify(op)).toBe(told(outcome(FROM, ops, true)))
    }
  })

  it('200 batches of mixed operations leave and answer the same', () => {
    const concepts = ['agent', 'person', 'folder', 'queue', 'model', 'computer', 'tool-call', 'inbox', 'open-factory-webhook', 'open-factory-automation']
    let taken = 0
    let bands = 0
    for (let seed = 0; seed < 200; seed += 1) {
      const random = seeded(seed)
      const deal = dealtBy(seed)
      const ops: Sent[] = []
      let doc = FROM
      while (ops.length < 24) {
        const chance = random()
        const shapes = Object.keys(doc.nodes)
        const op: Sent =
          chance < 0.6
            ? { op: 'connect', id: `k${ops.length}`, from: oneOf(random, shapes), to: oneOf(random, shapes), ...(random() < 0.1 && { factory: { role: oneOf(random, ['flow', 'call', 'uses', 'link']) } }), ...(random() < 0.1 && { flow: false }), ...(random() < 0.15 && { from: oneOf(random, BARS), to: oneOf(random, BARS), value: 3 }) }
            : chance < 0.8
              ? { op: 'addShape', id: `s${ops.length}`, label: `Tin ${ops.length}`, concept: oneOf(random, concepts) }
              : deal(doc)
        try {
          doc = applyOps(doc, [op]).doc
          ops.push(op)
        } catch {
          // An operation that the drawing does not take is dealt again.
        }
      }
      const kept = outcome(FROM, ops, false)
      if (kept.left) taken += 1
      bands += ops.filter(({ value }) => value !== undefined).length
      expect(told(kept), `seed ${seed}`).toBe(told(outcome(FROM, ops, true)))
    }
    expect(taken).toBeGreaterThan(120)
    expect(bands).toBeGreaterThan(50)
  })
})

describe('a batch of many connectors', () => {
  const rows = (count: number): Sent[] => Array.from({ length: count }, (_, place) => ({ op: 'addShape', id: `t${place}`, concept: place % 3 === 0 ? 'agent' : 'folder', label: `Tin ${place}` }))

  it('reads its diagram once, also where shapes come in between', () => {
    const lines: Sent[] = Array.from({ length: 120 }, (_, place) => ({ op: 'connect', from: `t${place % 40}`, to: `t${(place * 7 + 1) % 40}` }))
    const { doc } = createFromOps('Tins', [...rows(40), ...lines.flatMap((line, place) => (place % 5 === 0 ? [line, { op: 'addShape', label: `Lid ${place}` }] : [line]))])
    expect(Object.keys(doc.edges)).toHaveLength(120)
    expect(reading.times).toBe(1)
  })

  it('reads each of its diagrams once', () => {
    const inside: Sent[] = [{ op: 'createSubDiagram', shape: 't0', name: 'Pantry' }, ...['jar', 'lid', 'shelf'].map((id) => ({ op: 'addShape', id, label: id, diagram: 'Pantry' }))]
    const pairs: Sent[] = Array.from({ length: 12 }, (_, place) => (place % 2 === 0 ? { op: 'connect', from: 't1', to: 't2' } : { op: 'connect', from: 'jar', to: place % 4 === 1 ? 'lid' : 'shelf', diagram: 'Pantry' }))
    createFromOps('Tins', [...rows(4), ...inside, ...pairs])
    expect(reading.times).toBe(2)
  })

  it('reads anew after an operation that changes a shape', () => {
    const line: Sent = { op: 'connect', from: 't0', to: 't1' }
    createFromOps('Tins', [...rows(3), line, { op: 'updateShape', shape: 't1', concept: 'person' }, line])
    expect(reading.times).toBe(2)
  })

  it('reads anew after a connector whose logic says what it is in a run', () => {
    const round: Sent = { op: 'connect', from: 't1', to: 't1', logic: 'while' }
    createFromOps('Tins', [...rows(3), round, { op: 'connect', from: 't0', to: 't1' }])
    expect(reading.times).toBe(2)
  })
})
