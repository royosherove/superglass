import { beforeEach, describe, expect, it } from 'vitest'
import { readFactory, simulate } from '../../../factory/engine'
import { factoryDoc, scenario, spansOf } from '../../../factory/engine/testkit'
import type { ShapeSpec } from '../../../factory/engine/testkit'
import { createEdge } from '../../../model/defaults'
import { connectDefaults, edgeLookForRole, resolveNodeFactory } from '../../../model/factory'
import type { LoopLogic } from '../../../model/loopLogic'
import type { ArchDocument, EdgeItem, ID, NodeFactory } from '../../../model/types'
import { FACTORY_LIMITS } from '../../../model/validate'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { setRole } from './actions'
import { sayLoop } from './loopRuns'
import { askFor, readConnectors, setWeight } from './panel/connectorRows'
import { roleSentenceOf } from './panel/connectorRows'

/**
 * What the choice "Loop" lays: in the AI factory a loop that says "While … is true" goes round in a run. Work
 * starts at "Start", comes to "Tests" (which ends as passed or as failed) and goes on to "Merge" (which only ends
 * well); a loop stands on "Tests" and one on "Merge", each as a pull out of a dot leaves it.
 */

const start: ShapeSpec = { id: 'start', label: 'Start', role: 'source', by: 'system' }

function drawing(tests: Partial<NodeFactory> = {}): ArchDocument {
  const doc = factoryDoc(
    [start, { id: 'tests', label: 'Tests', takes: 60, outcomes: { passed: 0.5, failed: 0.5 }, ...tests }, { id: 'merge', label: 'Merge', takes: 60 }],
    [
      { id: 'in', from: 'start', to: 'tests' },
      { id: 'onward', from: 'tests', to: 'merge' },
    ],
  )
  for (const [id, shape] of [
    ['loop', 'tests'],
    ['again', 'merge'],
  ]) {
    const pulled = createEdge({ id, source: shape, target: shape })
    doc.edges[id] = { ...pulled, ...connectDefaults(doc, pulled) }
  }
  return doc
}

const store = () => useDoc.getState()
const doc = (): ArchDocument => store().doc
const loop = (id: ID = 'loop'): EdgeItem => doc().edges[id]
const run = (id: ID): NodeFactory => resolveNodeFactory(doc(), doc().nodes[id])
const steps = (): number => store().past.length
const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
const findings = (): string[] => readFactory(doc()).problems.map((problem) => problem.code)
/**
 * A loop that was a hand-off and is one no longer: as it was pulled, but for its data flow in Basic, which a
 * connector keeps when its role is taken away ("Use the usual" by hand leaves it on as well).
 */
const takenOff = (pulled: EdgeItem): EdgeItem => ({ ...pulled, flow: { ...pulled.flow, enabled: true } }) as EdgeItem
const open = (tests?: Partial<NodeFactory>, appMode: 'factory' | 'basic' = 'factory'): void => {
  store().setDocument(drawing(tests))
  useUI.setState({ appMode, toasts: [] })
}
/** The choice as the bar's row and the command lay it: on these loops. */
const choose = (logic: LoopLogic | undefined, ids: ID[] = ['loop']): void => sayLoop(ids, logic)
/** A day's worth of work in one go: forty pieces start together, so that some fail three times running. */
const load = () => simulate(readFactory(doc()), scenario({ load: 'stream', starts: [{ at: { node: 'start' }, when: 0, count: 40 }] }))

beforeEach(() => open())

describe('in the AI factory, "While … is true" on a loop', () => {
  it('makes the loop a hand-off for the first outcome of its shape that says no, and gives the shape three laps, in one undo step and one redo', () => {
    const before = doc()
    const had = steps()
    expect(loop().style).toMatchObject(edgeLookForRole('link'))
    choose('while')
    expect(steps()).toBe(had + 1)
    expect(loop()).toMatchObject({ logic: 'while', factory: { role: 'flow', on: 'failed' }, label: 'failed' })
    expect(loop().style).toMatchObject(edgeLookForRole('flow'))
    expect(run('tests').laps).toBe(3)
    const after = doc()
    store().undo()
    expect(doc()).toEqual(before)
    store().redo()
    expect(doc()).toEqual(after)
  })

  it('lays what a person lays by hand with "This is: Hand-off", "When" and the row of laps, and nothing else', () => {
    const drawn = doc()
    choose('while')
    const byTheChoice = doc()
    store().setDocument(drawn)
    store().updateEdge('loop', { logic: 'while' })
    setRole(['loop'], 'flow')
    askFor(readConnectors(doc(), ['loop'])!, 'failed')
    store().updateNode('tests', { factory: { laps: 3 } })
    expect(byTheChoice.edges).toEqual(doc().edges)
    expect(byTheChoice.nodes).toEqual(doc().nodes)
  })

  it('leaves no finding of a loop without a limit, where the same loop made a hand-off by hand has one', () => {
    setRole(['loop'], 'flow')
    expect(findings()).toContain('loopWithoutLimit')
    open()
    choose('while')
    expect(findings()).not.toContain('loopWithoutLimit')
  })

  it('a shape that has a number of laps keeps it', () => {
    open({ laps: 5 })
    choose('while')
    expect(run('tests').laps).toBe(5)
    expect(loop().factory).toEqual({ role: 'flow', on: 'failed' })
  })

  it('asks for an outcome that the shape gives: no finding that it never ends that way', () => {
    choose('while')
    choose('while', ['again'])
    expect(findings()).not.toContain('outcomeNeverGiven')
  })

  it('takes an outcome that says no and has a share before one that the shape never gives', () => {
    open({ outcomes: { failed: 0, rejected: 0.2, passed: 0.8 } })
    choose('while')
    expect(loop().factory?.on).toBe('rejected')
    open({ outcomes: { passed: 1, failed: 0 } })
    choose('while')
    expect(loop().factory?.on).toBe('failed')
  })

  it('a shape that cannot say no is given "failed", last and at 10%, as "When" adds a new name', () => {
    choose('while', ['again'])
    expect(run('merge').outcomes).toEqual({ done: 0.9, failed: 0.1 })
    expect(loop('again')).toMatchObject({ logic: 'while', factory: { role: 'flow', on: 'failed' } })
    expect(run('merge').laps).toBe(3)
  })

  it('says what was laid, in one message', () => {
    choose('while')
    expect(said()).toEqual(['The connector is a hand-off now: work comes round again when Tests ends as failed. Tests gives up after 3 laps.'])
    open({ laps: 5 })
    choose('while', ['again'])
    expect(said()).toEqual(['The connector is a hand-off now: work comes round again when Merge ends as failed. Merge now ends as failed in 10% of its visits, taken from its other way to end, and gives up after 3 laps.'])
    open({ laps: 5 })
    choose('while')
    expect(said()).toEqual(['The connector is a hand-off now: work comes round again when Tests ends as failed. Tests keeps its limit of 5 laps.'])
  })

  it('with several loops selected lays each in the one step, and says so once', () => {
    const had = steps()
    choose('while', ['loop', 'again'])
    expect(steps()).toBe(had + 1)
    expect([loop().factory, loop('again').factory]).toEqual([
      { role: 'flow', on: 'failed' },
      { role: 'flow', on: 'failed' },
    ])
    expect([run('tests').laps, run('merge').laps]).toEqual([3, 3])
    expect(said()).toEqual(['2 connectors are hand-offs now: work comes round again when their shape ends in a way that says no. A shape that had no limit gives up after 3 laps. 1 shape now ends as failed in 10% of its visits, taken from its other way to end.'])
  })

  it('chosen again keeps a "When" that already says no: the one a person picked on the bar', () => {
    open({ outcomes: { passed: 0.5, failed: 0.3, rejected: 0.2 } })
    choose('while')
    askFor(readConnectors(doc(), ['loop'])!, 'rejected')
    const had = steps()
    choose('while')
    expect(loop().factory).toEqual({ role: 'flow', on: 'rejected' })
    expect(steps()).toBe(had)
    expect(said()).toHaveLength(1)
  })

  it('lays the word alone on a loop whose shape takes no part in a run, or can end in no further way', () => {
    open({ role: 'none' })
    choose('while')
    expect(loop().logic).toBe('while')
    expect(loop().factory).toBeUndefined()
    const full = Object.fromEntries(Array.from({ length: FACTORY_LIMITS.outcomes }, (_, at) => [`way ${at + 1}`, 1 / FACTORY_LIMITS.outcomes]))
    open({ outcomes: full })
    choose('while')
    expect(loop().logic).toBe('while')
    expect(loop().factory).toBeUndefined()
    expect(run('tests').outcomes).toEqual(full)
    // Nothing is laid for a run, and one message says why.
    expect(said()).toEqual([`The connector wears its icon. No run goes round it: Tests cannot end in a way that says no, and already ends in ${FACTORY_LIMITS.outcomes} ways.`])
  })
})

describe('in the AI factory, the other two choices', () => {
  it('"Nothing said" takes the hand-off and its "When" off again, in one step, and leaves the laps', () => {
    const pulled = loop()
    choose('while')
    const had = steps()
    choose(undefined)
    expect(steps()).toBe(had + 1)
    expect(loop()).toEqual(takenOff(pulled))
    expect(run('tests').laps).toBe(3)
  })

  it('"Calls itself" after "While" takes the hand-off off as well, and on a new loop lays its word alone', () => {
    const pulled = loop()
    choose('while')
    choose('recursive')
    expect(loop()).toEqual({ ...takenOff(pulled), logic: 'recursive' })
    expect(run('tests').laps).toBe(3)
    choose('recursive', ['again'])
    expect(loop('again').factory).toBeUndefined()
    expect(run('merge').outcomes).toEqual({})
  })

  it('leave a loop that a person made a hand-off by hand as it is', () => {
    setRole(['loop'], 'flow')
    const byHand = loop()
    choose('recursive')
    choose(undefined)
    expect(loop()).toEqual(byHand)
  })
})

describe('a run, once the loop says "While … is true"', () => {
  it('in a load the visits that end as failed come round again, and the fourth arrival gives up', () => {
    expect(spansOf(load(), { at: 'loop' })).toEqual([])
    choose('while')
    const record = load()
    const visits = spansOf(record, { at: 'tests', kind: 'work' })
    const failed = visits.filter((span) => span.outcome === 'failed')
    expect(failed.length).toBeGreaterThan(0)
    expect(spansOf(record, { at: 'loop', kind: 'move' })).toHaveLength(failed.length)
    expect(Math.max(...visits.map((span) => span.lap ?? 1))).toBe(3)
    const gaveUp = spansOf(record, { at: 'tests', kind: 'wait' }).filter((span) => span.outcome === 'gaveUp')
    expect(gaveUp.length).toBeGreaterThan(0)
    expect(gaveUp.map((span) => span.lap)).toEqual(gaveUp.map(() => 4))
    expect(gaveUp).toHaveLength(failed.filter((span) => span.lap === 3).length)
  })

  it('one piece of work goes round only where the first outcome its shape lists is the one the loop asks for', () => {
    choose('while')
    expect(spansOf(simulate(readFactory(doc()), scenario()), { at: 'loop' })).toEqual([])
    open({ outcomes: { failed: 0.5, passed: 0.5 } })
    choose('while')
    const alone = simulate(readFactory(doc()), scenario())
    expect(spansOf(alone, { at: 'loop', kind: 'move' })).toHaveLength(3)
    expect(spansOf(alone, { at: 'tests', kind: 'work' }).map((span) => [span.lap, span.outcome])).toEqual([
      [1, 'failed'],
      [2, 'failed'],
      [3, 'failed'],
    ])
  })
})

describe('in Basic', () => {
  it('the choice lays the word and nothing more, and says nothing', () => {
    open(undefined, 'basic')
    const before = doc()
    const had = steps()
    choose('while')
    expect(steps()).toBe(had + 1)
    expect(doc().edges).toEqual({ ...before.edges, loop: { ...before.edges.loop, logic: 'while' } })
    expect(doc().nodes).toEqual(before.nodes)
    expect(said()).toEqual([])
    choose(undefined)
    expect(doc().edges).toEqual(before.edges)
  })
})

describe('the choice of a loop\'s logic leaves what a person set by hand, and says what it laid, took off and left', () => {
  /** "This is: Hand-off", a "When" and a share, as the rows of the Design tab lay them. */
  const byHand = (on: string, share?: number): EdgeItem => {
    setRole(['loop'], 'flow')
    if (on !== '') askFor(readConnectors(doc(), ['loop'])!, on)
    if (share !== undefined) setWeight('loop', share)
    return loop()
  }
  const KEEPS = 'The connector keeps what was made of it by hand: it is still'
  const LAPS_LAID = 'Only its word and its icon are laid, and Tests gives up after 3 laps: a run takes the connector as before, within that limit.'
  const STAYS = 'The connector keeps its hand-off, which is not what "While" lays'
  const WORD_OFF = 'Only its word and its icon are taken off. Tests keeps its 3 laps.'
  /** The drawing with a second loop on "Tests", as a pull out of a dot leaves it. */
  const openWithTwin = (tests?: Partial<NodeFactory>): void => {
    const twice = drawing(tests)
    const pulled = createEdge({ id: 'twin', source: 'tests', target: 'tests' })
    twice.edges.twin = { ...pulled, ...connectDefaults(twice, pulled) }
    store().setDocument(twice)
    useUI.setState({ appMode: 'factory', toasts: [] })
  }
  /** These loops made hand-offs by hand with a share of 5: what "While" leaves whole. */
  const weighed = (ids: ID[]): void => {
    setRole(ids, 'flow')
    for (const id of ids) setWeight(id, 5)
  }
  const KEEP = 'what was made of them by hand: only the word and the icon are laid there'

  it('"While" on a hand-off by hand with a share lays the word and the laps alone; "Nothing said" and "Calls itself" then leave the hand-off whole; each message says so', () => {
    for (const other of [undefined, 'recursive'] as const) {
      open()
      const made = byHand('failed', 4)
      choose('while')
      expect(loop()).toEqual({ ...made, logic: 'while' })
      expect(run('tests').laps).toBe(3)
      choose(other)
      expect({ ...loop(), logic: undefined }).toEqual({ ...made, logic: undefined })
      expect(loop().logic).toBe(other)
      expect(said()).toEqual([`${KEEPS} a hand-off for work that ends as failed. ${LAPS_LAID}`, `${STAYS}: work still comes round when Tests ends as failed. ${WORD_OFF}`])
    }
  })

  it('a "When" and a share that a person sets after "While" stay when the word is taken off or changed', () => {
    for (const other of [undefined, 'recursive'] as const) {
      open({ outcomes: { passed: 0.5, failed: 0.3, rejected: 0.2 } })
      choose('while')
      askFor(readConnectors(doc(), ['loop'])!, 'rejected')
      setWeight('loop', 4)
      const set = loop()
      choose(other)
      expect({ ...loop(), logic: undefined }).toEqual({ ...set, logic: undefined })
      expect(loop().factory).toEqual({ role: 'flow', on: 'rejected', share: 4 })
      expect(said()[1]).toBe(`${STAYS}: work still comes round when Tests ends as rejected. ${WORD_OFF}`)
    }
  })

  it('a hand-off that is to the letter what "While" laid is taken off, and the message says what was taken off and what the shape keeps', () => {
    choose('while')
    choose(undefined)
    expect(loop().factory).toBeUndefined()
    expect(said()[1]).toBe('The connector is a relation again: its hand-off and its "When" (failed) are taken off. Tests keeps its 3 laps, and still ends as failed in 50% of its visits.')
    // A shape that the choice gave a way to end keeps it after "Calls itself", and the message says so.
    open()
    choose('while', ['again'])
    choose('recursive', ['again'])
    expect(run('merge')).toMatchObject({ laps: 3, outcomes: { done: 0.9, failed: 0.1 } })
    expect(said()[1]).toBe('The connector is a relation again: its hand-off and its "When" (failed) are taken off. Merge keeps its 3 laps, and still ends as failed in 10% of its visits.')
  })

  it('"While" on a hand-off with a "When" that says yes, on one with a share alone, on a call and on a use by hand lays the word and the laps: the rest stays, and the message says what the loop still is', () => {
    const made: Array<[() => void, string]> = [
      [() => void byHand('passed', 5), 'a hand-off for work that ends as passed'],
      [() => void byHand('', 6), 'a hand-off'],
      [() => (setRole(['loop'], 'call'), store().updateEdge('loop', { factory: { times: 5 } })), 'a call'],
      [() => setRole(['loop'], 'uses'), 'a use'],
    ]
    for (const [make, what] of made) {
      open()
      make()
      const before = doc()
      const had = steps()
      choose('while')
      expect(loop(), what).toEqual({ ...before.edges.loop, logic: 'while' })
      expect(run('tests').laps, what).toBe(3)
      expect(said(), what).toEqual([`${KEEPS} ${what}. ${LAPS_LAID}`])
      // One undo step, and undo gives the drawing back to the letter.
      expect(steps()).toBe(had + 1)
      store().undo()
      expect(doc()).toEqual(before)
    }
    // A shape that has a number of laps keeps it: nothing but the word is laid, and a run is as before.
    open({ laps: 5 })
    byHand('passed', 5)
    choose('while')
    expect(run('tests').laps).toBe(5)
    expect(said()).toEqual([`${KEEPS} a hand-off for work that ends as passed. Only its word and its icon are laid: a run takes the connector as before.`])
  })

  it('a hand-off that "While" laid, on a shape that no longer ends that way: leaving "While" says that it stays, not that a hand made it or that work comes round', () => {
    for (const other of [undefined, 'recursive'] as const) {
      open()
      choose('while')
      store().updateNode('tests', { factory: { outcomes: { passed: 1 } } })
      choose(other)
      expect(loop().factory).toEqual({ role: 'flow', on: 'failed' })
      expect(said()[1]).toBe(`${STAYS}: it still asks for failed, and Tests never ends that way now. ${WORD_OFF}`)
    }
  })

  it('where no visit of the shape ends as the outcome that the loop asks for, the message says so', () => {
    open({ outcomes: { passed: 1, failed: 0 } })
    choose('while')
    expect(loop().factory).toEqual({ role: 'flow', on: 'failed' })
    expect(said()).toEqual(['The connector is a hand-off now: work comes round again when Tests ends as failed, and Tests never ends that way now. Tests gives up after 3 laps.'])
  })

  it('the share of a way to end that "While" gives a shape is taken in proportion from its other ways to end, and the message says so', () => {
    open({ outcomes: { ok: 0.9, broken: 0.1 } })
    choose('while')
    expect(run('tests').outcomes).toEqual({ ok: 0.81, broken: 0.09, failed: 0.1 })
    expect(said()).toEqual(['The connector is a hand-off now: work comes round again when Tests ends as failed. Tests now ends as failed in 10% of its visits, taken in proportion from its other ways to end, and gives up after 3 laps.'])
  })

  it('where none of the other ways to end of a shape had a share, the message says that they are given equal parts of the rest: of one loop, and of several shapes beside one whose ways had a share', () => {
    const NO_SHARES = { outcomes: { ok: 0, held: 0 } }
    const HAND_OFFS = '2 connectors are hand-offs now: work comes round again when their shape ends in a way that says no. A shape that had no limit gives up after 3 laps.'
    open(NO_SHARES)
    choose('while')
    expect(run('tests').outcomes).toEqual({ ok: 0.45, held: 0.45, failed: 0.1 })
    expect(said()).toEqual(['The connector is a hand-off now: work comes round again when Tests ends as failed. Tests now ends as failed in 10% of its visits, the rest given in equal parts to its other ways to end, which had no share, and gives up after 3 laps.'])
    // Merge always ends as done: its new way to end takes from that.
    open(NO_SHARES)
    choose('while', ['loop', 'again'])
    expect(run('merge').outcomes).toEqual({ done: 0.9, failed: 0.1 })
    expect(said()).toEqual([
      `${HAND_OFFS} 1 shape now ends as failed in 10% of its visits, taken from its other way to end. 1 shape now ends as failed in 10% of its visits, the rest given in equal parts to its other ways to end, which had no share.`,
    ])
    open(NO_SHARES)
    store().updateNode('merge', { factory: NO_SHARES })
    choose('while', ['loop', 'again'])
    expect(said()).toEqual([`${HAND_OFFS} 2 shapes now end as failed in 10% of their visits, the rest given in equal parts to their other ways to end, which had no share.`])
  })

  it('finds a tie of two ways to end exactly: 2, 14 and 84 with "While" are 2, 12, 76 and 10, and the message says "in proportion"', () => {
    open({ outcomes: { escalated: 0.02, held: 0.14, ok: 0.84 } })
    choose('while')
    expect(run('tests').outcomes).toEqual({ escalated: 0.02, held: 0.12, ok: 0.76, failed: 0.1 })
    expect(said()).toEqual(['The connector is a hand-off now: work comes round again when Tests ends as failed. Tests now ends as failed in 10% of its visits, taken in proportion from its other ways to end, and gives up after 3 laps.'])
  })

  it('where a shape has one other way to end and it had no share, the message says that the rest is given to that way: of one loop, and of one shape among several', () => {
    const ONE = { outcomes: { ok: 0 } }
    open(ONE)
    choose('while')
    expect(run('tests').outcomes).toEqual({ ok: 0.9, failed: 0.1 })
    expect(said()).toEqual(['The connector is a hand-off now: work comes round again when Tests ends as failed. Tests now ends as failed in 10% of its visits, the rest given to its other way to end, which had no share, and gives up after 3 laps.'])
    open(ONE)
    choose('while', ['loop', 'again'])
    expect(said()).toEqual([
      '2 connectors are hand-offs now: work comes round again when their shape ends in a way that says no. A shape that had no limit gives up after 3 laps. 1 shape now ends as failed in 10% of its visits, taken from its other way to end. 1 shape now ends as failed in 10% of its visits, the rest given to its other way to end, which had no share.',
    ])
  })

  it('two shapes that each have one other way to end with no share: the message says "their other ways", and nothing of equal parts', () => {
    const ONE = { outcomes: { ok: 0 } }
    open(ONE)
    store().updateNode('merge', { factory: ONE })
    choose('while', ['loop', 'again'])
    expect([run('tests').outcomes, run('merge').outcomes]).toEqual([{ ok: 0.9, failed: 0.1 }, { ok: 0.9, failed: 0.1 }])
    expect(said()).toEqual(['2 connectors are hand-offs now: work comes round again when their shape ends in a way that says no. A shape that had no limit gives up after 3 laps. 2 shapes now end as failed in 10% of their visits, the rest given to their other ways to end, which had no share.'])
  })

  it('one shape with one other way to end with no share and one with two: "in equal parts" is not said, which is so only where each of them has several', () => {
    open({ outcomes: { ok: 0, held: 0 } })
    store().updateNode('merge', { factory: { outcomes: { ok: 0 } } })
    choose('while', ['loop', 'again'])
    expect([run('tests').outcomes, run('merge').outcomes]).toEqual([{ ok: 0.45, held: 0.45, failed: 0.1 }, { ok: 0.9, failed: 0.1 }])
    expect(said()).toEqual(['2 connectors are hand-offs now: work comes round again when their shape ends in a way that says no. A shape that had no limit gives up after 3 laps. 2 shapes now end as failed in 10% of their visits, the rest given to their other ways to end, which had no share.'])
  })

  it('shapes of two grids in one message: the ways that were too small to show are said with both units, and not which shape has which', () => {
    open({ outcomes: { ok: 0.9996, rare: 0.0004 } })
    store().updateNode('merge', { factory: { outcomes: { ok: 0.5, rare: 5e-324 } } })
    choose('while', ['loop', 'again'])
    expect(said()).toEqual(['2 connectors are hand-offs now: work comes round again when their shape ends in a way that says no. A shape that had no limit gives up after 3 laps. 2 shapes now end as failed in 10% of their visits, taken in proportion from their other ways to end; 2 ways to end that were too small to show now have 0.1% or 1% each.'])
  })

  it('where a way to end that was too small to show holds one unit of the grid after "While", the message says what it has now: a whole point, a tenth of one, and of several loops', () => {
    open({ outcomes: { ok: 0.5, rare: 5e-324 } })
    choose('while')
    expect(run('tests').outcomes).toEqual({ ok: 0.89, rare: 0.01, failed: 0.1 })
    expect(said()).toEqual(['The connector is a hand-off now: work comes round again when Tests ends as failed. Tests now ends as failed in 10% of its visits, taken in proportion from its other ways to end; a way to end that was too small to show now has 1%. Tests gives up after 3 laps.'])
    open({ outcomes: { ok: 0.9996, rare: 0.0004 } })
    choose('while')
    expect(run('tests').outcomes).toEqual({ ok: 0.899, rare: 0.001, failed: 0.1 })
    expect(said()).toEqual(['The connector is a hand-off now: work comes round again when Tests ends as failed. Tests now ends as failed in 10% of its visits, taken in proportion from its other ways to end; a way to end that was too small to show now has 0.1%. Tests gives up after 3 laps.'])
    open({ outcomes: { ok: 0.5, rare: 5e-324, escalated: 1e-13 } })
    choose('while', ['loop', 'again'])
    expect(run('tests').outcomes).toEqual({ ok: 0.88, rare: 0.01, escalated: 0.01, failed: 0.1 })
    expect(said()).toEqual(['2 connectors are hand-offs now: work comes round again when their shape ends in a way that says no. A shape that had no limit gives up after 3 laps. 2 shapes now end as failed in 10% of their visits, taken in proportion from their other ways to end; 2 ways to end that were too small to show now have 1% each.'])
  })

  it('a share that is finer than the grid is not said as 0% of the visits where "While" is left: it is less than one unit of the grid of the shape', () => {
    open({ outcomes: { ok: 0.5, failed: 1e-13 } })
    choose('while')
    choose(undefined)
    expect(said()[1]).toBe('The connector is a relation again: its hand-off and its "When" (failed) are taken off. Tests keeps its 3 laps, and still ends as failed in less than 1% of its visits.')
    open({ outcomes: { ok: 0.9996, failed: 0.0004 } })
    choose('while')
    choose(undefined)
    expect(said()[1]).toBe('The connector is a relation again: its hand-off and its "When" (failed) are taken off. Tests keeps its 3 laps, and still ends as failed in less than 0.1% of its visits.')
  })

  it('a share that a grid of tenths holds is said in tenths where "While" is left, never as 0% of the visits; on a grid of whole points it reads as it did', () => {
    const left = (failed: number): string => {
      open({ outcomes: { ok: 1 - failed, failed } })
      choose('while')
      choose(undefined)
      return said()[1]
    }
    const stillEnds = (share: string): string => `The connector is a relation again: its hand-off and its "When" (failed) are taken off. Tests keeps its 3 laps, and still ends as failed in ${share} of its visits.`
    expect(left(0.004)).toBe(stillEnds('0.4%'))
    expect(left(0.001)).toBe(stillEnds('0.1%'))
    expect(left(0.005)).toBe(stillEnds('0.5%'))
    expect(left(0.123)).toBe(stillEnds('12.3%'))
    expect(left(0.12)).toBe(stillEnds('12%'))
  })

  it('with several loops that keep a hand-off the message says that they are not what "While" lays, of one and of two', () => {
    choose('while', ['loop', 'again'])
    setWeight('loop', 4)
    choose(undefined, ['loop', 'again'])
    expect(said()[1]).toBe('1 connector is no hand-off any more: what "While" laid there is taken off. Its shape keeps its laps and ways to end. 1 connector keeps its hand-off, which is not what "While" lays. Its shape keeps its laps.')
    open()
    choose('while', ['loop', 'again'])
    setWeight('loop', 4)
    setWeight('again', 4)
    choose('recursive', ['loop', 'again'])
    expect(said()[1]).toBe('2 connectors keep their hand-offs, which are not what "While" lays. Their shapes keep their laps.')
  })

  it('with several loops that keep what was made by hand, the message says how many shapes were given their laps: two shapes, one of several, two loops on one shape, none', () => {
    open()
    weighed(['loop', 'again'])
    choose('while', ['loop', 'again'])
    expect([run('tests').laps, run('merge').laps]).toEqual([3, 3])
    expect(said()).toEqual([`2 connectors keep ${KEEP}, and 2 shapes that had no limit give up after 3 laps.`])
    // One loop of several keeps: its shape was given the laps too.
    open()
    weighed(['loop'])
    choose('while', ['loop', 'again'])
    expect([run('tests').laps, run('merge').laps]).toEqual([3, 3])
    expect(said()).toEqual([
      'The connector is a hand-off now: work comes round again when Merge ends as failed. Merge now ends as failed in 10% of its visits, taken from its other way to end, and gives up after 3 laps. 1 connector keeps what was made of it by hand: only the word and the icon are laid there, and 1 shape that had no limit gives up after 3 laps.',
    ])
    // Two loops on one shape: the shape is given its laps once.
    openWithTwin()
    weighed(['loop', 'twin'])
    choose('while', ['loop', 'twin'])
    expect(run('tests').laps).toBe(3)
    expect(said()).toEqual([`2 connectors keep ${KEEP}, and 1 shape that had no limit gives up after 3 laps.`])
    // A shape that has a number of laps keeps it: nothing but the word is laid, and the message says no more.
    openWithTwin({ laps: 5 })
    weighed(['loop', 'twin'])
    choose('while', ['loop', 'twin'])
    expect(run('tests').laps).toBe(5)
    expect(said()).toEqual([`2 connectors keep ${KEEP}.`])
  })

  it('with several loops of which not every one was made a hand-off, or two shapes were given a way to end, or no run goes round, the message says each', () => {
    // One was a hand-off for "failed" by hand already: the two go round, and are not both made.
    open()
    byHand('failed')
    choose('while', ['loop', 'again'])
    expect(said()).toEqual(['2 connectors go round in a run: work comes round again when their shape ends in a way that says no. A shape that had no limit gives up after 3 laps. 1 shape now ends as failed in 10% of its visits, taken from its other way to end.'])
    // Two shapes that cannot say no.
    open({ outcomes: { done: 1 } })
    choose('while', ['loop', 'again'])
    expect(said()).toEqual(['2 connectors are hand-offs now: work comes round again when their shape ends in a way that says no. A shape that had no limit gives up after 3 laps. 2 shapes now end as failed in 10% of their visits, taken from their other ways to end.'])
    // A shape that takes no part in a run: of one loop among several, and of two.
    open({ role: 'none' })
    choose('while', ['loop', 'again'])
    expect(said()).toEqual([
      'The connector is a hand-off now: work comes round again when Merge ends as failed. Merge now ends as failed in 10% of its visits, taken from its other way to end, and gives up after 3 laps. No run goes round 1 connector: its shape takes no part in a run, or cannot say no.',
    ])
    openWithTwin({ role: 'none' })
    choose('while', ['loop', 'twin'])
    expect(said()).toEqual(['No run goes round 2 connectors: their shape takes no part in a run, or cannot say no.'])
  })

  it('"While" on a loop that goes round already lays its word alone and says so, once: of one loop and of two', () => {
    open({ laps: 5 })
    const made = byHand('failed')
    choose('while')
    expect(loop()).toEqual({ ...made, logic: 'while' })
    expect(run('tests').laps).toBe(5)
    expect(said()).toEqual(['The connector is a hand-off already: work comes round when Tests ends as failed. Tests keeps its limit of 5 laps. Only its word and its icon are laid.'])
    choose('while')
    expect(said()).toHaveLength(1)
    openWithTwin({ laps: 5 })
    setRole(['loop', 'twin'], 'flow')
    for (const id of ['loop', 'twin']) askFor(readConnectors(doc(), [id])!, 'failed')
    choose('while', ['loop', 'twin'])
    expect(said()).toEqual(['2 connectors are hand-offs already: only the word and the icon are laid there.'])
  })

  it('a "When" and a share that the loop stored and "While" does not keep are named as taken off', () => {
    // A share and a "When" that says yes on a loop that stores no role: a file or an operation leaves such a loop.
    open()
    store().updateEdge('loop', { factory: { on: 'passed', share: 4 } })
    choose('while')
    expect(loop().factory).toEqual({ role: 'flow', on: 'failed' })
    expect(said()).toEqual(['The connector is a hand-off now: work comes round again when Tests ends as failed; its "When" (passed) and its share are taken off. Tests gives up after 3 laps.'])
    // A hand-off whose "When" says no and names a way that the shape does not end.
    open()
    byHand('rejected')
    choose('while')
    expect(loop().factory).toEqual({ role: 'flow', on: 'failed' })
    expect(said()).toEqual(['Work comes round the connector again when Tests ends as failed; its "When" (rejected) is taken off. Tests gives up after 3 laps.'])
  })

  it('with several loops the message says the way to end that a shape was given', () => {
    choose('while', ['loop', 'again'])
    expect(said()).toEqual([
      '2 connectors are hand-offs now: work comes round again when their shape ends in a way that says no. A shape that had no limit gives up after 3 laps. 1 shape now ends as failed in 10% of its visits, taken from its other way to end.',
    ])
    // Taken off again, both: one message says what went and what their shapes keep.
    choose(undefined, ['loop', 'again'])
    expect(said()[1]).toBe('2 connectors are no hand-off any more: what "While" laid there is taken off. Their shapes keep their laps and ways to end.')
  })

  it('says in the message and on the card where another hand-off of the shape asks for the same outcome', () => {
    store().updateEdge('onward', { factory: { role: 'flow', on: 'failed' } })
    choose('while')
    expect(said()).toEqual(['The connector is a hand-off now: work comes round again when Tests ends as failed, beside 1 other way for failed. Tests gives up after 3 laps.'])
    expect(roleSentenceOf(readConnectors(doc(), ['loop'])!)).toBe('Again while Tests ends as failed, beside 1 other way for failed, at most 3 visits in all. One piece of work ends as passed: it comes round only in a load, or where a step of a story says so.')
  })

  it('says why no run goes round where nothing is laid for a run, once', () => {
    open({ role: 'none' })
    choose('while')
    choose('while')
    expect(said()).toEqual(['The connector wears its icon. No run goes round it: Tests takes no part in a run.'])
    const full = Object.fromEntries(Array.from({ length: FACTORY_LIMITS.outcomes }, (_, at) => [`way${at}`, 1 / FACTORY_LIMITS.outcomes]))
    open({ outcomes: full })
    choose('while')
    expect(said()).toEqual([`The connector wears its icon. No run goes round it: Tests cannot end in a way that says no, and already ends in ${FACTORY_LIMITS.outcomes} ways.`])
  })

  it('cuts a long name of the shape as the app cuts a name where room is short', () => {
    store().updateNode('tests', { label: 'T'.repeat(5000) })
    choose('while')
    expect(said()).toEqual([`The connector is a hand-off now: work comes round again when ${'T'.repeat(15)}… ends as failed. ${'T'.repeat(15)}… gives up after 3 laps.`])
  })

  it('says "is a hand-off now" only of a loop that was none, and a number of laps as the card writes it', () => {
    open({ laps: 1000 })
    setRole(['loop'], 'flow')
    choose('while')
    expect(said()).toEqual(['Work comes round the connector again when Tests ends as failed. Tests keeps its limit of 1,000 laps.'])
  })

  it('a rare way to end of a shape that cannot say no keeps its share when "While" gives the shape a way to end', () => {
    open({ outcomes: { ok: 0.97, escalated: 0.03 } })
    choose('while')
    expect(run('tests').outcomes).toEqual({ ok: 0.87, escalated: 0.03, failed: 0.1 })
    expect(said()).toEqual(['The connector is a hand-off now: work comes round again when Tests ends as failed. Tests now ends as failed in 10% of its visits, taken in proportion from its other ways to end, and gives up after 3 laps.'])
  })

  it('laps that the choice gave a shape are said as given, not as kept, whichever of its two loops comes first: one that keeps what was made by hand, one that goes round', () => {
    for (const order of [
      ['loop', 'twin'],
      ['twin', 'loop'],
    ]) {
      openWithTwin()
      weighed(['loop'])
      choose('while', order)
      expect(run('tests').laps).toBe(3)
      expect(said()).toEqual(['The connector is a hand-off now: work comes round again when Tests ends as failed. Tests gives up after 3 laps. 1 connector keeps what was made of it by hand: only the word and the icon are laid there.'])
    }
    // A second shape whose loop keeps is the one shape that the count names.
    openWithTwin()
    weighed(['loop', 'again'])
    choose('while', ['loop', 'again', 'twin'])
    expect([run('tests').laps, run('merge').laps]).toEqual([3, 3])
    expect(said()).toEqual([`The connector is a hand-off now: work comes round again when Tests ends as failed. Tests gives up after 3 laps. 2 connectors keep ${KEEP}, and 1 shape that had no limit gives up after 3 laps.`])
  })

  it('with several loops the message says how many never go round: of loops that the choice lays a "When" on, and of hand-offs that stood already', () => {
    const HAND_OFFS = '2 connectors are hand-offs: work comes round again when their shape ends in a way that says no. A shape that had no limit gives up after 3 laps.'
    open({ outcomes: { passed: 1, failed: 0 } })
    byHand('failed')
    choose('while', ['loop', 'again'])
    // The count stands right after the sentence that counts those loops, before what is said of their shapes.
    expect(said()).toEqual([`${HAND_OFFS} 1 of these connectors never goes round: its shape never ends as it asks. 1 shape now ends as failed in 10% of its visits, taken from its other way to end.`])
    // Two hand-offs that stood already, on shapes of which one never ends so.
    open({ laps: 5 })
    store().updateNode('merge', { factory: { laps: 2, outcomes: { done: 1, failed: 0 } } })
    setRole(['loop', 'again'], 'flow')
    for (const id of ['loop', 'again']) askFor(readConnectors(doc(), [id])!, 'failed')
    choose('while', ['loop', 'again'])
    expect(said()).toEqual(['2 connectors are hand-offs already: only the word and the icon are laid there. 1 of these connectors never goes round: its shape never ends as it asks.'])
    // Both on a shape that never ends so.
    openWithTwin({ laps: 5, outcomes: { passed: 1, failed: 0 } })
    setRole(['loop', 'twin'], 'flow')
    for (const id of ['loop', 'twin']) askFor(readConnectors(doc(), [id])!, 'failed')
    choose('while', ['loop', 'twin'])
    expect(said()).toEqual(['2 connectors are hand-offs already: only the word and the icon are laid there. 2 of these connectors never go round: their shape never ends as they ask.'])
  })

  it('says how many loops never go round of the loops that the sentence before it counts: of one hand-off that stood already beside two that the choice made, "It never goes round"', () => {
    openWithTwin()
    store().updateNode('merge', { factory: { laps: 2, outcomes: { done: 1, failed: 0 } } })
    setRole(['again'], 'flow')
    askFor(readConnectors(doc(), ['again'])!, 'failed')
    choose('while', ['loop', 'twin', 'again'])
    expect(said()).toEqual([
      '2 connectors are hand-offs now: work comes round again when their shape ends in a way that says no. A shape that had no limit gives up after 3 laps. 1 connector is a hand-off already: only the word and the icon are laid there. It never goes round: its shape never ends as it asks.',
    ])
  })

  it('with several loops "go round in a run" is said only where each of them does: none of them never goes round, some, every one', () => {
    const WHEN = 'work comes round again when their shape ends in a way that says no. A shape that had no limit gives up after 3 laps.'
    /** Two hand-offs by hand that ask for nothing yet, on Tests and on Merge. */
    const twoByHand = (tests: Record<string, number>, merge: Record<string, number>): void => {
      open({ outcomes: tests })
      store().updateNode('merge', { factory: { outcomes: merge } })
      setRole(['loop', 'again'], 'flow')
      choose('while', ['loop', 'again'])
    }
    twoByHand({ passed: 0.5, failed: 0.5 }, { done: 0.8, failed: 0.2 })
    expect(said()).toEqual([`2 connectors go round in a run: ${WHEN}`])
    twoByHand({ passed: 0.5, failed: 0.5 }, { done: 1, failed: 0 })
    expect(said()).toEqual([`2 connectors are hand-offs: ${WHEN} 1 of these connectors never goes round: its shape never ends as it asks.`])
    twoByHand({ passed: 1, failed: 0 }, { done: 1, failed: 0 })
    expect(said()).toEqual([`2 connectors are hand-offs: ${WHEN} 2 of these connectors never go round: their shapes never end as they ask.`])
  })

  it('says "their shape" of several loops on one shape: where they leave "While", and where no run goes round them', () => {
    openWithTwin()
    choose('while', ['loop', 'twin'])
    choose(undefined, ['loop', 'twin'])
    expect(said()[1]).toBe('2 connectors are no hand-off any more: what "While" laid there is taken off. Their shape keeps its laps and ways to end.')
    openWithTwin()
    choose('while', ['loop', 'twin'])
    setWeight('loop', 4)
    setWeight('twin', 4)
    choose('recursive', ['loop', 'twin'])
    expect(said()[1]).toBe('2 connectors keep their hand-offs, which are not what "While" lays. Their shape keeps its laps.')
  })

  it('with several loops the message says that a "When" and a share which loops stored were taken off', () => {
    const LAID = '2 connectors are hand-offs now: work comes round again when their shape ends in a way that says no. A shape that had no limit gives up after 3 laps. 1 shape now ends as failed in 10% of its visits, taken from its other way to end.'
    open()
    store().updateEdge('loop', { factory: { on: 'passed', share: 4 } })
    store().updateEdge('again', { factory: { on: 'passed' } })
    choose('while', ['loop', 'again'])
    expect(said()).toEqual([`${LAID} The "When" of 2 connectors and the share of 1 connector are taken off.`])
    open()
    store().updateEdge('again', { factory: { on: 'passed' } })
    choose('while', ['loop', 'again'])
    expect(said()).toEqual([`${LAID} The "When" of 1 connector is taken off.`])
  })

  it('says of the laps of several shapes only what is so: where one of two has none, and where neither has any', () => {
    const STAY = '2 connectors keep their hand-offs, which are not what "While" lays.'
    const GO = '2 connectors are no hand-off any more: what "While" laid there is taken off.'
    for (const [without, stay, go] of [
      [['merge'], `${STAY} Their shapes keep the laps they have.`, `${GO} Their shapes keep the laps they have and their ways to end.`],
      [['merge', 'tests'], STAY, `${GO} Their shapes keep their ways to end.`],
    ] as Array<[ID[], string, string]>) {
      open()
      choose('while', ['loop', 'again'])
      setWeight('loop', 4)
      setWeight('again', 4)
      for (const id of without) store().updateNode(id, { factory: { laps: 0 } })
      choose('recursive', ['loop', 'again'])
      expect(said()[1]).toBe(stay)
      open()
      choose('while', ['loop', 'again'])
      for (const id of without) store().updateNode(id, { factory: { laps: 0 } })
      choose(undefined, ['loop', 'again'])
      expect(said()[1]).toBe(go)
    }
  })

  it('writes a thousand loops with the comma', () => {
    const many = drawing({ laps: 5 })
    const ids = Array.from({ length: 1000 }, (_, at) => `l${at}`)
    for (const id of ids) {
      const pulled = createEdge({ id, source: 'tests', target: 'tests' })
      many.edges[id] = { ...pulled, ...connectDefaults(many, pulled), factory: { role: 'flow', on: 'failed' } }
    }
    store().setDocument(many)
    useUI.setState({ appMode: 'factory', toasts: [] })
    choose('while', ids)
    expect(said()).toEqual(['1,000 connectors are hand-offs already: only the word and the icon are laid there.'])
  })

  it('takes one undo step for each choice here, and undo gives the drawing back to the letter', () => {
    const roads: Array<() => void> = [() => choose('while'), () => choose('while', ['loop', 'again']), () => (choose('while'), choose(undefined)), () => (byHand('failed', 4), choose('while'), choose('recursive'))]
    for (const road of roads) {
      open()
      const before = doc()
      road()
      while (steps() > 0) store().undo()
      expect(doc()).toEqual(before)
    }
  })
})
