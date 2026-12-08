import { describe, expect, it } from 'vitest'
import { flattenToRoot } from '../../model/diagrams'
import { scenariosOf } from '../../model/factory'
import type { RunTotals, WhatIf } from '../../model/types'
import { loadSample } from '../../samples'
import { readFactory, readRun, simulate } from '../engine'
import { factoryDoc, HOUR, scenario } from '../engine/testkit'
import { nothingMoreWords, pushSentence, verdict } from '../simulate'
import { constraintOf, sayConstraint } from '../waits'
import type { Constraint } from '../waits'
import { KINDS_OWN } from './plays'
import { proofAsks, shownBy } from './proof'
import { afterParts, cardSentence, isTrial, PLATE_TITLES, pushFactor, sayAfter, sayBefore, saySure, saySureNamed, shapeWords, THE_FIVE, TRIAL, trialAt } from './sentences'
import { bottleneckText } from './text'
import type { Tried } from './types'

/**
 * The view's own sentences (ai-factory-toc.md, T5.4, T5.5, T6.1 and T3.6), word for word. The totals are those of
 * a record of the product's engine with single numbers set, and the bottlenecks are written out by hand, as the
 * rule will name them: these tests are about what is SAID of a bottleneck and of what was tried, not about
 * finding it.
 *
 * What counts as more, the same or less is the one rule (`gained`, T5.4), as it stands in the tree: the sentences
 * are held to its answers.
 */

const doc = factoryDoc(
  [
    { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 600 },
    { id: 'agents', label: 'Coding agents', role: 'work', by: 'agent', workers: 6, takes: 600 },
    { id: 'reviewers', label: 'Reviewers', role: 'work', by: 'person', workers: 2, takes: 1200, hours: 'office' },
    { id: 'merge', label: 'Merge queue', role: 'work', by: 'system', workers: 1, takes: 60 },
    { id: 'documents', label: 'Wait for documents', role: 'work', by: 'system', takes: 60 },
    { id: 'reviewer', label: 'Reviewer', role: 'work', by: 'person', workers: 1, takes: 600 },
  ],
  [
    { id: 'a', from: 'tickets', to: 'agents' },
    { id: 'b', from: 'agents', to: 'reviewers' },
    { id: 'c', from: 'reviewers', to: 'merge' },
    { id: 'd', from: 'merge', to: 'documents' },
    { id: 'e', from: 'documents', to: 'reviewer' },
  ],
)
const graph = readFactory(doc)
const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 8 * HOUR } }))
const DAY = 86_400

/** The totals of that record with single numbers set. */
function totals(set: Partial<RunTotals>): RunTotals {
  return { ...run.totals, ...set }
}

/** A bottleneck at Reviewers, its hours first, with a second line at Coding agents: as the rule names it on the worked example. */
const AT_REVIEWERS: Constraint = {
  none: null,
  at: 'reviewers',
  seenAt: null,
  kind: 'hours',
  rule: false,
  limits: 'done',
  share: 0.8,
  closedShare: 0.72,
  also: null,
  second: 'agents',
  room: ['merge'],
  moment: 4 * HOUR,
  usual: false,
}
const TOO_FEW: Constraint = { ...AT_REVIEWERS, kind: 'tooFew', closedShare: 0 }
const AT_AGENTS: Constraint = { ...AT_REVIEWERS, at: 'agents', kind: 'tooFew', second: 'reviewers', closedShare: 0 }
/** A run that keeps up: no bottleneck, and most of the waiting is for Reviewer. */
const KEEPS_UP: Constraint = { ...AT_REVIEWERS, none: 'keepsUp', at: 'reviewer', kind: 'hours', limits: 'leadTime', second: null, room: [] }
const UNKNOWN: Constraint = { ...AT_REVIEWERS, none: 'unknown', at: null, kind: null, limits: 'leadTime', second: null, room: [] }

const AS_DRAWN = totals({ done: 108, cost: 639, bottleneck: 'reviewers', leadTime: { typical: 2.2 * DAY, slow: 4 * DAY } })

/** A row of what was tried, with the numbers of its run. */
function row(name: string, set: Partial<RunTotals>, more: Partial<Tried> = {}): Tried {
  return { whatIf: more.trial ? null : name, name, play: null, by: null, totals: totals({ ...AS_DRAWN, ...set }), constraint: null, before: null, trial: false, ...more }
}
const NO_WHAT_IF: Tried = { whatIf: null, name: 'No what-if', play: null, by: null, totals: AS_DRAWN, constraint: AT_REVIEWERS, before: null, trial: false }
const ALL_HOURS = row('Open when work is waiting', { done: 308, cost: 637.2 }, { play: 'allHours' })
const trial = (name: string, set: Partial<RunTotals>): Tried => row(name, set, { trial: true })

describe('where the bottleneck is with a what-if on the stage (T6.1, `sayAfter`)', () => {
  it('says, where more gets done, that it is still there, and its kind only when that is another now', () => {
    expect(sayAfter(TOO_FEW, AT_REVIEWERS, totals({ done: 308 }), AS_DRAWN, graph)).toBe('The bottleneck is still Reviewers: too few at once now.')
    expect(sayAfter(AT_REVIEWERS, AT_REVIEWERS, totals({ done: 149 }), AS_DRAWN, graph)).toBe('The bottleneck is still Reviewers.')
  })

  it('says, where more gets done, where it moved to and where it was', () => {
    expect(sayAfter(AT_AGENTS, AT_REVIEWERS, totals({ done: 433 }), AS_DRAWN, graph)).toBe('The bottleneck moved to Coding agents, was Reviewers.')
  })

  it('says that there is none any more, and that there was none before', () => {
    expect(sayAfter({ ...KEEPS_UP, at: null, kind: null }, AT_REVIEWERS, totals({ done: 704 }), AS_DRAWN, graph)).toBe('No bottleneck any more: it finishes what arrives.')
    expect(sayAfter({ ...TOO_FEW, at: 'reviewer' }, KEEPS_UP, totals({ done: 60 }), totals({ done: 40 }), graph)).toBe('There was no bottleneck before: now Reviewer holds the factory back.')
  })

  it('says, where the same gets done, Simulate’s own sentence and then where the line went', () => {
    const moved = sayAfter(AT_REVIEWERS, AT_REVIEWERS, totals({ done: 108, bottleneck: 'agents' }), AS_DRAWN, graph)
    expect(moved).toBe('Nothing more gets done: 108, was 108. The line moved to Coding agents.')
    // The first half is taken from Simulate's face, never written again.
    expect(moved.startsWith(`${nothingMoreWords(108, 108)} `)).toBe(true)
    expect(sayAfter(AT_REVIEWERS, AT_REVIEWERS, totals({ done: 108 }), AS_DRAWN, graph)).toBe('Nothing more gets done: 108, was 108. The bottleneck is still Reviewers.')
    // A hundredth more is the same by the one rule, and Simulate's sentence says it as it is.
    expect(sayAfter(AT_REVIEWERS, AT_REVIEWERS, totals({ done: 109 }), AS_DRAWN, graph)).toBe(`${nothingMoreWords(109, 108)} The bottleneck is still Reviewers.`)
  })

  it('says, where less gets done, so, and then where the line went', () => {
    expect(sayAfter(AT_REVIEWERS, AT_REVIEWERS, totals({ done: 97, bottleneck: 'agents' }), AS_DRAWN, graph)).toBe('Less gets done: 97, was 108. The line moved to Coding agents.')
    expect(sayAfter(AT_REVIEWERS, AT_REVIEWERS, totals({ done: 97 }), AS_DRAWN, graph)).toBe('Less gets done: 97, was 108. The bottleneck is still Reviewers.')
    expect(sayAfter(AT_AGENTS, AT_REVIEWERS, totals({ done: 97 }), AS_DRAWN, graph)).toBe('Less gets done: 97, was 108. The bottleneck moved to Coding agents, was Reviewers.')
    expect(sayAfter({ ...KEEPS_UP, at: null, kind: null }, AT_REVIEWERS, totals({ done: 97 }), AS_DRAWN, graph)).toBe('Less gets done: 97, was 108. No bottleneck any more: it finishes what arrives.')
  })

  it('ends the line’s sentence with its two counts when they are handed in', () => {
    const lines = { now: 548, was: 188 }
    expect(sayAfter(AT_REVIEWERS, AT_REVIEWERS, totals({ done: 97, bottleneck: 'agents' }), AS_DRAWN, graph, lines)).toBe('Less gets done: 97, was 108. The line moved to Coding agents: 548 in line, was 188.')
    expect(sayAfter(AT_REVIEWERS, AT_REVIEWERS, totals({ done: 108, bottleneck: 'agents' }), AS_DRAWN, graph, lines)).toBe('Nothing more gets done: 108, was 108. The line moved to Coding agents: 548 in line, was 188.')
    expect(sayAfter(AT_REVIEWERS, AT_REVIEWERS, totals({ done: 97, bottleneck: 'agents' }), AS_DRAWN, graph, { now: 1250, was: 0 })).toBe('Less gets done: 97, was 108. The line moved to Coding agents: 1,250 in line, was 0.')
    // Where no line moved, or more gets done, the counts are of nothing that is said.
    expect(sayAfter(AT_REVIEWERS, AT_REVIEWERS, totals({ done: 97 }), AS_DRAWN, graph, lines)).toBe('Less gets done: 97, was 108. The bottleneck is still Reviewers.')
    expect(sayAfter(TOO_FEW, AT_REVIEWERS, totals({ done: 308, bottleneck: 'agents' }), AS_DRAWN, graph, lines)).toBe('The bottleneck is still Reviewers: too few at once now.')
    expect(afterParts(AT_REVIEWERS, AT_REVIEWERS, totals({ done: 97, bottleneck: 'agents' }), AS_DRAWN, graph, lines).where).toBe('The line moved to Coding agents: 548 in line, was 188.')
  })

  it('never calls a line that moved a gain: where more gets done the line is not named', () => {
    expect(sayAfter(AT_REVIEWERS, AT_REVIEWERS, totals({ done: 308, bottleneck: 'agents' }), AS_DRAWN, graph)).toBe('The bottleneck is still Reviewers.')
  })

  it('says, where the run keeps up, where most of the waiting is now', () => {
    expect(sayAfter(KEEPS_UP, KEEPS_UP, totals({ done: 40 }), totals({ done: 40 }), graph)).toBe('Most of the waiting is still for Reviewer.')
    expect(sayAfter({ ...KEEPS_UP, at: 'documents', kind: 'onPurpose' }, KEEPS_UP, totals({ done: 40 }), totals({ done: 40 }), graph)).toBe('Most of the waiting is now for Wait for documents, was Reviewer.')
    expect(sayAfter(KEEPS_UP, { ...KEEPS_UP, at: null }, totals({ done: 40 }), totals({ done: 40 }), graph)).toBe('Most of the waiting is now for Reviewer.')
    expect(sayAfter({ ...KEEPS_UP, at: null }, KEEPS_UP, totals({ done: 40 }), totals({ done: 40 }), graph)).toBe('No wait is a tenth of the lead time any more.')
    expect(sayAfter({ ...KEEPS_UP, at: null }, { ...KEEPS_UP, at: null }, totals({ done: 40 }), totals({ done: 40 }), graph)).toBe('')
  })

  it('says nothing where either run names nothing', () => {
    expect(sayAfter(UNKNOWN, AT_REVIEWERS, totals({ done: 308 }), AS_DRAWN, graph)).toBe('')
    expect(sayAfter(AT_REVIEWERS, UNKNOWN, totals({ done: 308 }), AS_DRAWN, graph)).toBe('')
    expect(sayAfter({ ...UNKNOWN, none: 'lead' }, AT_REVIEWERS, totals({ done: 1 }), AS_DRAWN, graph)).toBe('')
    expect(sayAfter({ ...UNKNOWN, none: 'nothing' }, AT_REVIEWERS, totals({ done: 0 }), AS_DRAWN, graph)).toBe('')
  })

  it('is its two halves, a space between them', () => {
    const args = [AT_REVIEWERS, AT_REVIEWERS, totals({ done: 97, bottleneck: 'agents' }), AS_DRAWN, graph] as const
    // `line`: the shape the line moved to, where the second half says so, for a text that would count that line again.
    expect(afterParts(...args)).toEqual({ head: 'Less gets done: 97, was 108.', where: 'The line moved to Coding agents.', line: 'agents' })
    expect(sayAfter(...args)).toBe('Less gets done: 97, was 108. The line moved to Coding agents.')
    expect(afterParts(TOO_FEW, AT_REVIEWERS, totals({ done: 308 }), AS_DRAWN, graph)).toEqual({ head: '', where: 'The bottleneck is still Reviewers: too few at once now.', line: null })
  })

  it('never calls a rule that fails the work the bottleneck: only what got done is said (T6.1)', () => {
    // "A rule fails the work, it does not hold it": the budget, a cap on laps, a limit on a line, no way on.
    for (const kind of ['budget', 'laps', 'limit', 'noWayOn'] as const) {
      const rule: Constraint = { ...AT_REVIEWERS, at: 'documents', kind, rule: true, second: null }
      const few = totals({ done: 6, bottleneck: null })
      // A trial that gets nothing more done: Simulate's own sentence, and no "The bottleneck is still …".
      expect(sayAfter(rule, rule, few, few, graph)).toBe(nothingMoreWords(6, 6))
      expect(afterParts(rule, rule, few, few, graph)).toEqual({ head: nothingMoreWords(6, 6), where: '', line: null })
      // More gets done and the rule still fails the work: nothing here, so the rule's own sentence stands on the card.
      expect(sayAfter(rule, rule, totals({ done: 20 }), few, graph)).toBe('')
      // Against a run with a bottleneck, and against one that kept up: the rule is not said to have moved, nor to hold the factory back.
      expect(sayAfter(rule, AT_REVIEWERS, totals({ done: 308 }), AS_DRAWN, graph)).toBe('')
      expect(sayAfter(AT_REVIEWERS, rule, totals({ done: 308 }), AS_DRAWN, graph)).toBe('')
      expect(sayAfter(rule, KEEPS_UP, totals({ done: 6 }), AS_DRAWN, graph)).toBe('')
      expect(sayAfter(KEEPS_UP, rule, totals({ done: 308 }), AS_DRAWN, graph)).toBe('')
    }
  })
})

describe('how sure the bottleneck is (T5.5, `saySure`)', () => {
  it('says "Not tried yet." until a trial of it stands beside the run with no what-if', () => {
    expect(saySure(AT_REVIEWERS, [], graph)).toBe('Not tried yet.')
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF], graph)).toBe('Not tried yet.')
    // A what-if of another thing to try, and a trial at another shape, are no trial of the bottleneck.
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, row('Two agents at once', { done: 97 }, { play: 'startLess' }), trial('Trial: Coding agents 7 at once', { done: 107 })], graph)).toBe('Not tried yet.')
    // Nor is a row with no numbers, or a row of a round before.
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, { ...ALL_HOURS, totals: null }, { ...ALL_HOURS, before: 'Before, as drawn:' }], graph)).toBe('Not tried yet.')
    // And with no run to compare with there is no "was".
    expect(saySure(AT_REVIEWERS, [ALL_HOURS], graph)).toBe('Not tried yet.')
  })

  it('reads one more at once at the bottleneck itself as a trial of it, whatever its own lever is (T5.5, trial 2)', () => {
    // The what-if a Try of "One more at once" makes, and the line an agent copies: named after its thing to try.
    const oneMore = row('One more at once', { done: 149, cost: 642.6 }, { play: 'oneMore', at: 'reviewers' })
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, oneMore], graph)).toBe('Tried: one more at once here gets 149 done, was 108.')
    // With the lever's what-if beside it, each a Try of its own and no "Prove it": T5.5's sentence.
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, oneMore, ALL_HOURS], graph)).toBe('Tried: works all hours gets 308 done, one more at once here 149, was 108. The hours first.')
    // The trial of "Prove it" there is read before the what-if: nobody changed its number afterwards.
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, ALL_HOURS, { ...oneMore, totals: totals({ ...AS_DRAWN, done: 190 }) }, trial('Trial: Reviewers 3 at once', { done: 149 })], graph)).toBe(
      'Tried: works all hours gets 308 done, one more at once here 149, was 108. The hours first.',
    )
    // One that changed another shape is no trial of this bottleneck; nor is a what-if under "One more at once" that
    // is called otherwise, where the bottleneck's own lever is another (T8.1's own example: "Not tried yet." beside "Six reviewers").
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, { ...oneMore, at: 'agents' }], graph)).toBe('Not tried yet.')
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, row('Six reviewers', { done: 318 }, { play: 'oneMore', at: 'reviewers' })], graph)).toBe('Not tried yet.')
  })

  it('says one more at once of a bottleneck whose kind has a lever that does not apply, where the run keeps up too', () => {
    // Its hours, and open all hours as drawn (closed by a change for a while): the first trial of "Prove it" is the what-if of "One more at once".
    expect(proofAsks(KEEPS_UP, graph, scenario(), null)[0]).toMatchObject({ name: 'One more at once', play: 'oneMore', at: 'reviewer' })
    const oneMore = row('One more at once', { leadTime: { typical: 1.2 * DAY, slow: 2 * DAY } }, { play: 'oneMore', at: 'reviewer' })
    expect(saySure(KEEPS_UP, [NO_WHAT_IF, oneMore], graph)).toBe('Tried: one more at once at Reviewer takes 1 day off the lead time: 1.2 days, was 2.2 days.')
    expect(saySure(KEEPS_UP, [NO_WHAT_IF, oneMore, trial('Trial: Coding agents 7 at once', {})], graph)).toBe(
      'Tried: one more at once at Reviewer takes 1 day off the lead time: 1.2 days, was 2.2 days. Tried: nothing else in the drawing shortens it.',
    )
  })

  it('stays "Not tried yet." where trials stand at other shapes alone', () => {
    // A trial elsewhere is no trial of the bottleneck. Where it has neither a lever nor a number of its own to raise
    // (a budget, a batch), "Prove it" asks no trial at all, and rows of other shapes say nothing of it.
    // (Without the scenario nobody can say that no trial is asked: the next test has it in hand.)
    const budget: Constraint = { ...AT_REVIEWERS, at: 'documents', kind: 'budget', rule: true, second: null }
    const held: Constraint = { ...KEEPS_UP, at: 'documents', kind: 'onPurpose', rule: true }
    for (const c of [budget, held]) {
      expect(proofAsks(c, graph, scenario(), null)).toEqual([])
      expect(saySure(c, [NO_WHAT_IF], graph)).toBe('Not tried yet.')
      expect(saySure(c, [NO_WHAT_IF, trial('Trial: Reviewer 2 at once', { done: 149 }), trial('Trial: Coding agents 7 at once', { done: 107 })], graph)).toBe('Not tried yet.')
    }
  })

  it('says "Not tried yet." only of what can be tried, with the scenario in hand', () => {
    const budget: Constraint = { ...AT_REVIEWERS, at: 'documents', kind: 'budget', rule: true, second: null }
    const held: Constraint = { ...KEEPS_UP, at: 'documents', kind: 'onPurpose', rule: true }
    const ground = scenario()
    for (const c of [budget, held]) expect(proofAsks(c, graph, ground, null)).toEqual([])
    // A budget has a thing to try of its own, by the playbook's one table: "Not tried yet." until its what-if has a row.
    expect(KINDS_OWN.budget).toEqual(['budget'])
    expect(saySure(budget, [NO_WHAT_IF], graph, ground)).toBe('Not tried yet.')
    expect(saySure(budget, [NO_WHAT_IF, trial('Trial: Reviewer 2 at once', { done: 149 })], graph, ground)).toBe('Not tried yet.')
    // Then what that came to, by its name, wherever its change is made (a cheaper way is made at the shape that spends most).
    const was: Tried = { ...NO_WHAT_IF, totals: totals({ ...AS_DRAWN, done: 6 }) }
    const bigger = row('A bigger budget, or a cheaper way', { done: 13 }, { play: 'budget', at: 'documents' })
    expect(saySure(budget, [was, bigger], graph, ground)).toBe('Tried: "A bigger budget, or a cheaper way" gets 13 done, was 6.')
    expect(saySure(budget, [was, { ...bigger, at: 'agents' }], graph, ground)).toBe('Tried: "A bigger budget, or a cheaper way" gets 13 done, was 6.')
    expect(saySureNamed(budget, [was, bigger], graph, ground)).toBe('Tried: "A bigger budget, or a cheaper way" gets 13 done, was 6.')
    // It is no trial of a bottleneck of another kind, of which "Prove it" has a trial to make.
    expect(saySure(TOO_FEW, [NO_WHAT_IF, { ...bigger, at: 'agents' }], graph, ground)).toBe('Not tried yet.')
    // A kind with no thing of its own (work held on purpose with no timer to shorten: the rest of a batch) has
    // nothing that can be tried: nothing is said of how sure, only what it is read from.
    expect(saySure(held, [NO_WHAT_IF], graph, ground)).toBe('')
    expect(saySure(held, [], graph, ground)).toBe('')
    expect(saySure({ ...held, usual: true }, [NO_WHAT_IF], graph, ground)).toBe("Read from usual numbers: nobody set Wait for documents' at once, takes or hours.")
    // Whether a trial can be made is known with the scenario alone: without it, as before.
    expect(saySure(held, [NO_WHAT_IF], graph)).toBe('Not tried yet.')
    expect(saySure(budget, [was, bigger], graph)).toBe('Not tried yet.')
  })

  it('reads a what-if that raises only the budget at the bottleneck as its kind’s own thing to try, whatever it is called (T5.4)', () => {
    const budget: Constraint = { ...AT_REVIEWERS, at: 'documents', kind: 'budget', rule: true, second: null }
    const at = { node: 'documents' }
    // As Simulate's form makes it: the change of "Try: twice the budget", its own name and no `play`.
    const twice = { id: 'w-twice', name: 'Budget: may spend $12 in a run', changes: [{ target: at, set: { budget: 12 } }] }
    const less = { id: 'w-less', name: 'Half the budget', changes: [{ target: at, set: { budget: 3 } }] }
    const aWhile = { id: 'w-while', name: 'Twice the budget on Tuesday', changes: [{ target: at, set: { budget: 12 }, from: DAY, until: 2 * DAY }] }
    const both = { id: 'w-both', name: 'Twice the budget, faster', changes: [{ target: at, set: { budget: 12, takes: 30 } }] }
    const there = { id: 'w-there', name: 'A budget for the agents', changes: [{ target: { node: 'agents' }, set: { budget: 12 } }] }
    const own = { id: 'w-own', name: 'A bigger budget, or a cheaper way', play: 'budget', changes: [{ target: at, set: { budget: 12 } }] }
    const ground = scenario({ changes: [{ target: at, set: { budget: 6 } }], whatIfs: [twice, less, aWhile, both, there, own] })
    expect(proofAsks(budget, graph, ground, null)).toEqual([])
    const was: Tried = { ...NO_WHAT_IF, totals: totals({ ...AS_DRAWN, done: 6 }) }
    const of = (whatIf: { id: string; name: string }, done: number, where = 'documents'): Tried => row(whatIf.name, { done }, { whatIf: whatIf.id, at: where })
    // Said by its own name, as the tab's row of "A bigger budget, or a cheaper way" names it beside its numbers.
    expect(saySure(budget, [was, of(twice, 13)], graph, ground)).toBe('Tried: "Budget: may spend $12 in a run" gets 13 done, was 6.')
    expect(saySureNamed(budget, [was, of(twice, 13)], graph, ground)).toBe('Tried: "Budget: may spend $12 in a run" gets 13 done, was 6.')
    // The what-if that stands under the thing to try comes before it, wherever it is among the rows: as on the tab's row.
    const ownRow = row(own.name, { done: 14 }, { whatIf: own.id, play: 'budget', at: 'documents' })
    for (const rows of [
      [was, ownRow, of(twice, 13)],
      [was, of(twice, 13), ownRow],
    ])
      expect(saySure(budget, rows, graph, ground)).toBe('Tried: "A bigger budget, or a cheaper way" gets 14 done, was 6.')
    // A smaller budget, more than that one number, a budget at another shape: no trial of it.
    for (const other of [of(less, 3), of(both, 13), of(there, 6, 'agents')]) expect(saySure(budget, [was, other], graph, ground)).toBe('Not tried yet.')
    // A "from" or an "until" on a what-if's change counts for nothing: its changes hold for the whole run (the engine's R16).
    expect(saySure(budget, [was, of(aWhile, 13)], graph, ground)).toBe('Tried: "Twice the budget on Tuesday" gets 13 done, was 6.')
    // Of a bottleneck "Prove it" has a trial for it is no trial, and without the scenario its change cannot be read.
    const reviewers = { id: 'w-reviewers', name: 'Twice the budget of the reviewers', changes: [{ target: { node: 'reviewers' }, set: { budget: 12 } }] }
    const withBoth = scenario({ changes: [{ target: { node: 'reviewers' }, set: { budget: 6 } }], whatIfs: [reviewers] })
    expect(proofAsks(TOO_FEW, graph, withBoth, null)).not.toEqual([])
    expect(saySure(TOO_FEW, [NO_WHAT_IF, of(reviewers, 120, 'reviewers')], graph, withBoth)).toBe('Not tried yet.')
    expect(saySure(budget, [was, of(twice, 13)], graph)).toBe('Not tried yet.')
  })

  it('says the own lever of the second of two waits after the first’s, in the same form (T5.5’s last sentence)', () => {
    // Two waits of about one size on a run that keeps up: held on purpose at Wait for documents, and Reviewer's hours.
    const two: Constraint = { ...KEEPS_UP, at: 'documents', kind: 'onPurpose', rule: true, also: { at: 'reviewer', kind: 'hours', share: 0.45 } }
    const sooner = row('Ask for it sooner', { leadTime: { typical: 1.3 * DAY, slow: 2 * DAY } }, { play: 'sooner', at: 'documents' })
    const open = row('Open when work is waiting', { leadTime: { typical: 1.2 * DAY, slow: 2 * DAY } }, { play: 'allHours', at: 'reviewer' })
    const first = 'Tried: the timer at an hour at Wait for documents takes 22 h off the lead time: 1.3 days, was 2.2 days.'
    expect(saySure(two, [NO_WHAT_IF, sooner], graph)).toBe(first)
    expect(saySure(two, [NO_WHAT_IF, sooner, open], graph)).toBe(`${first} Tried: works all hours at Reviewer takes 1 day off the lead time: 1.2 days, was 2.2 days.`)
    // One that gained nothing is said so, and what it is read from still comes last.
    expect(saySure({ ...two, usual: true }, [NO_WHAT_IF, sooner, { ...open, totals: NO_WHAT_IF.totals }], graph)).toBe(
      `${first} Tried: works all hours at Reviewer leaves the lead time as it was: 2.2 days. Read from usual numbers: nobody set Wait for documents' at once, takes or hours.`,
    )
    // Only the second wait's own lever at its own shape: not a what-if called otherwise there, not that thing to try at another shape, not without a second wait.
    expect(saySure(two, [NO_WHAT_IF, sooner, row('A second reviewer', { leadTime: { typical: 1.3 * DAY, slow: 2 * DAY } }, { play: 'oneMore', at: 'reviewer' })], graph)).toBe(first)
    expect(saySure(two, [NO_WHAT_IF, sooner, { ...open, at: 'agents' }], graph)).toBe(first)
    expect(saySure({ ...two, also: null }, [NO_WHAT_IF, sooner, open], graph)).toBe(first)
    // Alone it is no trial of the bottleneck: the first wait's lever is still to be tried.
    expect(saySure(two, [NO_WHAT_IF, open], graph)).toBe('Not tried yet.')
  })

  it('reads a what-if that sets only more at once at the bottleneck as a trial of more at once there, said with its number', () => {
    const six = { id: 'w-six', name: 'Six reviewers', play: 'oneMore', changes: [{ target: { node: 'reviewers' }, set: { workers: 6 } }] }
    const fewer = { id: 'w-one', name: 'One reviewer', changes: [{ target: { node: 'reviewers' }, set: { workers: 1 } }] }
    const both = { id: 'w-both', name: 'Six reviewers, faster', changes: [{ target: { node: 'reviewers' }, set: { workers: 6, takes: 600 } }] }
    const there = { id: 'w-agents', name: 'Eight agents', changes: [{ target: { node: 'agents' }, set: { workers: 8 } }] }
    const ground = scenario({ whatIfs: [six, fewer, both, there] })
    const sixRow = row(six.name, { done: 318 }, { whatIf: six.id, play: 'oneMore', at: 'reviewers' })
    // Its own lever is its hours, and the example's own "Six reviewers" stands under "One more at once": 6 at once, drawn 2.
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, sixRow], graph, ground)).toBe('Tried: 6 at once here gets 318 done, was 108.')
    expect(saySureNamed(AT_REVIEWERS, [NO_WHAT_IF, sixRow], graph, ground)).toBe('Tried: 6 at once at Reviewers gets 318 done, was 108.')
    // Fewer at once, more than that one number, or more at another shape: no trial of this bottleneck.
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, row(fewer.name, { done: 60 }, { whatIf: fewer.id, at: 'reviewers' })], graph, ground)).toBe('Not tried yet.')
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, row(both.name, { done: 330 }, { whatIf: both.id, at: 'reviewers' })], graph, ground)).toBe('Not tried yet.')
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, row(there.name, { done: 107 }, { whatIf: there.id, at: 'agents' })], graph, ground)).toBe('Not tried yet.')
    // A "from" or an "until" on a what-if's change counts for nothing: a what-if's changes hold for the whole run and
    // the engine does not read them there (its R16), so the run was made with eight at once from its first second.
    for (const span of [{ from: DAY, until: 2 * DAY }, { from: DAY }, { until: DAY }]) {
      const aWhile = { id: 'w-while', name: 'Eight reviewers on Tuesday', changes: [{ target: { node: 'reviewers' }, set: { workers: 8 }, ...span }] }
      expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, row(aWhile.name, { done: 380 }, { whatIf: aWhile.id, at: 'reviewers' })], graph, scenario({ whatIfs: [aWhile] }))).toBe('Tried: 8 at once here gets 380 done, was 108.')
    }
    // Beside the lever's what-if it is said after it, with its number, and nothing is ranked: 6 at once is not one more.
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, ALL_HOURS, sixRow], graph, ground)).toBe('Tried: works all hours gets 308 done, 6 at once here 318, was 108.')
    expect(saySureNamed(AT_REVIEWERS, [NO_WHAT_IF, ALL_HOURS, sixRow], graph, ground)).toBe('Tried: works all hours at Reviewers gets 308 done, 6 at once there 318, was 108.')
    const asDrawn = NO_WHAT_IF.totals
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, { ...ALL_HOURS, totals: asDrawn }, sixRow], graph, ground)).toBe('Tried: works all hours gets 108 done, 6 at once here 318, was 108.')
    // What ranks nothing still stands: the lever gained and 6 at once did not; neither did.
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, ALL_HOURS, { ...sixRow, totals: asDrawn }], graph, ground)).toBe('Tried: works all hours gets 308 done, 6 at once here 108, was 108. A rule, not a shortage.')
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, { ...ALL_HOURS, totals: asDrawn }, { ...sixRow, totals: asDrawn }], graph, ground)).toBe('Tried: works all hours gets 108 done, 6 at once here 108, was 108. Neither gets more done.')
    // The trial of one more at once here comes before it, as "Prove it" leaves the rows.
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, ALL_HOURS, sixRow, trial('Trial: Reviewers 3 at once', { done: 149 })], graph, ground)).toBe('Tried: works all hours gets 308 done, one more at once here 149, was 108. The hours first.')
    // Where the bottleneck's own lever is one more at once, the what-if that stands under it by another name is said
    // by its number as one that stands under nothing is: one change, one way. One that changes more keeps its name.
    const plain = { id: 'w-plain', name: 'Reviewers: 6 at once', changes: six.changes }
    expect(saySure(TOO_FEW, [NO_WHAT_IF, sixRow], graph, ground)).toBe('Tried: 6 at once here gets 318 done, was 108.')
    expect(saySure(TOO_FEW, [NO_WHAT_IF, row(plain.name, { done: 318 }, { whatIf: plain.id, at: 'reviewers' })], graph, scenario({ whatIfs: [plain] }))).toBe('Tried: 6 at once here gets 318 done, was 108.')
    expect(saySure(TOO_FEW, [NO_WHAT_IF, row(both.name, { done: 330 }, { whatIf: both.id, play: 'oneMore', at: 'reviewers' })], graph, ground)).toBe('Tried: "Six reviewers, faster" gets 330 done, was 108.')
    // Where the run keeps up, in lead time.
    const two = { id: 'w-two', name: 'A second reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 3 } }] }
    expect(saySure(KEEPS_UP, [NO_WHAT_IF, row(two.name, { leadTime: { typical: 1.2 * DAY, slow: 2 * DAY } }, { whatIf: two.id, at: 'reviewer' })], graph, scenario({ whatIfs: [two] }))).toBe(
      'Tried: 3 at once at Reviewer takes 1 day off the lead time: 1.2 days, was 2.2 days.',
    )
    // Without the scenario its change cannot be read: as before.
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, sixRow], graph)).toBe('Not tried yet.')
  })

  it('reads a what-if that holds exactly the changes of a trial as that trial, with the scenario in hand (T5.4)', () => {
    // Simulate's own "Try: works all hours" makes a what-if with the lever's change, its own name and no `play`.
    const allHours = { id: 'w-hours', name: 'Reviewers: works all hours', changes: [{ target: { node: 'reviewers' }, set: { hours: 'always' as const } }] }
    const third = { id: 'w-third', name: 'A third reviewer', changes: [{ target: { node: 'reviewers' }, set: { workers: 3 } }] }
    const six = { id: 'w-six', name: 'Six reviewers', play: 'oneMore', changes: [{ target: { node: 'reviewers' }, set: { workers: 6 } }] }
    const ground = scenario({ whatIfs: [allHours, third, six] })
    expect(proofAsks(AT_REVIEWERS, graph, ground, null).slice(0, 2).map((ask) => ask.changes)).toEqual([allHours.changes, third.changes])
    const rows = [
      NO_WHAT_IF,
      row(allHours.name, { done: 308, cost: 637.2 }, { whatIf: allHours.id, at: 'reviewers' }),
      row(third.name, { done: 149, cost: 642.6 }, { whatIf: third.id, at: 'reviewers' }),
      row(six.name, { done: 318 }, { whatIf: six.id, play: 'oneMore', at: 'reviewers' }),
    ]
    expect(saySure(AT_REVIEWERS, rows, graph, ground)).toBe('Tried: works all hours gets 308 done, one more at once here 149, was 108. The hours first.')
    // Without the scenario a what-if is known by its `play` alone: neither is a trial of it.
    expect(saySure(AT_REVIEWERS, rows, graph)).toBe('Not tried yet.')
    // Where the lever is one more at once, the what-if that holds exactly one more is read before one that is called otherwise.
    expect(saySure(TOO_FEW, rows, graph, ground)).toBe('Tried: one more at once here gets 149 done, was 108.')
    expect(saySure(TOO_FEW, rows, graph)).toBe('Tried: "Six reviewers" gets 318 done, was 108.')
  })

  it('says how many more a trial added, with the scenario it was tried on in hand (T5.5: a tenth more from twenty up)', () => {
    // A hundred at once at Reviewer and thirty coding agents by the scenario's own changes: the trials add ten and three.
    const ground = scenario({
      changes: [
        { target: { node: 'reviewer' }, set: { workers: 100 } },
        { target: { node: 'agents' }, set: { workers: 30 } },
      ],
    })
    expect(proofAsks(KEEPS_UP, graph, ground, null)[0].changes).toEqual([{ target: { node: 'reviewer' }, set: { workers: 110 } }])
    const oneMore = row('One more at once', { leadTime: { typical: 1.2 * DAY, slow: 2 * DAY } }, { play: 'oneMore', at: 'reviewer' })
    expect(saySure(KEEPS_UP, [NO_WHAT_IF, oneMore], graph, ground)).toBe('Tried: 10 more at once at Reviewer takes 1 day off the lead time: 1.2 days, was 2.2 days.')
    // Without the scenario the trial is said as one more at once, as it always was.
    expect(saySure(KEEPS_UP, [NO_WHAT_IF, oneMore], graph)).toBe('Tried: one more at once at Reviewer takes 1 day off the lead time: 1.2 days, was 2.2 days.')
    // The second line's trial says its own count; the bottleneck's is one more, two reviewers being in force.
    const here = trial('Trial: Reviewers 3 at once', { done: 149, cost: 642.6 })
    const second = trial('Trial: Coding agents 33 at once', { done: 107, cost: 747.9 })
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, ALL_HOURS, here, second], graph, ground)).toBe(
      'Tried: works all hours gets 308 done, one more at once here 149, was 108. The hours first. 3 more at once at Coding agents gets 107 and costs $108.90 more.',
    )
  })

  it('form 1: the lever and one more here, and which comes first', () => {
    const here = trial('Trial: Reviewers 3 at once', { done: 149, cost: 642.6 })
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, ALL_HOURS, here], graph)).toBe('Tried: works all hours gets 308 done, one more at once here 149, was 108. The hours first.')
  })

  it('form 1, when one more here gained nothing: a rule, not a shortage', () => {
    const here = trial('Trial: Reviewers 3 at once', { done: 108 })
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, ALL_HOURS, here], graph)).toBe('Tried: works all hours gets 308 done, one more at once here 108, was 108. A rule, not a shortage.')
  })

  it('form 1, the other ways round: one more first, and neither', () => {
    const here = trial('Trial: Reviewers 3 at once', { done: 400 })
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, ALL_HOURS, here], graph)).toBe('Tried: works all hours gets 308 done, one more at once here 400, was 108. One more at once first.')
    const flat = row('Open when work is waiting', { done: 108 }, { play: 'allHours' })
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, flat, here], graph)).toBe('Tried: works all hours gets 108 done, one more at once here 400, was 108. One more at once first.')
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, flat, trial('Trial: Reviewers 3 at once', { done: 108 })], graph)).toBe('Tried: works all hours gets 108 done, one more at once here 108, was 108. Neither gets more done.')
  })

  it('form 2: with the second line, what one more there gets and what it costs more', () => {
    const here = trial('Trial: Reviewers 3 at once', { done: 149, cost: 642.6 })
    const second = trial('Trial: Coding agents 7 at once', { done: 107, cost: 747.9 })
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, ALL_HOURS, here, second], graph)).toBe(
      'Tried: works all hours gets 308 done, one more at once here 149, was 108. The hours first. One more at once at Coding agents gets 107 and costs $108.90 more.',
    )
    // What costs the same has no sum to say, and what costs less says so.
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, ALL_HOURS, trial('Trial: Coding agents 7 at once', { done: 107 })], graph)).toBe(
      'Tried: works all hours gets 308 done, was 108. One more at once at Coding agents gets 107.',
    )
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, ALL_HOURS, trial('Trial: Coding agents 7 at once', { done: 107, cost: 600 })], graph)).toBe(
      'Tried: works all hours gets 308 done, was 108. One more at once at Coding agents gets 107 and costs $39 less.',
    )
  })

  it('form 3: one more at once gets more done elsewhere and not here: look there first', () => {
    const here = trial('Trial: Reviewers 3 at once', { done: 108 })
    const there = trial('Trial: Coding agents 7 at once', { done: 149 })
    expect(saySure(TOO_FEW, [NO_WHAT_IF, here, there], graph)).toBe('Tried: one more at once gets more done at Coding agents (149, was 108) than here (108). Look there first.')
  })

  it('form 4: both gain, the bottleneck first and neither ranked', () => {
    const base: Tried = { ...NO_WHAT_IF, totals: totals({ ...AS_DRAWN, done: 433 }) }
    const here = trial('Trial: Reviewers 3 at once', { done: 480 })
    const there = trial('Trial: Coding agents 7 at once', { done: 498 })
    expect(saySure(TOO_FEW, [base, here, there], graph)).toBe('Tried: one more at once gets more done at both: Reviewers 480, Coding agents 498, was 433. Each holds back its own way through.')
  })

  it('form 5: where the run keeps up, in lead time', () => {
    const base: Tried = { ...NO_WHAT_IF, constraint: KEEPS_UP }
    const faster = row('Open when work is waiting', { leadTime: { typical: 1.2 * DAY, slow: 3 * DAY } }, { play: 'allHours' })
    expect(saySure(KEEPS_UP, [base, faster], graph)).toBe('Tried: works all hours at Reviewer takes 1 day off the lead time: 1.2 days, was 2.2 days.')
    const same = row('Open when work is waiting', {}, { play: 'allHours' })
    expect(saySure(KEEPS_UP, [base, same], graph)).toBe('Tried: works all hours at Reviewer leaves the lead time as it was: 2.2 days.')
    const slower = row('Open when work is waiting', { leadTime: { typical: 2.7 * DAY, slow: 5 * DAY } }, { play: 'allHours' })
    expect(saySure(KEEPS_UP, [base, slower], graph)).toBe('Tried: works all hours at Reviewer adds 12 h to the lead time: 2.7 days, was 2.2 days.')
  })

  it('says that nothing else in the drawing shortens it only after the other trials shortened nothing', () => {
    const onPurpose: Constraint = { ...KEEPS_UP, at: 'documents', kind: 'onPurpose', rule: true }
    const base: Tried = { ...NO_WHAT_IF, constraint: onPurpose }
    const sooner = row('Ask for it sooner', { leadTime: { typical: 1.2 * DAY, slow: 3 * DAY } }, { play: 'sooner' })
    expect(saySure(onPurpose, [base, sooner], graph)).toBe('Tried: the timer at an hour at Wait for documents takes 1 day off the lead time: 1.2 days, was 2.2 days.')
    expect(saySure(onPurpose, [base, sooner, trial('Trial: Reviewer 2 at once', {}), trial('Trial: Merge queue 2 at once', {})], graph)).toBe(
      'Tried: the timer at an hour at Wait for documents takes 1 day off the lead time: 1.2 days, was 2.2 days. Tried: nothing else in the drawing shortens it.',
    )
    // One of them shortened it: that is not said.
    expect(saySure(onPurpose, [base, sooner, trial('Trial: Reviewer 2 at once', { leadTime: { typical: 1.1 * DAY, slow: 3 * DAY } })], graph)).toBe(
      'Tried: the timer at an hour at Wait for documents takes 1 day off the lead time: 1.2 days, was 2.2 days.',
    )
  })

  it('does not say that nothing else shortens it when a what-if at another shape did, marked as a trial or not (T4.2)', () => {
    const onPurpose: Constraint = { ...KEEPS_UP, at: 'documents', kind: 'onPurpose', rule: true }
    const base: Tried = { ...NO_WHAT_IF, constraint: onPurpose }
    const sooner = row('Ask for it sooner', { leadTime: { typical: 1.2 * DAY, slow: 3 * DAY } }, { play: 'sooner', at: 'documents' })
    const nothing = trial('Trial: Merge queue 2 at once', {})
    const main = 'Tried: the timer at an hour at Wait for documents takes 1 day off the lead time: 1.2 days, was 2.2 days.'
    // "Prove it" in the browser tries with a what-if the scenario already has where it holds exactly the trial's
    // change (the reference's own "A second reviewer"): its row is a what-if's, at another shape, and it shortened it.
    const second = row('A second reviewer', { leadTime: { typical: 1.1 * DAY, slow: 3 * DAY } }, { play: 'oneMore', at: 'reviewer' })
    expect(saySure(onPurpose, [base, sooner, second, nothing], graph)).toBe(main)
    // One that shortened nothing leaves the sentence standing, after the trial elsewhere.
    const flat = row('A second reviewer', {}, { play: 'oneMore', at: 'reviewer' })
    expect(saySure(onPurpose, [base, sooner, flat, nothing], graph)).toBe(`${main} Tried: nothing else in the drawing shortens it.`)
    // A what-if that changes several shapes and shortened it stands against the sentence too.
    const wide = row('No human review', { leadTime: { typical: 1 * DAY, slow: 2 * DAY } }, { play: 'takeOut' })
    expect(saySure(onPurpose, [base, sooner, wide, nothing], graph)).toBe(main)
    // Another what-if of the bottleneck's own lever at the bottleneck is nothing ELSE in the drawing.
    const sooner2 = row('Clients upload within two hours', { leadTime: { typical: 1.3 * DAY, slow: 3 * DAY } }, { play: 'sooner', at: 'documents' })
    expect(saySure(onPurpose, [base, sooner2, sooner, nothing], graph)).toBe(`${main} Tried: nothing else in the drawing shortens it.`)
    // And a what-if elsewhere alone is no trial: the sentence is not said from it.
    expect(saySure(onPurpose, [base, sooner, flat], graph)).toBe(main)
  })

  it('names the bottleneck where "here" would have nothing to point at (`saySureNamed`)', () => {
    const here = trial('Trial: Reviewers 3 at once', { done: 149, cost: 642.6 })
    const second = trial('Trial: Coding agents 7 at once', { done: 107, cost: 747.9 })
    expect(saySureNamed(AT_REVIEWERS, [NO_WHAT_IF, ALL_HOURS, here, second], graph)).toBe(
      'Tried: works all hours at Reviewers gets 308 done, one more at once there 149, was 108. The hours first. One more at once at Coding agents gets 107 and costs $108.90 more.',
    )
    expect(saySureNamed(AT_REVIEWERS, [NO_WHAT_IF, here], graph)).toBe('Tried: one more at once at Reviewers gets 149 done, was 108.')
    // A what-if said by its own name names no shape: the trial after it does.
    const six = row('Six reviewers', { done: 318 }, { play: 'allHours' })
    expect(saySureNamed(AT_REVIEWERS, [NO_WHAT_IF, six, here], graph)).toBe('Tried: "Six reviewers" gets 318 done, one more at once at Reviewers 149, was 108. The hours first.')
    const there = trial('Trial: Coding agents 7 at once', { done: 149 })
    expect(saySureNamed(TOO_FEW, [NO_WHAT_IF, trial('Trial: Reviewers 3 at once', { done: 108 }), there], graph)).toBe(
      'Tried: one more at once gets more done at Coding agents (149, was 108) than at Reviewers (108). Look there first.',
    )
    // Where nothing was tried, and where the shape is named already, it says what `saySure` says.
    expect(saySureNamed(AT_REVIEWERS, [NO_WHAT_IF], graph)).toBe('Not tried yet.')
    const faster = row('Open when work is waiting', { leadTime: { typical: 1.2 * DAY, slow: 3 * DAY } }, { play: 'allHours' })
    expect(saySureNamed(KEEPS_UP, [{ ...NO_WHAT_IF, constraint: KEEPS_UP }, faster], graph)).toBe(saySure(KEEPS_UP, [{ ...NO_WHAT_IF, constraint: KEEPS_UP }, faster], graph))
  })

  it('takes one more at once as the lever where the bottleneck is too few at once', () => {
    const own = row('One more at once', { done: 354 }, { play: 'oneMore' })
    expect(saySure(TOO_FEW, [NO_WHAT_IF, own], graph)).toBe('Tried: one more at once here gets 354 done, was 108.')
    expect(saySure(TOO_FEW, [NO_WHAT_IF, trial('Trial: Reviewers 3 at once', { done: 149 })], graph)).toBe('Tried: one more at once here gets 149 done, was 108.')
    // The other levers, each in the words of its button.
    const letGo = row('Free its place while it waits', { done: 200 }, { play: 'letGo' })
    expect(saySure({ ...AT_REVIEWERS, kind: 'keepsPlace' }, [NO_WHAT_IF, letGo, trial('Trial: Reviewers 3 at once', { done: 150 })], graph)).toBe(
      'Tried: frees its place while it waits gets 200 done, one more at once here 150, was 108. Freeing its place first.',
    )
  })

  it('says a what-if that stands under the lever’s thing to try by another name by that name: it may change more', () => {
    // The example's own "Six reviewers" stands under "One more at once", and is four more: never "one more at once here gets 318".
    const six = row('Six reviewers', { done: 318 }, { play: 'oneMore' })
    expect(saySure(TOO_FEW, [NO_WHAT_IF, six], graph)).toBe('Tried: "Six reviewers" gets 318 done, was 108.')
    // With the second line's trial beside it, that is said as ever; with a trial elsewhere that gains, nothing is said of "one more at once" here.
    const second = trial('Trial: Coding agents 7 at once', { done: 107, cost: 747.9 })
    expect(saySure(TOO_FEW, [NO_WHAT_IF, six, second], graph)).toBe('Tried: "Six reviewers" gets 318 done, was 108. One more at once at Coding agents gets 107 and costs $108.90 more.')
    expect(saySure(TOO_FEW, [NO_WHAT_IF, six, trial('Trial: Coding agents 7 at once', { done: 149 })], graph)).not.toContain('one more at once gets more done')
    // The thing to try's own what-if, and the trial itself, come before it, wherever they stand among the rows.
    const own = row('One more at once', { done: 149 }, { play: 'oneMore' })
    expect(saySure(TOO_FEW, [NO_WHAT_IF, own, six], graph)).toBe('Tried: one more at once here gets 149 done, was 108.')
    expect(saySure(TOO_FEW, [NO_WHAT_IF, six, own], graph)).toBe('Tried: one more at once here gets 149 done, was 108.')
    expect(saySure(TOO_FEW, [NO_WHAT_IF, six, trial('Trial: Reviewers 3 at once', { done: 149 })], graph)).toBe('Tried: one more at once here gets 149 done, was 108.')
    // Another lever: the what-if by its name, one more at once here in its own words.
    const night = row('Reviewers round the clock', { done: 300 }, { play: 'allHours' })
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, night, trial('Trial: Reviewers 3 at once', { done: 149 })], graph)).toBe('Tried: "Reviewers round the clock" gets 300 done, one more at once here 149, was 108. The hours first.')
    // Where the run keeps up, in lead time.
    const upload = row('Clients upload within the hour', { leadTime: { typical: 1.2 * DAY, slow: 3 * DAY } }, { play: 'sooner' })
    const onPurpose: Constraint = { ...KEEPS_UP, at: 'documents', kind: 'onPurpose', rule: true }
    expect(saySure(onPurpose, [{ ...NO_WHAT_IF, constraint: onPurpose }, upload], graph)).toBe('Tried: "Clients upload within the hour" takes 1 day off the lead time: 1.2 days, was 2.2 days.')
  })

  it('takes no what-if for the lever’s trial whose row says it changed another shape than the bottleneck', () => {
    // "Six reviewers" changes Reviewers: with the bottleneck at Coding agents it is no trial of one more at once there.
    const six = { ...row('Six reviewers', { done: 318 }, { play: 'oneMore' }), at: 'reviewers' }
    expect(saySure(AT_AGENTS, [NO_WHAT_IF, six], graph)).toBe('Not tried yet.')
    expect(saySure(TOO_FEW, [NO_WHAT_IF, six], graph)).toBe('Tried: "Six reviewers" gets 318 done, was 108.')
    // A row that names no shape (a what-if of several changes, or of a connector) counts by its thing to try, as before.
    const letGo = row('Free its place while it waits', { done: 200 }, { play: 'letGo' })
    expect(saySure({ ...AT_REVIEWERS, kind: 'keepsPlace' }, [NO_WHAT_IF, letGo], graph)).toBe('Tried: frees its place while it waits gets 200 done, was 108.')
  })

  it('reads the shape of a trial from its name, the longest name first', () => {
    // "Reviewers" is a trial at Reviewers, not at Reviewer; a trial at Reviewer is one elsewhere.
    expect(saySure(TOO_FEW, [NO_WHAT_IF, trial('Trial: Reviewer 2 at once', { done: 200 })], graph)).toBe('Not tried yet.')
    expect(saySure(TOO_FEW, [NO_WHAT_IF, trial('Trial: Reviewers 3 at once', { done: 149 }), trial('Trial: Reviewer 2 at once', { done: 108 })], graph)).toBe(
      'Tried: one more at once here gets 149 done, was 108.',
    )
  })

  it('takes the shape a row names before the shape its name names', () => {
    // A trial whose name names no shape of the drawing, and one whose name names another: the row's own word counts.
    const here = { ...trial('Trial: three at once', { done: 149 }), at: 'reviewers' }
    const there = { ...trial('Trial: Reviewers 7 at once', { done: 107, cost: 747.9 }), at: 'agents' }
    expect(saySure(AT_REVIEWERS, [NO_WHAT_IF, ALL_HOURS, here, there], graph)).toBe(
      'Tried: works all hours gets 308 done, one more at once here 149, was 108. The hours first. One more at once at Coding agents gets 107 and costs $108.90 more.',
    )
  })

  it('says last that it is read from usual numbers, and of whose', () => {
    const usual: Constraint = { ...AT_REVIEWERS, usual: true }
    expect(saySure(usual, [], graph)).toBe("Not tried yet. Read from usual numbers: nobody set Reviewers' at once, takes or hours.")
    expect(saySure({ ...KEEPS_UP, usual: true }, [], graph)).toBe("Not tried yet. Read from usual numbers: nobody set Reviewer's at once, takes or hours.")
    expect(saySure(usual, [NO_WHAT_IF, ALL_HOURS], graph)).toBe("Tried: works all hours gets 308 done, was 108. Read from usual numbers: nobody set Reviewers' at once, takes or hours.")
  })

  it('says "Tried", never "Proved", and nothing where no shape is named', () => {
    const said = saySure(AT_REVIEWERS, [NO_WHAT_IF, ALL_HOURS, trial('Trial: Reviewers 3 at once', { done: 149 }), trial('Trial: Coding agents 7 at once', { done: 107, cost: 747.9 })], graph)
    expect(said).not.toMatch(/prove/i)
    expect(saySure(UNKNOWN, [NO_WHAT_IF, ALL_HOURS], graph)).toBe('')
    expect(saySure({ ...UNKNOWN, none: 'lead' }, [], graph)).toBe('')
    expect(saySure({ ...KEEPS_UP, at: null, kind: null }, [], graph)).toBe('')
  })
})

describe('the card’s first sentence (T6.1, T8.2, `cardSentence`)', () => {
  // The example that ships with the what-if of "Send more work until it no longer keeps up": "Twice the tickets".
  const sample = loadSample('ticket-to-pull-request')
  if (!sample) throw new Error('The example "A ticket becomes a merged pull request" is not there.')
  const ticketDoc = flattenToRoot(sample)
  const ticketGraph = readFactory(ticketDoc)
  const ticket = scenariosOf(ticketDoc).find((one) => one.name === 'A ticket becomes a merged pull request')
  if (!ticket) throw new Error('The example has no scenario "A ticket becomes a merged pull request".')
  const whatIfNamed = (name: string): WhatIf => {
    const found = (ticket.whatIfs ?? []).find((one) => one.name === name)
    if (!found) throw new Error(`The scenario has no what-if "${name}".`)
    return found
  }
  const record = (whatIf: WhatIf | null) => {
    const made = simulate(ticketGraph, ticket, { part: 'load', ...(whatIf ? { whatIf: whatIf.id } : {}) })
    const read = readRun(made, ticketGraph)
    return { run: made, reader: read, constraint: constraintOf(made, ticketGraph, read, verdict(made, ticketGraph, read)) }
  }
  const twice = whatIfNamed('Twice the tickets')
  const base = record(null)
  const was = { constraint: base.constraint, totals: base.run.totals }

  it('reads how many times the work a push sends from its own change of the load', () => {
    expect(twice.play).toBe('push')
    expect(pushFactor(ticketGraph, ticket, twice)).toBeCloseTo(2, 5)
    // A what-if that changes no source's "every" pushes nothing.
    expect(pushFactor(ticketGraph, ticket, whatIfNamed('A second reviewer'))).toBeNull()
    expect(pushFactor(ticketGraph, ticket, { ...twice, changes: [] })).toBeNull()
  })

  it('says what the push came to, in Simulate’s sentence, of a run made with that what-if', () => {
    const pushed = record(twice)
    const said = pushSentence(pushed.run, ticketGraph, 2, pushed.reader)
    expect(said).not.toBe('')
    expect(cardSentence({ ...pushed, graph: ticketGraph, scenario: ticket, whatIf: twice, was, tried: [] })).toBe(said)
    // With no reader, or a push of which no factor can be read, it is said as any what-if is: against the run with no what-if.
    const after = sayAfter(pushed.constraint, base.constraint, pushed.run.totals, base.run.totals, ticketGraph)
    expect(after).not.toBe('')
    expect(cardSentence({ ...pushed, reader: null, graph: ticketGraph, scenario: ticket, whatIf: twice, was, tried: [] })).toBe(after)
    expect(cardSentence({ ...pushed, graph: ticketGraph, scenario: ticket, whatIf: { ...twice, changes: [] }, was, tried: [] })).toBe(after)
  })

  it('begins a run’s text with what the push came to, without the half the verdict above the block has said', () => {
    const pushed = record(twice)
    const above = verdict(pushed.run, ticketGraph, pushed.reader, base.run)
    const whole = pushSentence(pushed.run, ticketGraph, 2, pushed.reader)
    const rows: Tried[] = [{ whatIf: null, name: 'No what-if', play: null, by: null, totals: base.run.totals, constraint: base.constraint, before: null, trial: false }]
    const own: Tried = { whatIf: twice.id, name: twice.name, play: 'push', by: null, totals: pushed.run.totals, constraint: pushed.constraint, before: null, trial: false }
    const text = bottleneckText(pushed.run, ticketGraph, pushed.reader, above, { doc: ticketDoc, scenario: ticket, for: 'agent', trials: [...rows, own] }).split('\n')
    // The data says the sentence whole ("Falls behind at Reviewer: … It is the first shape to fill up."); the text has its verdict above the block.
    expect(whole).toMatch(/^Falls behind at Reviewer: .+ It is the first shape to fill up\.$/)
    expect(text[0]).toBe('Reviewer is the first shape to fill up.')
    // Where the bottleneck is against the run with no what-if is then said on the what-if's own row, once.
    expect(text.some((line) => line.startsWith('Tried so far: Twice the tickets: ') && line.includes('holds the factory back'))).toBe(true)
    // Another what-if of the scenario is said as before.
    const second = whatIfNamed('A second reviewer')
    const other = record(second)
    const otherText = bottleneckText(other.run, ticketGraph, other.reader, verdict(other.run, ticketGraph, other.reader, base.run), { doc: ticketDoc, scenario: ticket, for: 'agent', trials: rows }).split('\n')
    expect(otherText[0]).toBe(sayAfter(other.constraint, base.constraint, other.run.totals, base.run.totals, ticketGraph))
  })

  it('says where the bottleneck is now of a run made with another what-if, with the two counts where they are handed in', () => {
    const second = whatIfNamed('A second reviewer')
    const tried = record(second)
    const given = { ...tried, graph: ticketGraph, scenario: ticket, whatIf: second, tried: [] }
    expect(cardSentence({ ...given, was })).toBe(sayAfter(tried.constraint, base.constraint, tried.run.totals, base.run.totals, ticketGraph))
    expect(cardSentence({ ...given, was, lines: { now: 3, was: 9 } })).toBe(sayAfter(tried.constraint, base.constraint, tried.run.totals, base.run.totals, ticketGraph, { now: 3, was: 9 }))
    // With no run with no what-if at hand: the run's own sentence.
    expect(cardSentence({ ...given, was: null })).toBe(sayConstraint(tried.constraint, tried.run, ticketGraph, {}).trim())
  })

  it('says the bottleneck’s own sentence of a run made with no what-if, with what the trials have shown', () => {
    const rows: Tried[] = [{ whatIf: null, name: 'No what-if', play: null, by: null, totals: base.run.totals, constraint: base.constraint, before: null, trial: false }]
    const alone = sayConstraint(base.constraint, base.run, ticketGraph, shownBy(base.constraint, rows)).trim()
    expect(alone).not.toBe('')
    expect(cardSentence({ ...base, graph: ticketGraph, scenario: ticket, whatIf: null, was: null, tried: rows })).toBe(alone)
    // A run with no what-if that is at hand is not read where the run itself was made with none.
    expect(cardSentence({ ...base, graph: ticketGraph, scenario: ticket, whatIf: null, was, tried: rows })).toBe(alone)
  })
})

describe('a shape’s name in these sentences', () => {
  it('is said with where it is when the shape stands inside another, as the rule’s sentences say it', () => {
    // CI pipeline has a diagram inside, and Compile stands in it.
    const reviewers = graph.stations.get('reviewers')!
    const stations = new Map(graph.stations)
    stations.set('ci', { ...reviewers, id: 'ci', nodeId: 'ci', label: 'CI pipeline', parent: null })
    stations.set('ci/compile', { ...reviewers, id: 'ci/compile', nodeId: 'compile', label: 'Compile', parent: 'ci' })
    const nested = { ...graph, stations }
    const inside: Constraint = { ...TOO_FEW, at: 'ci/compile' }
    expect(shapeWords(nested, 'ci/compile')).toBe('Compile, inside CI pipeline')
    expect(shapeWords(nested, 'reviewers')).toBe('Reviewers')
    expect(sayAfter(inside, { ...AT_REVIEWERS, at: 'ci/compile' }, totals({ done: 308 }), AS_DRAWN, nested)).toBe('The bottleneck is still Compile, inside CI pipeline: too few at once now.')
    expect(sayAfter(inside, AT_REVIEWERS, totals({ done: 308 }), AS_DRAWN, nested)).toBe('The bottleneck moved to Compile, inside CI pipeline, was Reviewers.')
    // Whose numbers nobody set: the shape's own name, so that the words are not read as the outer shape's.
    expect(saySure({ ...inside, usual: true }, [], nested)).toBe("Not tried yet. Read from usual numbers: nobody set Compile's at once, takes or hours.")
  })
})

describe('the titles of the view’s plates, and the five', () => {
  it('are the five of T3.6', () => {
    expect(PLATE_TITLES).toEqual({
      bottleneck: 'The bottleneck',
      inside: 'The bottleneck, inside: {name}',
      waiting: 'Most of the waiting',
      toTry: 'To try here',
      was: 'Was the bottleneck',
    })
  })

  it('names the five things in order, each with what the card asks under it (T5.1): ten strings, word for word', () => {
    expect(THE_FIVE).toEqual({
      1: { name: 'Find it', asks: 'What holds the factory back?' },
      2: { name: 'Get the most out of it', asks: 'What does it do that it need not?' },
      3: { name: 'Make everything else keep its pace', asks: 'What does the rest do that only makes the line longer?' },
      4: { name: 'Add to it', asks: 'What would more of it get done?' },
      5: { name: 'Look again', asks: 'Has it moved? Where is it now?' },
    })
  })
})

describe('a trial by its name (T5.5)', () => {
  it('begins "Trial: " and names the shape it was made at, the longest name first', () => {
    expect(TRIAL).toBe('Trial: ')
    expect(isTrial('Trial: Reviewers 3 at once')).toBe(true)
    expect(isTrial('Six reviewers')).toBe(false)
    expect(trialAt('Trial: Reviewers 3 at once', graph)).toBe('reviewers')
    expect(trialAt('Trial: Reviewer 2 at once', graph)).toBe('reviewer')
    expect(trialAt('Trial: Coding agents 7 at once', graph)).toBe('agents')
    expect(trialAt('Trial: Wait for documents takes 1 h', graph)).toBe('documents')
    expect(trialAt('Trial: Reviewer', graph)).toBe('reviewer')
    // No shape of this drawing, a longer word that only begins like one, and a name that is no trial's.
    expect(trialAt('Trial: Release train 2 at once', graph)).toBeNull()
    expect(trialAt('Trial: Reviewership 2 at once', graph)).toBeNull()
    expect(trialAt('Reviewers 3 at once', graph)).toBeNull()
  })
})

describe('the line over the rows of a round before (T3.5)', () => {
  it('says what the round stood on, in words', () => {
    expect(sayBefore([], 0)).toBe('Before, as drawn:')
    expect(sayBefore(['Open when work is waiting'], 1)).toBe('Before, on top of Open when work is waiting:')
    expect(sayBefore(['Open when work is waiting', 'Start no more than it finishes'], 2)).toBe('Before, on top of Open when work is waiting · Start no more than it finishes:')
    expect(sayBefore([], 1)).toBe('Before, on top of 1 change of this scenario:')
    expect(sayBefore([], 12)).toBe('Before, on top of 12 changes of this scenario:')
    expect(sayBefore([], null)).toBe('Before, on other changes of this scenario:')
  })
})
