import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFactory, readRun, simulate } from '../../../../factory/engine'
import type { FactoryGraph } from '../../../../factory/engine'
import * as face from '../../../../factory/simulate'
import type { Try } from '../../../../factory/simulate/types'
import { constraintOf, sayFurtherOn } from '../../../../factory/waits'
import type { Constraint } from '../../../../factory/waits'
import { scenariosOf } from '../../../../model/factory'
import type { FactoryRun, Scenario, ScenarioChange, StationId } from '../../../../model/types'
import { loadSample } from '../../../../samples'
import { batchWithInbox, lineWithReviewer, runOf } from './fixtures'
import { scorecard } from './score'
import { nothingMoreWords, shapeToChange, thingsToTry, tryAllHours, tryLetGo, tryOneMore, verdict, verdictText, waitsMost, whatChanged } from './verdict'
import type { WhatIf } from './whatIf'

/**
 * Simulate's things to try and the bottleneck (ai-factory-toc.md, T4.4, T5.2 and T9.5): the
 * three rules each by itself; `thingsToTry` exactly as built wherever no bottleneck limits what gets done; and,
 * where one does, the three rules for the bottleneck in the playbook's order with the line that says where what
 * gets done is set.
 *
 * Every record is worked out by the engine, from its own fixtures and from the examples as they ship. The rule
 * that names the bottleneck has its own writer and its own tests (`constraintOf` of src/factory/waits): what it
 * answers is handed in here, as the type of T9.1 has it, so that this file holds what the things to try do with
 * each answer and does not move when the rule is written.
 */
vi.mock('../../../../factory/waits', async (original) => {
  const real = await original<typeof import('../../../../factory/waits')>()
  return { ...real, constraintOf: vi.fn(), sayFurtherOn: vi.fn() }
})

const asked = vi.mocked(constraintOf)
const furtherOn = vi.mocked(sayFurtherOn)

/** A bottleneck that limits what gets done, as `constraintOf` names one (T9.1): `none` is null and `limits` is 'done'. */
function bottleneck(at: StationId, more: Partial<Constraint> = {}): Constraint {
  return { none: null, at, seenAt: null, kind: 'tooFew', rule: false, limits: 'done', share: 0.5, closedShare: 0, also: null, second: null, room: [], moment: 0, usual: false, ...more }
}

/** What the rule answers where it names nothing that limits what gets done: the run keeps up, or the rule does not know the verdict. */
function none(why: NonNullable<Constraint['none']>, at: StationId | null = null): Constraint {
  return { ...bottleneck(''), none: why, at, kind: at === null ? null : 'hours', limits: 'leadTime' }
}

/** Hands the rule's answer in for the next run that asks, and the sentence of T6.1 for the line above the first button. */
function names(constraint: Constraint): void {
  asked.mockReturnValue(constraint)
  furtherOn.mockImplementation((c: Constraint, graph: FactoryGraph) => `What gets done is set at ${graph.stations.get(c.at ?? '')?.label}.`)
}

// Until a test hands an answer in, the rule names nothing and does not know why (row 7 of T4.1), and nothing is said.
beforeEach(() => {
  asked.mockReset()
  asked.mockReturnValue(none('unknown'))
  furtherOn.mockReset()
  furtherOn.mockReturnValue('')
})

type Ran = ReturnType<typeof runOf>
type Rule = (at: StationId, line: StationId, run: FactoryRun, graph: FactoryGraph, context: { scenario: Scenario; whatIf: WhatIf | null }) => Try | null

const whatIf = (name: string, changes: ScenarioChange[]): WhatIf => ({ id: 'w1', name, changes })
const line = lineWithReviewer()
const batch = batchWithInbox()
/** The line with a reviewer, a week: it falls behind at the reviewer, where the line is seen too. */
const week = runOf(line)
/** The batch with an inbox, a week: it keeps up, with little to spare; the step keeps its four places while it asks. */
const batchWeek = runOf(batch)
const letsGo = whatIf('Lets go while it asks Inbox', [{ target: { edge: 'ask' }, set: { parks: true } }])
const secondReviewer = whatIf('A second reviewer', [{ target: { node: 'reviewer' }, set: { workers: 2 } }])
const slowReviewer = { changes: [{ target: { node: 'reviewer' }, set: { takes: 600 } }] }
/** The batch with a reviewer who takes ten minutes: it falls behind at the step, which keeps its places while it asks. */
const batchBehind = runOf(batch, slowReviewer)
/** The same with the call that lets go: it falls behind at the inbox, whose line is for the reviewer. */
const batchBehindLetsGo = runOf(batch, slowReviewer, letsGo.changes)
/** Sixty tickets listed at once and a day to do them in: the time is up with 33 still at the reviewer. */
const listed = runOf(line, { load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 60 }], clock: { lasts: 86_400 } })
/** Four reviewers who never go home: nothing waits. */
const keeps = runOf(line, { changes: [{ target: { node: 'reviewer' }, set: { workers: 4, hours: 'always' } }] })

const context = (ran: Ran, on: WhatIf | null = null) => ({ scenario: ran.scenario, whatIf: on })
const tries = (ran: Ran, on: WhatIf | null = null) => thingsToTry(ran.run, ran.graph, context(ran, on), ran.reader)

const ONE_MORE = 'Try: one more at once'
const ALL_HOURS = 'Try: works all hours'
const LET_GO = 'Try: free its place while it waits'

describe('the three rules of the things to try, each by itself (T5.2, T9.5)', () => {
  it('each takes the shape to change, the shape its line is seen at, the run, the graph and the context, and answers a thing to try or null', () => {
    const rules: Rule[] = [tryAllHours, tryLetGo, tryOneMore]
    for (const rule of rules) expect(rule('gone', 'gone', week.run, week.graph, context(week))).toBeNull()
    // Simulate's face publishes the same three functions: the playbook's three entries call these and write none again.
    expect(face.tryAllHours).toBe(tryAllHours)
    expect(face.tryLetGo).toBe(tryLetGo)
    expect(face.tryOneMore).toBe(tryOneMore)
  })

  it('one more at once: a limit and busy over 85%, one more on top of the number in force', () => {
    expect(week.run.stations.reviewer.busy).toBeGreaterThan(0.85)
    expect(tryOneMore('reviewer', 'reviewer', week.run, week.graph, context(week))).toEqual({ id: 'oneMore', label: ONE_MORE, changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] })
    // With a second reviewer on the stage, a third.
    const second = runOf(line, {}, secondReviewer.changes)
    expect(tryOneMore('reviewer', 'reviewer', second.run, second.graph, context(second, secondReviewer))?.changes).toEqual([{ target: { node: 'reviewer' }, set: { workers: 3 } }])
    // Not busy over 85%: the agent of the same line, and the reviewers who keep up. No limit: the source.
    expect(week.run.stations.agent.busy).toBeLessThan(0.85)
    expect(tryOneMore('agent', 'agent', week.run, week.graph, context(week))).toBeNull()
    expect(tryOneMore('reviewer', 'reviewer', keeps.run, keeps.graph, context(keeps))).toBeNull()
    expect(tryOneMore('tickets', 'tickets', week.run, week.graph, context(week))).toBeNull()
  })

  it('works all hours: a person, not at all hours, and over half of the waiting where the line is seen fell outside the hours', () => {
    const row = week.run.stations.reviewer
    expect(row.waitedClosed).toBeGreaterThan(row.waited / 2)
    expect(tryAllHours('reviewer', 'reviewer', week.run, week.graph, context(week))).toEqual({ id: 'allHours', label: ALL_HOURS, changes: [{ target: { node: 'reviewer' }, set: { hours: 'always' } }] })
    // The line is seen in the inbox: the waiting is read there, and the change is the reviewer's.
    const inbox = batchBehindLetsGo.run.stations.inbox
    expect(inbox.waitedClosed).toBeGreaterThan(inbox.waited / 2)
    expect(batchBehindLetsGo.run.stations.reviewer.waited).toBe(0)
    expect(tryAllHours('reviewer', 'reviewer', batchBehindLetsGo.run, batchBehindLetsGo.graph, context(batchBehindLetsGo, letsGo))).toBeNull()
    expect(tryAllHours('reviewer', 'inbox', batchBehindLetsGo.run, batchBehindLetsGo.graph, context(batchBehindLetsGo, letsGo))?.changes).toEqual([{ target: { node: 'reviewer' }, set: { hours: 'always' } }])
    // Already at all hours in the what-if on the stage; and a shape no person works at.
    const always = whatIf('Reviewer: works all hours', [{ target: { node: 'reviewer' }, set: { hours: 'always' } }])
    expect(tryAllHours('reviewer', 'reviewer', week.run, week.graph, context(week, always))).toBeNull()
    expect(tryAllHours('agent', 'agent', week.run, week.graph, context(week))).toBeNull()
  })

  it('free its place while it waits: the first call that ends at a waiting place or at a person and keeps its place, with what it asks above the button', () => {
    expect(tryLetGo('step', 'step', batchWeek.run, batchWeek.graph, context(batchWeek))).toEqual({
      id: 'letGo',
      label: LET_GO,
      above: 'It keeps its place while it asks Inbox.',
      changes: [{ target: { edge: 'ask' }, set: { parks: true } }],
    })
    // The call lets go already in the what-if on the stage; a call to a model is no such call; a shape that asks nobody.
    expect(tryLetGo('step', 'step', batchWeek.run, batchWeek.graph, context(batchWeek, letsGo))).toBeNull()
    expect(week.graph.stations.get('agent')?.calls.length).toBeGreaterThan(0)
    expect(tryLetGo('agent', 'agent', week.run, week.graph, context(week))).toBeNull()
    expect(tryLetGo('reviewer', 'reviewer', week.run, week.graph, context(week))).toBeNull()
  })
})

describe('thingsToTry, exactly as built wherever no bottleneck limits what gets done (T4.4)', () => {
  const AS_BUILT_WEEK: Try[] = [
    { id: 'oneMore', label: ONE_MORE, changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] },
    { id: 'allHours', label: ALL_HOURS, changes: [{ target: { node: 'reviewer' }, set: { hours: 'always' } }] },
  ]

  it('asked without a reader, the rule that names the bottleneck is not asked: one more at once, then works all hours', () => {
    names(bottleneck('agent'))
    expect(thingsToTry(week.run, week.graph, context(week))).toEqual(AS_BUILT_WEEK)
    expect(thingsToTry(week.run, week.graph, context(week), null)).toEqual(AS_BUILT_WEEK)
    expect(asked).not.toHaveBeenCalled()
  })

  it('asked with the reader while the rule names no bottleneck: the same answer', () => {
    expect(tries(week)).toEqual(AS_BUILT_WEEK)
    expect(asked).toHaveBeenCalledTimes(1)
    // The verdict it is handed is this run's own.
    expect(asked.mock.calls[0][3]).toMatchObject({ kind: 'fallsBehind', at: 'reviewer' })
    expect(tries(batchBehindLetsGo, letsGo)).toEqual(thingsToTry(batchBehindLetsGo.run, batchBehindLetsGo.graph, context(batchBehindLetsGo, letsGo)))
    expect(tries(batchBehindLetsGo, letsGo)[0]).toMatchObject({ id: 'oneMore', above: 'Reviewer takes what waits in Inbox.' })
  })

  it('where the rule says none is named, whatever the reason, or names a shape that is gone: as built', () => {
    for (const answer of [none('keepsUp', 'agent'), none('unknown'), none('lead'), none('nothing'), bottleneck('gone'), { ...bottleneck('agent'), at: null }]) {
      names(answer)
      expect(tries(week), JSON.stringify(answer)).toEqual(AS_BUILT_WEEK)
    }
    expect(furtherOn).not.toHaveBeenCalled()
  })

  it('a run that keeps up is not asked about at all: the batch keeps its "one more at once" and "free its place while it waits"', () => {
    names(bottleneck('reviewer'))
    expect(verdict(batchWeek.run, batchWeek.graph, batchWeek.reader).kind).toBe('littleToSpare')
    expect(tries(batchWeek)).toEqual([
      { id: 'oneMore', label: ONE_MORE, changes: [{ target: { node: 'step' }, set: { workers: 5 } }] },
      { id: 'letGo', label: LET_GO, above: 'It keeps its place while it asks Inbox.', changes: [{ target: { edge: 'ask' }, set: { parks: true } }] },
    ])
    expect(tries(keeps)).toEqual([])
    expect(asked).not.toHaveBeenCalled()
  })
})

describe('thingsToTry where a bottleneck limits what gets done: the three rules for it, in the playbook\'s order (T4.4, R1)', () => {
  it('works all hours comes before one more at once, and nothing is said above where the row names the same shape', () => {
    names(bottleneck('reviewer'))
    expect(tries(week)).toEqual([
      { id: 'allHours', label: ALL_HOURS, changes: [{ target: { node: 'reviewer' }, set: { hours: 'always' } }] },
      { id: 'oneMore', label: ONE_MORE, changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] },
    ])
    expect(furtherOn).not.toHaveBeenCalled()
  })

  it('the bottleneck is another shape than the row "Waits most" names: both are for it, and the first says where what gets done is set', () => {
    // The row names the step, where the line is longest; the rule names the reviewer, whose line is seen in the inbox.
    expect(waitsMost(batchBehind.run)).toBe('step')
    expect(shapeToChange(batchBehind.run, batchBehind.graph, batchBehind.reader)).toBe('step')
    names(bottleneck('reviewer', { seenAt: 'inbox', second: 'step' }))
    const offered = tries(batchBehind)
    expect(offered).toEqual([
      { id: 'allHours', label: ALL_HOURS, above: 'What gets done is set at Reviewer.', changes: [{ target: { node: 'reviewer' }, set: { hours: 'always' } }] },
      { id: 'oneMore', label: ONE_MORE, changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] },
    ])
    // The sentence is the one writer's (`sayFurtherOn`), asked once with the rule's own answer.
    expect(furtherOn).toHaveBeenCalledTimes(1)
    expect(furtherOn.mock.calls[0][0]).toMatchObject({ at: 'reviewer', seenAt: 'inbox' })
    // Shift+Y and the row go where they went: the shape to change is not the rule's to move.
    expect(shapeToChange(batchBehind.run, batchBehind.graph, batchBehind.reader)).toBe('step')
  })

  it('the row names the bottleneck by the line it serves: the first button keeps "Reviewer takes what waits in Inbox."', () => {
    // The line is seen in the inbox and is for the reviewer: the row reads "Inbox, for Reviewer" and a click on it selects the reviewer.
    expect(waitsMost(batchBehindLetsGo.run)).toBe('inbox')
    names(bottleneck('reviewer', { seenAt: 'inbox' }))
    expect(tries(batchBehindLetsGo, letsGo)).toEqual([
      { id: 'allHours', label: ALL_HOURS, above: 'Reviewer takes what waits in Inbox.', changes: [{ target: { node: 'reviewer' }, set: { hours: 'always' } }] },
      { id: 'oneMore', label: ONE_MORE, changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] },
    ])
    expect(furtherOn).not.toHaveBeenCalled()
  })

  it('free its place while it waits stands between the two, and where it is first its own line follows the one that names the shape', () => {
    // The bottleneck is the step the row names: no person works there, so letting go is first and one more at once second.
    names(bottleneck('step'))
    expect(tries(batchBehind)).toEqual([
      { id: 'letGo', label: LET_GO, above: 'It keeps its place while it asks Inbox.', changes: [{ target: { edge: 'ask' }, set: { parks: true } }] },
      { id: 'oneMore', label: ONE_MORE, changes: [{ target: { node: 'step' }, set: { workers: 5 } }] },
    ])
    // Named by the rule, for keeping its place, while the row names the reviewer: "It" would be nobody without the sentence before it.
    names(bottleneck('step', { kind: 'keepsPlace' }))
    expect(tries(batchBehindLetsGo)).toEqual([
      { id: 'letGo', label: LET_GO, above: 'What gets done is set at Explain the exceptions. It keeps its place while it asks Inbox.', changes: [{ target: { edge: 'ask' }, set: { parks: true } }] },
    ])
  })

  it('all three fit: the first two are shown, so the first is what Shift+Z does', () => {
    // A reviewer who also asks an inbox of their own would have all three; here the step has two and the reviewer two.
    names(bottleneck('reviewer'))
    const offered = tries(week)
    expect(offered).toHaveLength(2)
    expect(offered.map((one) => one.id)).toEqual(['allHours', 'oneMore'])
  })

  it('a run whose time was up with work still open is such a run too (row 5 of T4.1)', () => {
    expect(verdict(listed.run, listed.graph, listed.reader)).toMatchObject({ kind: 'timeUp', at: 'reviewer' })
    names(bottleneck('reviewer'))
    expect(tries(listed).map((one) => one.id)).toEqual(['allHours', 'oneMore'])
    expect(asked.mock.calls[0][3]).toMatchObject({ kind: 'timeUp', at: 'reviewer' })
  })

  it('with nothing that fits at the bottleneck, nothing is offered: never one more at a shape that is not the bottleneck', () => {
    // The agent of the line is busy 16% of the time, is no person and asks only its model; the rule calls it a burst.
    names(bottleneck('agent', { kind: 'burst' }))
    expect(tries(week)).toEqual([])
  })

  it('at a bottleneck that is too few at once, one more at once fits whatever the totals\' share', () => {
    // The rule counts busy from the moment work first reached the shape: too few at once, though under 85% of the whole run.
    expect(week.run.stations.agent.busy).toBeLessThan(0.85)
    names(bottleneck('agent', { kind: 'tooFew' }))
    expect(tries(week)).toEqual([{ id: 'oneMore', label: ONE_MORE, above: 'What gets done is set at Coding agent.', changes: [{ target: { node: 'agent' }, set: { workers: 5 } }] }])
    // The rule by itself: only at the bottleneck, only for that kind, and never at a shape with no limit.
    const one = (at: StationId, named: Pick<Constraint, 'at' | 'kind'> | null | undefined) => tryOneMore(at, at, week.run, week.graph, context(week), named)
    expect(one('agent', { at: 'agent', kind: 'tooFew' })?.changes).toEqual([{ target: { node: 'agent' }, set: { workers: 5 } }])
    expect(one('agent', { at: 'agent', kind: 'burst' })).toBeNull()
    expect(one('agent', { at: 'agent', kind: 'hours' })).toBeNull()
    expect(one('agent', { at: 'reviewer', kind: 'tooFew' })).toBeNull()
    expect(one('agent', null)).toBeNull()
    expect(one('agent', undefined)).toBeNull()
    expect(one('tickets', { at: 'tickets', kind: 'tooFew' })).toBeNull()
    // Where the totals say over 85% it fits as it always did, named or not.
    expect(one('reviewer', { at: 'agent', kind: 'tooFew' })?.id).toBe('oneMore')
  })

  it('while the writer of the sentence says nothing yet, the first button has no empty line above it', () => {
    asked.mockReturnValue(bottleneck('reviewer', { seenAt: 'inbox' }))
    furtherOn.mockReturnValue('')
    const [first] = tries(batchBehind)
    expect(first.id).toBe('allHours')
    expect(first.above).toBeUndefined()
  })
})

describe('on the examples as they ship (T4.4; checks 1 g, 8 and 12 of T12)', () => {
  const reference = loadSample('agent-platform-2027')
  const review = loadSample('review-bottleneck')
  const monthEnd = reference ? scenariosOf(reference).find((one) => one.name === 'Month-end close' && one.starts.some((start) => (start.count ?? 1) === 40)) : undefined
  const budget = reference ? scenariosOf(reference).find((one) => one.name === 'A budget runs out' && one.load === 'stream') : undefined
  const busyWeek = review ? scenariosOf(review).find((one) => one.name === 'One pull request in a busy week') : undefined

  /** A load of an example, with one of the scenario's own what-ifs by its name, as the runtime runs it; and its card. */
  function load(doc: NonNullable<typeof reference>, scenario: Scenario, name: string | null = null) {
    const graph = readFactory(doc)
    const on = name === null ? null : ((scenario.whatIfs ?? []).find((one) => one.name === name) ?? null)
    const run = simulate(graph, scenario, on ? { part: 'load', whatIf: on.id, extra: { changes: on.changes } } : { part: 'load' })
    const reader = readRun(run, graph)
    const card = () => scorecard({ run, graph, scenario, whatIf: on, compared: null, problems: [], reader, doc })
    const id = (label: string): StationId => [...graph.stations.values()].find((station) => station.label === label)?.id ?? ''
    return { graph, run, reader, on, card, id }
  }

  it('"Month-end close" keeps its "Try: works all hours": the run finishes what is listed, and the rule is not asked', () => {
    expect(reference && monthEnd).toBeTruthy()
    if (!reference || !monthEnd) return
    names(bottleneck('n_computers'))
    const { graph, run, reader, card, id } = load(reference, monthEnd)
    expect(verdict(run, graph, reader).kind).toBe('allDone')
    const reviewer = id('Reviewer')
    expect(card().tries).toEqual([{ id: 'allHours', label: ALL_HOURS, above: 'Reviewer takes what waits in Inbox.', changes: [{ target: { node: graph.stations.get(reviewer)?.nodeId }, set: { hours: 'always' } }] }])
    expect(asked).not.toHaveBeenCalled()
  })

  it('"A budget runs out": most of the work fails, the rule is not asked, and the shape to change stays the one the verdict names', () => {
    expect(reference && budget).toBeTruthy()
    if (!reference || !budget) return
    names(bottleneck('n_reviewer'))
    const { graph, run, reader, card, id } = load(reference, budget)
    const said = verdict(run, graph, reader)
    expect(said.kind).toBe('mostFails')
    expect(card().tries).toEqual(thingsToTry(run, graph, { scenario: budget, whatIf: null }))
    expect(shapeToChange(run, graph, reader)).toBe(said.at)
    expect(said.at).toBe(id('Mail stream'))
    expect(asked).not.toHaveBeenCalled()
  })

  it('"Review becomes the bottleneck" with "Reviewer agents take the routine ones": both buttons are for Reviewers, under "What gets done is set at Reviewers."; Shift+Y and the row go where they went', () => {
    expect(review && busyWeek).toBeTruthy()
    if (!review || !busyWeek) return
    const { graph, run, reader, on, card, id } = load(review, busyWeek, 'Reviewer agents take the routine ones')
    const reviewers = id('Reviewers')
    const agents = id('Coding agents')
    expect(on).not.toBeNull()
    expect(verdictText(verdict(run, graph, reader))).toMatch(/^Falls behind at Reviewers: /)
    // Before this chapter, and wherever the rule names nothing: one more at once at Coding agents, where the line is longest.
    const before = card()
    expect(before.tries.map((one) => [one.label, one.changes[0].target])).toEqual([[ONE_MORE, { node: graph.stations.get(agents)?.nodeId }]])
    const row = before.rows.find((one) => one.id === 'waitsMost')
    expect(row).toMatchObject({ value: 'Coding agents', at: agents, toChange: agents })
    expect(shapeToChange(run, graph, reader)).toBe(agents)

    // The rule names Reviewers (T4.1's table, fifth ground), and Coding agents as the second line.
    names(bottleneck(reviewers, { kind: 'hours', second: agents }))
    const after = card()
    const target = { node: graph.stations.get(reviewers)?.nodeId }
    expect(after.tries).toEqual([
      { id: 'allHours', label: ALL_HOURS, above: 'What gets done is set at Reviewers.', changes: [{ target, set: { hours: 'always' } }] },
      { id: 'oneMore', label: ONE_MORE, changes: [{ target, set: { workers: (graph.stations.get(reviewers)?.workers ?? 0) + 1 } }] },
    ])
    // Everything else of the card is what it was: the verdict, every row, and where Shift+Y and a click on the row go.
    expect(after.verdict).toEqual(before.verdict)
    expect(after.rows).toEqual(before.rows)
    expect(after.rows.find((one) => one.id === 'waitsMost')).toMatchObject({ value: 'Coding agents', toChange: agents })
    expect(shapeToChange(run, graph, reader)).toBe(agents)
  })

  it('the same example as drawn: the row names Reviewers already, so only the order changes, to the playbook\'s', () => {
    if (!review || !busyWeek) return
    const { graph, run, reader, card, id } = load(review, busyWeek)
    const reviewers = id('Reviewers')
    expect(card().tries.map((one) => one.id)).toEqual(['oneMore', 'allHours'])
    names(bottleneck(reviewers, { kind: 'hours' }))
    const after = card().tries
    expect(after.map((one) => one.label)).toEqual([ALL_HOURS, ONE_MORE])
    expect(after.every((one) => one.above === undefined)).toBe(true)
    expect(shapeToChange(run, graph, reader)).toBe(reviewers)
  })
})

describe('nothingMoreWords: the first half of the fourth row of 10.5\'s second table, by itself (T9.5)', () => {
  it('says what was done beside what was, and "hardly" where a little more was', () => {
    expect(nothingMoreWords(108, 108)).toBe('Nothing more gets done: 108, was 108.')
    expect(nothingMoreWords(107, 108)).toBe('Nothing more gets done: 107, was 108.')
    expect(nothingMoreWords(161, 159)).toBe('Hardly more gets done: 161, was 159.')
    expect(nothingMoreWords(1234, 1234)).toBe('Nothing more gets done: 1,234, was 1,234.')
    expect(face.nothingMoreWords).toBe(nothingMoreWords)
  })

  it('is what `whatChanged` begins with where twice the work gets nothing more done', () => {
    const twice = whatIf('Twice the work', [{ target: { node: 'tickets' }, set: { every: 600 } }])
    const now = runOf(line, {}, twice.changes)
    const said = whatChanged(now.run, week.run, now.graph, { scenario: week.scenario, whatIf: twice })
    expect(said).toBe(`${nothingMoreWords(now.run.totals.done, week.run.totals.done)} What is extra waits at Reviewer: ${now.run.stations.reviewer.longestLine.toLocaleString('en-US')} in line, was ${week.run.stations.reviewer.longestLine.toLocaleString('en-US')}.`)
  })
})
