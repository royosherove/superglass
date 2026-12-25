import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import { BATCH_BOUNDS, readScriptWithBatches } from './takeScript'
import type { BatchBounds, BatchScript } from './takeScript'
import { ORCHARD, seededScript } from './testing/seededScripts'
import { nameTables, resolveUiActions } from './view'

/**
 * The tables of names while a script with operations is worked out: the view steps between two batches share
 * one set, the batch that replaces the working copy ends it, and every step is answered as it is where each
 * call of the reader of view commands makes tables of its own.
 */

// The reader of view commands as it stands, with each making of tables and each call of it kept.
vi.mock('./view', async (original) => {
  const real = await original<typeof import('./view')>()
  return { ...real, nameTables: vi.fn(real.nameTables), resolveUiActions: vi.fn(real.resolveUiActions) }
})
const made = vi.mocked(nameTables)
const resolved = vi.mocked(resolveUiActions)
const asItStands = resolved.getMockImplementation()!
beforeEach(() => {
  made.mockClear()
  resolved.mockClear()
})

type Read = BatchScript | { refused: string }
interface Given {
  bounds?: BatchBounds
  /** How far the clock that is handed goes on at each reading of it. */
  stepMs?: number
}

/** Both halves of the reader, one after the other. */
async function read(drawing: ArchDocument, script: unknown, { bounds, stepMs = 0 }: Given = {}): Promise<Read> {
  let clock = 0
  const first = readScriptWithBatches(drawing, script, { gif: false }, { now: () => (clock += stepMs), turn: async () => {} }, bounds)
  return 'refused' in first ? first : first.work()
}

/** The same reading with the tables taken away at the door of the reader of view commands, which then makes its own for each call. */
async function readWithTablesOfEachCall(drawing: ArchDocument, script: unknown, given?: Given): Promise<Read> {
  resolved.mockImplementation((document, input, options) => asItStands(document, input, { ...options, tables: undefined }))
  try {
    return await read(drawing, script, given)
  } finally {
    resolved.mockImplementation(asItStands)
  }
}

/** A reading with the drawing of each batch told by the ids of its shapes: a batch deals an id of its own to what it makes without one. */
function told(reading: Read): unknown {
  return 'refused' in reading ? reading : { ...reading, steps: reading.steps.map((step) => ('document' in step ? { tick: step.tick, shapes: Object.keys(step.document.nodes) } : step)) }
}

/** The tables that each call of the reader of view commands was handed, in the order of the calls. */
const handed = (): unknown[] => resolved.mock.calls.map(([, , options]) => options?.tables)
const madeSoFar = (): unknown[] => made.mock.results.map((result) => result.value)

const view = (at: number, ...actions: unknown[]): Record<string, unknown> => ({ at, actions })
const batch = (at: number, ...ops: unknown[]): Record<string, unknown> => ({ at, ops })
const only = (...shapes: string[]): Record<string, unknown> => ({ type: 'showOnly', shapes })
const focus = (...layers: string[]): Record<string, unknown> => ({ type: 'focusLayers', layers })
const BASIC = { interface: 'basic' } as const

/** A smithy of two layers and four shapes, as Basic draws them. */
const SMITHY: ArchDocument = applyOps(
  createDocument('Smithy'),
  [{ op: 'addLayer', name: 'Loft' }, ...['Anvil', 'Bellows', 'Crate', 'Drill'].map((label) => ({ op: 'addShape', id: label.toLowerCase(), kind: 'box', label }))],
  BASIC,
).doc
/** One batch that gives the anvil another name, takes the bellows away, adds a vise under the old name of the anvil and gives the loft another name. */
const TURN = batch(
  1,
  { op: 'updateShape', shape: 'anvil', label: 'Tongs' },
  { op: 'removeShape', shape: 'bellows' },
  { op: 'addShape', id: 'vise', kind: 'box', label: 'Anvil' },
  { op: 'updateLayer', layer: 'Loft', name: 'Attic' },
)
const loft = SMITHY.layers.find((layer) => layer.name === 'Loft')!.id

/** A wharf of so many shapes on one layer, laid with no batch. */
function wharf(shapes: number): ArchDocument {
  const doc = createDocument('Wharf')
  doc.layers = [createLayer('Deck', 0, 'deck')]
  doc.groundLayerId = 'deck'
  for (let at = 0; at < shapes; at += 1) doc.nodes[`slip${at}`] = createNode({ id: `slip${at}`, layerId: 'deck', x: at * 200, z: 0, label: `Slip ${at}` })
  return doc
}
/** An operation that moves one shape and changes no name. */
const nudge = (shape: string): Record<string, unknown> => ({ op: 'updateShape', shape, position: { x: 20, z: 20 } })
/** How many steps a reading took, or its refusal. */
const stepsTaken = (reading: Read): number | string => ('refused' in reading ? reading.refused : reading.steps.length)

describe('a view step after a batch is answered by the names that the copy bears then', () => {
  it('the old name of a renamed shape finds the shape that was added under it, the new name finds the renamed one, and a layer answers to its new name', async () => {
    const script = [view(0, only('Anvil', 'Bellows'), focus('loft')), TURN, view(2, only('ANVIL ')), view(3, only('tongs'), focus('Attic')), view(4, only('Anvil', 'Tongs', 'Crate'))]
    const reading = await read(SMITHY, script)
    expect(reading).toMatchObject({
      steps: [
        { actions: [{ shapes: ['anvil', 'bellows'] }, { layers: [loft] }] },
        { tick: 30 },
        { actions: [{ shapes: ['vise'] }] },
        { actions: [{ shapes: ['anvil'] }, { layers: [loft] }] },
        { actions: [{ shapes: ['vise', 'anvil', 'crate'] }] },
      ],
    })
    expect(told(reading)).toEqual(told(await readWithTablesOfEachCall(SMITHY, script)))
  })

  it.each([
    ['the label of the shape that was taken away', only('Bellows')],
    ['the id of the shape that was taken away', only('bellows')],
    ['the name that the layer bore before', focus('Loft')],
    ['a shape that is added by a later batch', only('Vise 2')],
  ])('%s is refused at its step, in the sentence of a call with tables of its own', async (_, names) => {
    const script = [view(0, only('Anvil'), focus('Loft')), TURN, view(2, only('Anvil')), view(3, names), batch(4, { op: 'addShape', id: 'vise2', kind: 'box', label: 'Vise 2' })]
    const reading = await read(SMITHY, script)
    expect(reading).toEqual({ refused: expect.stringMatching(/^steps\[3\]: actions\[0\] \((showOnly|focusLayers)\): /) })
    expect(reading).toEqual(await readWithTablesOfEachCall(SMITHY, script))
  })

  it('three hundred dealt scripts that add, rename, move, connect and take away shapes are answered step for step and sentence for sentence as with tables of each call', async () => {
    const taken = { scripts: 0, refused: 0 }
    for (let seed = 0; seed < 300; seed += 1) {
      const script = seededScript(seed)
      const reading = await read(ORCHARD, script)
      taken['refused' in reading ? 'refused' : 'scripts'] += 1
      expect(told(reading), `seed ${seed}`).toEqual(told(await readWithTablesOfEachCall(ORCHARD, script)))
    }
    // Both ends are dealt: scripts that are read to their last step, and scripts that a name refuses.
    expect(taken.scripts).toBeGreaterThan(30)
    expect(taken.refused).toBeGreaterThan(30)
  })
})

describe('how often the tables of names are made for one script', () => {
  it('once for a script with no step of ops: every step is handed the same tables', async () => {
    await read(ORCHARD, [view(0, only('Press')), view(1, only('CELLAR')), view(2, { type: 'view', fit: ['Ladder'] })])
    expect(made).toHaveBeenCalledTimes(1)
    expect(handed()).toHaveLength(3)
    for (const tables of handed()) expect(tables).toBe(madeSoFar()[0])
  })

  it('once more for every batch: the view steps between two batches are handed one set, and no set is handed on past a batch', async () => {
    const script = [view(0, only('Anvil')), view(0.5, only('Bellows')), TURN, view(2, only('Anvil')), view(3, only('Tongs')), batch(4, { op: 'removeShape', shape: 'crate' }), batch(5, { op: 'removeShape', shape: 'drill' }), view(6, only('Anvil'))]
    expect(stepsTaken(await read(SMITHY, script))).toBe(8)
    expect(made).toHaveBeenCalledTimes(4)
    const [first, second, third, fourth] = madeSoFar()
    expect(new Set([first, second, third, fourth]).size).toBe(4)
    const sets = handed()
    expect(sets).toHaveLength(5)
    for (const [call, tables] of [first, first, second, second, fourth].entries()) expect(sets[call], `call ${call}`).toBe(tables)
  })

  it('never once a step: a hundred view steps after one batch are handed one set', async () => {
    const script = [batch(0, nudge('slip0')), ...Array.from({ length: 100 }, (_, step) => view(1 + step / 10, only(`SLIP ${step % 40}`)))]
    expect(stepsTaken(await read(wharf(40), script))).toBe(101)
    expect(made).toHaveBeenCalledTimes(2)
    expect(new Set(handed())).toEqual(new Set([madeSoFar()[1]]))
    expect(handed()).toHaveLength(100)
  })

  it('a set holds the tables of one copy alone: after the reading, each holds the shapes and the layers of the drawing that its steps were read against', async () => {
    const script = [view(0, only('Anvil'), focus('loft')), TURN, view(2, only('Anvil'), focus('attic')), view(3, only('Tongs')), batch(4, { op: 'updateShape', shape: 'crate', label: 'Chest' }), view(5, only('Chest'), focus('ATTIC'))]
    expect(stepsTaken(await read(SMITHY, script))).toBe(6)
    expect(resolved).toHaveBeenCalledTimes(4)
    for (const [document, , options] of resolved.mock.calls) {
      const { labels, layers } = options!.tables!
      expect(labels.size).toBe(1)
      expect(layers.size).toBe(1)
      expect(labels.has(document.nodes)).toBe(true)
      expect(layers.has(document.layers)).toBe(true)
    }
  })
})

describe('what refuses a script with operations is said as with tables of each call', () => {
  const TWO = { ...BATCH_BOUNDS, steps: 2 }
  it.each<[string, () => ArchDocument, unknown[], Given, RegExp]>([
    ['a batch whose third operation the reader of operations refuses', () => SMITHY, [view(0, only('Anvil')), batch(1, nudge('anvil'), nudge('crate'), { op: 'removeShape', shape: 'nobody' }), view(2, only('Anvil'))], {}, /^steps\[1\]: ops\[2\] \(removeShape\): /],
    ['more labels than a script reads, counted on the copy that stands', () => wharf(5_000), [batch(0, nudge('slip0')), view(1, only('Slip 7')), view(2, only(...Array.from({ length: 400 }, (_, at) => `Berth ${at}`)))], {}, /^steps\[2\]: a script reads 2000000 labels at the most/],
    ['drawings heavier than the bound that is handed', () => SMITHY, [view(0, only('Anvil')), TURN, view(2, only('Anvil'))], { bounds: { ...BATCH_BOUNDS, bytes: 100 } }, /^steps\[1\]: the drawings that the steps with "ops" of a script make weigh /],
    ['more work than the bound that is handed', () => SMITHY, [view(0, only('Anvil')), TURN, view(2, only('Anvil')), view(3, only('Tongs'))], { bounds: { ...BATCH_BOUNDS, workMs: 15 }, stepMs: 10 }, /^steps\[2\]: reading a script takes 0\.015 seconds of work at the most/],
    ['more steps with ops than the bound that is handed', () => SMITHY, [TURN, batch(2, nudge('crate')), batch(3, nudge('drill')), view(4, only('Anvil'))], { bounds: TWO }, /^A script holds 2 steps with "ops" at the most: this one holds 3\.$/],
  ])('%s', async (_, drawing, script, given, says) => {
    const reading = await read(drawing(), script, given)
    expect(reading).toEqual({ refused: expect.stringMatching(says) })
    expect(reading).toEqual(await readWithTablesOfEachCall(drawing(), script, given))
  })
})
