import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { serializeDocument, writtenCounts } from '../model/validate'
import { OpError } from './fields'
import { applyOps, MAX_OPS } from './ops'
import { BATCH_BOUNDS, readScript, readScriptWithBatches, SCRIPT_BOUNDS } from './takeScript'
import type { BatchBounds, BatchScript } from './takeScript'
import { ORCHARD, seededScript } from './testing/seededScripts'
import { resolveUiActions, UiActionError } from './view'

/**
 * The reader of a script that takes steps with operations: what it hands back (the drawing that each batch
 * leaves, and the view steps read against the drawing before them), what it refuses at once and what it refuses
 * while it works the steps out, and the bounds of its own. Counts alone: a row hands the clock and the turn.
 */

// The reader of operations as it stands, with each call of it counted.
vi.mock('./ops', async (original) => {
  const real = await original<typeof import('./ops')>()
  return { ...real, applyOps: vi.fn(real.applyOps) }
})
const applied = vi.mocked(applyOps)
beforeEach(() => {
  applied.mockClear()
})

type Refused = { refused: string }
type Read = BatchScript | Refused

/** What a row hands the reader: a clock that goes on by `stepMs` at each reading, and a turn that is counted and takes `turnMs` of that clock. */
function handsOf({ stepMs = 0, turnMs = 0, packsOf }: { stepMs?: number; turnMs?: number; packsOf?: string } = {}) {
  const counted = { turns: 0 }
  let clock = 0
  const now = (): number => (clock += stepMs)
  const turn = async (): Promise<void> => {
    counted.turns += 1
    clock += turnMs
  }
  return { counted, hands: { packsOf, now, turn } }
}

const atOnce = (drawing: ArchDocument, script: unknown, given = handsOf(), bounds?: BatchBounds) => readScriptWithBatches(drawing, script, { gif: false }, given.hands, bounds)
/** Both halves, one after the other. */
async function read(drawing: ArchDocument, script: unknown, given = handsOf(), bounds?: BatchBounds): Promise<Read> {
  const first = atOnce(drawing, script, given, bounds)
  return 'refused' in first ? first : first.work()
}

const ALL = { type: 'showAll' }
const view = (at: number, actions: unknown[] = [ALL]): Record<string, unknown> => ({ at, actions })
const batch = (at: unknown, ops: unknown): Record<string, unknown> => ({ at, ops })
const relabel = (label: string): Record<string, unknown> => ({ op: 'updateShape', shape: 'press', label })
const relabels = (count: number): unknown[] => Array.from({ length: count }, (_, n) => relabel(`P${n}`))
const BASIC = { interface: 'basic' } as const
const PLANT = [
  { op: 'addShape', id: 'barrel', kind: 'box', label: 'Barrel' },
  { op: 'connect', from: 'press', to: 'barrel' },
]

/** A sentence of fixed words keeps the room of a sentence of a step: one line, under 200 letters with the number of its step. */
function inTheRoom(sentence: string): string {
  expect(sentence).not.toMatch(/[\n\r]/)
  expect(sentence.length).toBeLessThan(200)
  return sentence
}
/** A sentence of fixed words of a step, held to its room with the longest number that a step has. */
function ofStep(number: number, says: string): string {
  inTheRoom(`steps[${SCRIPT_BOUNDS.steps - 1}]: ${says}`)
  return `steps[${number}]: ${says}`
}
const A_BATCH = 'a step with "ops" holds "at" (seconds from the start) and "ops" (a list of one operation or more), and nothing else.'
const TOO_MANY_BATCHES = (held: number): string => `A script holds 60 steps with "ops" at the most: this one holds ${held}.`
const TOO_MANY_OF_ONE = (held: number): string => `a step holds 10000 operations at the most: this one holds ${held}.`
const TOO_MANY_IN_ALL = (held: number): string => `A script holds 10000 operations at the most in all its steps: this one holds ${held}.`
const TOO_DEEP = 'A step with "ops" nests lists and objects 12 deep at the most, the script counted: its operations, and what an operation holds.'
const TOO_HEAVY = (megabytes: number): string => `the drawings that the steps with "ops" of a script make weigh ${megabytes} MB together at the most, and with this step they weigh more: send fewer steps with "ops", or a smaller drawing.`
const TOO_MUCH_WORK = 'reading a script takes 15 seconds of work at the most, and the steps before this one took more: send fewer steps with "ops", or smaller ones.'
const TOO_MANY_LABELS = (held: number): string => `a script reads 2000000 labels at the most to find what it names: with this step it reads ${held}. Name shapes and layers by their ids.`

/** What the reader of operations, or of view commands, says of a list that it refuses. */
function saysOf(reading: () => unknown): string {
  try {
    reading()
  } catch (error) {
    if (error instanceof OpError || error instanceof UiActionError) return error.message
    throw error
  }
  throw new Error('It was taken.')
}

describe('a step with ops is handed back as the drawing that its batch leaves', () => {
  it('with its tick, equal to what the reader of operations answers for it in Basic: as many drawings as steps with ops, in the order of the list', async () => {
    const graft = [{ op: 'updateShape', shape: 'barrel', label: 'Cask' }]
    const first = applyOps(ORCHARD, PLANT, BASIC).doc
    const second = applyOps(first, graft, BASIC).doc
    applied.mockClear()
    const given = handsOf({ packsOf: '/srv/orchard' })
    expect(await read(ORCHARD, [view(0), batch(1, PLANT), view(1.5), batch(2, graft)], given)).toEqual({
      ticks: 90,
      steps: [
        { tick: 0, actions: [ALL] },
        { tick: 30, document: first },
        { tick: 45, actions: [ALL] },
        { tick: 60, document: second },
      ],
    })
    // Each batch once, on the drawing that the batch before left, in Basic and with the folder that was handed.
    expect(applied.mock.calls).toEqual([
      [ORCHARD, PLANT, { interface: 'basic', packsOf: '/srv/orchard' }],
      [first, graft, { interface: 'basic', packsOf: '/srv/orchard' }],
    ])
  })

  it('as the object that the reader of operations answered: it is not copied, and working the steps out a second time applies nothing again', async () => {
    const first = atOnce(ORCHARD, [batch(0, PLANT), view(1)])
    if ('refused' in first) throw new Error(first.refused)
    const script = await first.work()
    expect(script).toMatchObject({ steps: [{ document: applied.mock.results[0].value.doc }, { actions: [ALL] }] })
    expect('steps' in script && 'document' in script.steps[0] && script.steps[0].document).toBe(applied.mock.results[0].value.doc)
    expect(await first.work()).toBe(script)
    expect(applied).toHaveBeenCalledTimes(1)
  })

  it('a view step names a shape that an earlier batch made, by its id and by its label; before that batch it is refused, in the sentence of the reader of view commands', async () => {
    const byId = [{ type: 'showOnly', shapes: ['barrel'] }]
    const byLabel = [{ type: 'view', fit: ['Barrel'] }]
    expect(await read(ORCHARD, [batch(0, PLANT), view(1, byId), view(2, byLabel)])).toMatchObject({ steps: [{ tick: 0 }, { actions: [{ type: 'showOnly', shapes: ['barrel'] }] }, { actions: [{ type: 'view', fit: ['barrel'] }] }] })
    for (const early of [byId, byLabel]) {
      const says = saysOf(() => resolveUiActions(ORCHARD, early))
      expect(says).toMatch(/^actions\[0\] \((showOnly|view)\): /)
      expect(await read(ORCHARD, [view(0), view(1, early), batch(2, PLANT)])).toEqual({ refused: `steps[1]: ${says}` })
    }
  })

  it('a view step that names a shape that an earlier batch took away is refused', async () => {
    const felled = applyOps(ORCHARD, [{ op: 'removeShape', shape: 'ladder' }], BASIC).doc
    const names = [{ type: 'showOnly', shapes: ['ladder'] }]
    expect(await read(ORCHARD, [view(0, names), batch(1, [{ op: 'removeShape', shape: 'ladder' }]), view(2, names)])).toEqual({ refused: `steps[2]: ${saysOf(() => resolveUiActions(felled, names))}` })
  })

  it('a script with no step of ops is answered as the reading that stands answers it, entry for entry and sentence for sentence, with no turn given away', async () => {
    const scripts = [[view(0, [{ type: 'showOnly', shapes: ['Press'] }]), view(2, [{ type: 'view', mode: '2d' }])], [view(0), view(1, [{ type: 'showOnly', shapes: ['nobody'] }])], [view(0), { at: 1 }], [view(3), view(2)], [], 'a text', Array.from({ length: 121 }, () => batch(0, PLANT))]
    for (const script of scripts) {
      const given = handsOf()
      const standing = readScript(ORCHARD, script, { gif: false })
      const first = atOnce(ORCHARD, script, given)
      expect('refused' in first).toBe('refused' in standing)
      expect(await read(ORCHARD, script, given)).toEqual(standing)
      expect(given.counted.turns).toBe(0)
    }
    expect(applied).not.toHaveBeenCalled()
  })

  it('leaves the document that it was handed as it was: frozen to its last object it is read with no throw, by a script that reads well and by one that is refused at a late step', async () => {
    const frozen = structuredClone(ORCHARD)
    const freeze = (value: unknown): void => {
      if (typeof value !== 'object' || value === null) return
      Object.values(value).forEach(freeze)
      Object.freeze(value)
    }
    freeze(frozen)
    const before = JSON.stringify(frozen)
    const well = [view(0, [{ type: 'showOnly', shapes: ['Press'] }]), batch(1, PLANT), batch(2, [{ op: 'removeShape', shape: 'press' }]), view(3)]
    expect(await read(frozen, well)).toMatchObject({ steps: { length: 4 } })
    expect(await read(frozen, [...well, view(4, [{ type: 'showOnly', shapes: ['press'] }])])).toMatchObject({ refused: expect.stringMatching(/^steps\[4\]: actions\[0\] \(showOnly\): /) })
    expect(JSON.stringify(frozen)).toBe(before)
  })
})

describe('a batch that the reader of operations refuses refuses the script', () => {
  const fails = [{ op: 'addShape', id: 'vat', kind: 'box' }, { op: 'addShape', id: 'sieve', kind: 'box' }, { op: 'connect', from: 'vat', to: 'nobody' }]

  it('at its third operation: the number of the step, then the sentence of that reader itself, to the letter and on one line', async () => {
    const says = saysOf(() => applyOps(ORCHARD, fails, BASIC))
    expect(says).toMatch(/^ops\[2\] \(connect\): /)
    expect(says).not.toMatch(/\n/)
    expect(await read(ORCHARD, [view(0), batch(1, fails)])).toEqual({ refused: `steps[1]: ${says}` })
  })

  it('after four good batches a fifth that fails hands nothing back', async () => {
    const good = Array.from({ length: 4 }, (_, n) => batch(n, [relabel(`Press ${n}`)]))
    const answer = await read(ORCHARD, [...good, batch(4, fails), view(5)])
    expect(Object.keys(answer)).toEqual(['refused'])
    expect(answer).toMatchObject({ refused: expect.stringMatching(/^steps\[4\]: ops\[2\] \(connect\): /) })
    expect(applied).toHaveBeenCalledTimes(5)
  })

  it('with no folder handed, an operation that names a shape of a pack by its id is refused in the sentence of that reader, which is handed no folder', async () => {
    const names = [{ op: 'addShape', concept: 'x-fruit.apple' }]
    const says = saysOf(() => applyOps(ORCHARD, names, BASIC))
    expect(says).toMatch(/no pack is read here/)
    applied.mockClear()
    expect(await read(ORCHARD, [batch(0, names)])).toEqual({ refused: `steps[0]: ${says}` })
    expect(applied.mock.calls).toEqual([[ORCHARD, names, { interface: 'basic', packsOf: undefined }]])
  })

  it('what the reader of operations throws that is no refusal of an operation is passed on', async () => {
    const first = atOnce(ORCHARD, [batch(0, PLANT)])
    applied.mockImplementationOnce(() => {
      throw new RangeError('no refusal')
    })
    await expect('work' in first && first.work()).rejects.toThrow(RangeError)
  })

  it.each(['__proto__', 'constructor', 'toJSON'])('a word of every object as the name of an operation and as a field of one is named by that reader alone: %s', async (word) => {
    for (const ops of [[{ op: word }], [JSON.parse(`{ "op": "addShape", "kind": "box", "${word}": 1 }`)]]) {
      expect(await read(ORCHARD, [batch(0, ops)])).toEqual({ refused: `steps[0]: ${saysOf(() => applyOps(ORCHARD, ops, BASIC))}` })
    }
  })
})

describe('a step with ops is refused by its form with its number, at once', () => {
  it.each([
    ['ops that is no list', { at: 1, ops: { op: 'addShape' } }],
    ['ops that is a text', { at: 1, ops: 'addShape' }],
    ['an empty list', { at: 1, ops: [] }],
    ['ops beside actions', { at: 1, ops: PLANT, actions: [ALL] }],
    ['a key more', { at: 1, ops: PLANT, note: 'x' }],
    ['no time', { ops: PLANT }],
    ['a word of every object as a key: __proto__', JSON.parse('{ "at": 1, "ops": [{ "op": "removeShape", "shape": "press" }], "__proto__": 1 }')],
    ['a word of every object as a key: constructor', { at: 1, ops: PLANT, constructor: 1 }],
    ['a word of every object as a key: toJSON', { at: 1, ops: PLANT, toJSON: 1 }],
  ])('%s', (_what, second) => {
    const given = handsOf()
    expect(atOnce(ORCHARD, [batch(0, PLANT), second], given)).toEqual({ refused: ofStep(1, A_BATCH) })
    expect(given.counted.turns).toBe(0)
    expect(applied).not.toHaveBeenCalled()
  })

  it('its time is held as the time of any step: a number, never back, not at or past the last picture', () => {
    expect(atOnce(ORCHARD, [view(0), batch('1', PLANT)])).toEqual({ refused: 'steps[1]: "at" is a number of seconds from the start, 0 or more.' })
    expect(atOnce(ORCHARD, [view(2), batch(1.9, PLANT)])).toEqual({ refused: 'steps[1]: "at" is never earlier than the "at" of the step before.' })
    expect(readScriptWithBatches(ORCHARD, [view(0), batch(3, PLANT)], { duration: 3, gif: false }, handsOf().hands)).toMatchObject({ refused: expect.stringMatching(/^steps\[1\]: "at" is at or past the last picture of the film/) })
    expect(readScriptWithBatches(ORCHARD, [batch(0, PLANT)], { duration: 61, gif: true }, handsOf().hands)).toEqual({ refused: 'The film of a script is 120 seconds at the most, 60 as a gif.' })
  })

  it('everything that needs no drawing is said at once, before a step that only a drawing can refuse', () => {
    const given = handsOf()
    const script = [view(0, [{ type: 'showOnly', shapes: ['nobody'] }]), batch(1, [{ op: 'connect', from: 'press', to: 'nobody' }]), view(2, [{ type: 'toast', text: 'x' }])]
    expect(atOnce(ORCHARD, script, given)).toEqual({ refused: 'steps[2]: actions[0] (toast): a script takes the view commands view, showOnly, showAll, focusLayers, openDiagram and closeDiagram, and no other kind.' })
    expect(atOnce(ORCHARD, [view(0, []), batch(1, PLANT)], given)).toEqual({ refused: 'steps[0]: a step holds one view command or more, like { "type": "showAll" }.' })
    expect(given.counted.turns).toBe(0)
    expect(applied).not.toHaveBeenCalled()
  })
})

describe('the steps with ops of a script have bounds of their own, each refused at once with the count that the script holds', () => {
  it('the ruled numbers: 60 steps with ops, the operations of one batch in a step, 10,000 in all, 64 MB of drawings, 15 seconds of work, 12 deep', () => {
    expect(BATCH_BOUNDS).toEqual({ steps: 60, ops: MAX_OPS, opsInAll: 10_000, bytes: 64 * 1024 * 1024, workMs: 15_000, depth: 12 })
    expect(SCRIPT_BOUNDS.depth).toBe(8)
  })

  it('60 steps with ops are read and 61 are refused', async () => {
    const steps = (count: number): unknown[] => Array.from({ length: count }, (_, n) => batch(n, [relabel(`Press ${n}`)]))
    const given = handsOf()
    expect(atOnce(ORCHARD, [...steps(61), view(70)], given)).toEqual({ refused: inTheRoom(TOO_MANY_BATCHES(61)) })
    expect(given.counted.turns).toBe(0)
    expect(applied).not.toHaveBeenCalled()
    expect(await read(ORCHARD, [...steps(60), view(70)])).toMatchObject({ steps: { length: 61 } })
    expect(applied).toHaveBeenCalledTimes(60)
  })

  it('as many operations as one batch holds are read in a step and one more is refused, in the sentence of the one step where it passes the bound of all too', async () => {
    const given = handsOf()
    expect(atOnce(ORCHARD, [view(0), batch(1, relabels(MAX_OPS + 1))], given)).toEqual({ refused: ofStep(1, TOO_MANY_OF_ONE(MAX_OPS + 1)) })
    expect(given.counted.turns).toBe(0)
    expect(applied).not.toHaveBeenCalled()
    expect(await read(ORCHARD, [view(0), batch(1, relabels(MAX_OPS))])).toMatchObject({ steps: [{}, { document: { nodes: { press: { label: `P${MAX_OPS - 1}` } } } }] })
  })

  it('10,000 operations in all are read and 10,001 over two steps are refused', async () => {
    const given = handsOf()
    expect(atOnce(ORCHARD, [batch(0, relabels(5000)), batch(1, relabels(5001))], given)).toEqual({ refused: inTheRoom(TOO_MANY_IN_ALL(10_001)) })
    expect(given.counted.turns).toBe(0)
    expect(applied).not.toHaveBeenCalled()
    expect(await read(ORCHARD, [batch(0, relabels(5000)), batch(1, relabels(5000))])).toMatchObject({ steps: { length: 2 } })
  })

  it('an operation that carries more than 2 MB of text is refused by the weight of a script, which stands', () => {
    expect(atOnce(ORCHARD, [view(0), batch(1, [{ op: 'updateShape', shape: 'press', artSvg: 'x'.repeat(SCRIPT_BOUNDS.bytes) }])])).toEqual({ refused: 'A script is 2 MB of text at the most.' })
    expect(applied).not.toHaveBeenCalled()
  })

  it('ops as a list of 100,000, of nothing or of holes, is refused by its count with no entry applied', () => {
    for (const ops of [Array.from({ length: 100_000 }, () => null), new Array(100_000)]) expect(atOnce(ORCHARD, [batch(0, ops)])).toEqual({ refused: `steps[0]: ${TOO_MANY_OF_ONE(100_000)}` })
    expect(applied).not.toHaveBeenCalled()
  })

  it('a turn is given away between every two steps of a script that holds a step with ops and reads well, and never before a refusal at once', async () => {
    const given = handsOf()
    expect(await read(ORCHARD, [view(0), batch(1, PLANT), view(2), view(3), batch(4, [relabel('Mill')])], given)).toMatchObject({ steps: { length: 5 } })
    expect(given.counted.turns).toBe(4)
    const one = handsOf()
    expect(await read(ORCHARD, [batch(0, PLANT)], one)).toMatchObject({ steps: { length: 1 } })
    expect(one.counted.turns).toBe(0)
  })
})

describe('the drawings that the batches of a script make are weighed as they are made', () => {
  /** A heavy drawing: this many shapes more, each with a label of this many letters. */
  const weighing = (shapes: number, letters: number): ArchDocument =>
    applyOps(ORCHARD, Array.from({ length: shapes }, (_, n) => ({ op: 'addShape', id: `sack${n}`, kind: 'box', label: String(n % 10).repeat(letters) })), BASIC).doc
  /** A batch of one operation that leaves a drawing of the same weight, whatever its number. */
  const stamp = (at: number): Record<string, unknown> => batch(at, [relabel(`Press ${String(at).padStart(2, '0')}`)])
  /** Whether the weight of a drawing is no less than the letters of its file written with no space: the bound is never looser than what would be handed on. */
  const weighsAtLeastItsText = (drawing: ArchDocument): boolean => writtenCounts(drawing).least >= serializeDocument(drawing, { compact: true }).length
  const weightAfter = (drawing: ArchDocument): number => writtenCounts(applyOps(drawing, stamp(0).ops as unknown[], BASIC).doc).least

  it('past the bound the script is refused at the step that passes it, and no later step is read', async () => {
    const sacks = weighing(2, 8000)
    // Three such drawings and half of one more.
    const small: BatchBounds = { ...BATCH_BOUNDS, bytes: Math.floor(weightAfter(sacks) * 3.5) }
    applied.mockClear()
    const given = handsOf()
    const script = [stamp(0), stamp(1), view(2), stamp(3), stamp(4), view(5, [{ type: 'showOnly', shapes: ['nobody'] }]), stamp(6)]
    expect(await read(sacks, script, given, small)).toEqual({ refused: ofStep(4, TOO_HEAVY(Number((small.bytes / (1024 * 1024)).toFixed(2)))) })
    expect(applied).toHaveBeenCalledTimes(4)
    expect(given.counted.turns).toBe(4)
    expect(await read(sacks, script.slice(0, 4), handsOf(), small)).toMatchObject({ steps: { length: 4 } })
  })

  it('by the ruled number where no bound is handed: 64 MB, in a sentence that keeps its room', async () => {
    const sacks = weighing(150, 8000)
    const fit = Math.floor(BATCH_BOUNDS.bytes / weightAfter(sacks))
    expect(fit).toBeGreaterThan(40)
    expect(fit).toBeLessThan(BATCH_BOUNDS.steps)
    const batches = Array.from({ length: fit + 1 }, (_, n) => stamp(n))
    expect(await read(sacks, batches)).toEqual({ refused: ofStep(fit, TOO_HEAVY(64)) })
    expect(await read(sacks, batches.slice(0, fit))).toMatchObject({ steps: { length: fit } })
    expect(weighsAtLeastItsText(sacks)).toBe(true)
  })

  it('every drawing that the batches of two hundred dealt scripts make weighs no less than the letters of its file written with no space', async () => {
    let drawings = 0
    for (let seed = 1; seed <= 200; seed += 1) {
      const answer = await read(ORCHARD, seededScript(seed))
      for (const step of 'steps' in answer ? answer.steps : []) {
        if (!('document' in step)) continue
        drawings += 1
        expect(weighsAtLeastItsText(step.document)).toBe(true)
      }
    }
    expect(drawings).toBeGreaterThan(200)
  })

  it('on a drawing of 2,000 shapes and 3,000 connectors, 31 batches of one operation each are read under the 64 MB and the next is refused', async () => {
    const grown: unknown[] = []
    for (let n = 0; n < 2000; n += 1) grown.push({ op: 'addShape', id: `tree${n}`, kind: 'box', label: `Tree ${n}`, position: { x: (n % 50) * 30, z: Math.floor(n / 50) * 30 } })
    for (let n = 0; n < 3000; n += 1) grown.push({ op: 'connect', from: `tree${n % 2000}`, to: `tree${(n * 7 + 1) % 2000}` })
    const grove = applyOps(createDocument('Grove'), grown, BASIC).doc
    expect([Object.keys(grove.nodes).length, Object.keys(grove.edges).length]).toEqual([2000, 3000])
    const sixty = Array.from({ length: 60 }, (_, n) => batch(n, [{ op: 'updateShape', shape: 'tree7', label: `Graft ${n}` }]))
    expect(await read(grove, sixty)).toEqual({ refused: `steps[31]: ${TOO_HEAVY(64)}` })
    expect(await read(grove, sixty.slice(0, 31))).toMatchObject({ steps: { length: 31 } })
    expect(weighsAtLeastItsText(grove)).toBe(true)
  })
})

describe('the work of reading is summed on the clock that is handed', () => {
  const six = Array.from({ length: 6 }, (_, n) => batch(n, [relabel(`Press ${n}`)]))

  it('past 15 seconds the script is refused at the next step, and the wait of a turn given away is not in the sum', async () => {
    // Each step takes five seconds of the clock of the row, each turn a hundred: the first three come to 15, the fourth passes it.
    const given = handsOf({ stepMs: 5000, turnMs: 100_000 })
    expect(await read(ORCHARD, six, given)).toEqual({ refused: ofStep(4, TOO_MUCH_WORK) })
    expect(applied).toHaveBeenCalledTimes(4)
    expect(given.counted.turns).toBe(4)
    expect(await read(ORCHARD, six.slice(0, 4), handsOf({ stepMs: 5000, turnMs: 100_000 }))).toMatchObject({ steps: { length: 4 } })
  })

  it('with a clock that stands and turns that take an hour each, every step is read', async () => {
    expect(await read(ORCHARD, six, handsOf({ turnMs: 3_600_000 }))).toMatchObject({ steps: { length: 6 } })
  })

  it('a smaller bound that is handed is the one that is held', async () => {
    const answer = await read(ORCHARD, six, handsOf({ stepMs: 5000 }), { ...BATCH_BOUNDS, workMs: 4000 })
    expect(answer).toEqual({ refused: 'steps[1]: reading a script takes 4 seconds of work at the most, and the steps before this one took more: send fewer steps with "ops", or smaller ones.' })
  })
})

describe('a step with ops nests deeper than a view step, to a bound of its own', () => {
  /** The operation that nests deepest: a scenario whose what-if changes the outcomes of a shape, with this in place of the share of an outcome. */
  const scenario = (share: unknown): unknown[] => [{ op: 'setScenario', scenario: 'Harvest', whatIfs: [{ name: 'A slower press', changes: [{ shape: 'press', set: { outcomes: { done: share } } }] }] }]
  const nested = (deep: number): unknown => {
    let share: unknown = 1
    for (let depth = deep; depth > 10; depth -= 1) share = [share]
    return share
  }

  it('the deepest operation, 10 deep with the script, is read and applied', async () => {
    const answer = await read(ORCHARD, [batch(0, scenario(1))])
    expect(answer).toEqual({ ticks: 30, steps: [{ tick: 0, document: applyOps(ORCHARD, scenario(1), BASIC).doc }] })
    expect(JSON.stringify(answer)).toContain('A slower press')
  })

  it('12 deep is walked through, and the reader of operations says of it what it says; 13 deep is refused at once', async () => {
    expect(await read(ORCHARD, [batch(0, scenario(nested(12)))])).toEqual({ refused: `steps[0]: ${saysOf(() => applyOps(ORCHARD, scenario(nested(12)), BASIC))}` })
    applied.mockClear()
    expect(atOnce(ORCHARD, [batch(0, scenario(nested(13)))])).toEqual({ refused: inTheRoom(TOO_DEEP) })
    expect(applied).not.toHaveBeenCalled()
  })

  it('a list 100,000 deep under ops is refused after the ten lists down to the bound were read: nothing of the next is', () => {
    const readAt = new Map<number, number>()
    let list: unknown[] = []
    for (let depth = 100_000; depth >= 3; depth -= 1) {
      list = new Proxy(depth === 100_000 ? [] : [list], {
        get: (held, key, proxy) => {
          readAt.set(depth, (readAt.get(depth) ?? 0) + 1)
          return Reflect.get(held, key, proxy)
        },
      })
    }
    expect(atOnce(ORCHARD, [batch(0, list)])).toEqual({ refused: TOO_DEEP })
    expect([...readAt.keys()].sort((a, b) => a - b)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    expect(Math.max(...readAt.values())).toBeLessThan(10)
  })

  it('a view step keeps its 8 in a script that holds a step with ops', async () => {
    const ruleDeep = (deep: number): unknown[] => {
      let states: unknown = 'open'
      for (let depth = deep; depth > 5; depth -= 1) states = [states]
      return [{ type: 'showOnly', where: { state: states } }]
    }
    expect(atOnce(ORCHARD, [batch(0, PLANT), view(1, ruleDeep(9))])).toEqual({ refused: 'A script nests lists and objects 8 deep at the most, itself counted: its steps, their view commands, and what a view command holds.' })
    expect(await read(ORCHARD, [batch(0, PLANT), view(1, ruleDeep(8))])).toMatchObject({ refused: expect.stringMatching(/^steps\[1\]: actions\[0\]/) })
  })
})

describe('the labels that are read to find the names of a script are counted against the drawing that a step is read against', () => {
  const grove = applyOps(createDocument('Grove'), Array.from({ length: 2000 }, (_, n) => ({ op: 'addShape', id: `tree${n}`, kind: 'box', label: `Tree ${n}` })), BASIC).doc
  const trees = (count: number, from = 0): string[] => Array.from({ length: count }, (_, n) => `Tree ${from + n}`)
  const shows = (at: number, names: string[]): Record<string, unknown> => view(at, [{ type: 'showOnly', shapes: names }])

  it('summed over the script: the step that passes 2,000,000 is refused with its number and the sum with it, before a label of it is read', async () => {
    const one = [relabel('Mill')]
    const answer = await read({ ...grove, nodes: { ...grove.nodes, press: ORCHARD.nodes.press } }, [batch(0, one), shows(1, trees(500)), shows(2, trees(499, 500)), shows(3, ['Tree 7'])])
    // 2,001 shapes stand: 999 names are 1,998,999 labels, and one more passes the bound.
    expect(answer).toEqual({ refused: ofStep(3, TOO_MANY_LABELS(2_001_000)) })
    // A sum of twelve digits keeps the room too.
    ofStep(3, TOO_MANY_LABELS(999_999_999_999))
  })

  it('a batch that adds a shape makes every later name cost one label more', async () => {
    const thousand = shows(1, trees(1000))
    expect(await read(grove, [batch(0, [{ op: 'updateShape', shape: 'tree0', label: 'Tree 0' }]), thousand])).toMatchObject({ steps: [{}, { actions: [{ shapes: { length: 1000 } }] }] })
    expect(await read(grove, [batch(0, [{ op: 'addShape', id: 'sapling', kind: 'box', label: 'Sapling' }]), thousand])).toEqual({ refused: `steps[1]: ${TOO_MANY_LABELS(2_001_000)}` })
  })
})

describe('scripts dealt by a seed', () => {
  /** The chain as a row makes it: each batch by the reader of operations on the drawing before it, each view step by the reader of view commands. */
  function chained(script: Array<Record<string, unknown>>): Read {
    const steps: BatchScript['steps'] = []
    let copy = ORCHARD
    for (const [number, step] of script.entries()) {
      const tick = Math.round((step.at as number) * 30)
      try {
        if (step.ops) {
          copy = applyOps(copy, step.ops as unknown[], BASIC).doc
          steps.push({ tick, document: copy })
        } else steps.push({ tick, actions: resolveUiActions(copy, step.actions) })
      } catch (error) {
        if (error instanceof OpError || error instanceof UiActionError) return { refused: `steps[${number}]: ${error.message}` }
        throw error
      }
    }
    return { ticks: Math.round(((script.at(-1)!.at as number) + 1) * 30), steps }
  }

  it('two hundred are answered as the chain that the row makes itself, step for step: those that read well and those that are refused', async () => {
    let well = 0
    for (let seed = 1; seed <= 200; seed += 1) {
      const script = seededScript(seed)
      expect(script.some((step) => step.ops)).toBe(true)
      const answer = await read(ORCHARD, script)
      expect(answer).toEqual(chained(script))
      if ('steps' in answer) well += 1
    }
    expect(well).toBeGreaterThan(50)
    expect(200 - well).toBeGreaterThan(30)
  })

  it('the same seed deals the same script', () => {
    expect(seededScript(7)).toEqual(seededScript(7))
    expect(seededScript(7)).not.toEqual(seededScript(8))
  })
})
