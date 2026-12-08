import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { BUILT_IN_SCENARIOS, scenariosOf } from '../../model/factory'
import type { ArchDocument, FactoryRun, Scenario } from '../../model/types'
import { loadSample } from '../../samples/index'
import { quickestOf } from '../../testing/time'
import { fixesFor } from '../advice'
import { openCost, readFactory, readRun, simulate, startSimulation } from '../engine'
import type { CaseSummary, SimulateOptions } from '../engine'
import { askKeepsPlace, batchWithInbox, busyLine, doorway, emails, emailsKept, lineWithReviewer, splitAndJoin, ticketToPr, toldSplit, toldSplitSteps, toldTicketSteps } from '../engine/testcases'
import type { CaseSpec } from '../engine/testcases'
import { DAY, factoryDoc, HOUR, scenario } from '../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import { verdict } from '../simulate'
import { constraintOf } from '../waits'
import type { Constraint } from '../waits'
import { findingsOf, sayAnswer, servedBy, THRESHOLDS } from './index'
import type { RunFinding, RunFindingCode } from './index'

/**
 * The findings about a run (docs/design/ai-factory-spec.md, 10.5), row by row of the table, on records the
 * engine makes from its own fixtures (15.3): for each code a run where it fires and one where it does not.
 *
 * The second pass of 14.2 (23 November, after the engine's last change of what a run comes to; ENGINE_VERSION 2):
 * every sentence with a figure of a run in it is pinned as an inline snapshot, read from the engine as it was
 * then. Beside a snapshot stands what the figure must agree with in the record (the pieces of work, the shape's
 * totals), so that a figure that moves says which rule moved it. The forms themselves are held to the letter,
 * with the table's numbers, in sentences.test.ts.
 */

/** The eight codes in the order of the table. */
const TABLE: RunFindingCode[] = ['endedBadly', 'notMet', 'stopped', 'waitsMost', 'stillOpen', 'heldMachine', 'wentRound', 'escaped']
const LEVEL: Record<RunFindingCode, RunFinding['level']> = {
  endedBadly: 'bad',
  notMet: 'bad',
  stopped: 'bad',
  waitsMost: 'warn',
  stillOpen: 'warn',
  heldMachine: 'warn',
  wentRound: 'warn',
  escaped: 'warn',
  // The five about the bottleneck (ai-factory-toc.md, T6.2) are hints: not made yet.
  secondLine: 'hint',
  hasRoom: 'hint',
  keepsPlace: 'hint',
  hourWorth: 'hint',
  openMoney: 'hint',
}

const day = scenario({ load: 'stream', clock: { lasts: 8 * HOUR } })
const week = scenario({ load: 'stream', clock: { lasts: 5 * DAY } })

function read(doc: ArchDocument, told: Scenario = scenario(), opts?: SimulateOptions) {
  const graph = readFactory(doc)
  const run = simulate(graph, told, opts)
  const reader = readRun(run, graph)
  return { doc, graph, run, reader, cases: reader.cases(), list: findingsOf(run, graph, reader) }
}

const docOf = (spec: CaseSpec): ArchDocument => factoryDoc(spec.shapes, spec.connectors, spec.inner)
const of = (list: readonly RunFinding[], code: RunFindingCode): RunFinding[] => list.filter((one) => one.code === code)
const says = (list: readonly RunFinding[], code: RunFindingCode): string[] => of(list, code).map((one) => one.say)
const casesWith = (cases: readonly CaseSummary[], test: (one: CaseSummary) => boolean): number[] => cases.filter(test).map((one) => one.case)

/* ------------------------------------------------------------ the factories */

/** "A batch with a call into an inbox", with the step on a computer it keeps or lets go of while it asks. */
function batchOnComputers(parks = false): ArchDocument {
  const spec = batchWithInbox()
  return factoryDoc(
    [...spec.shapes, { id: 'computers', label: 'Cloud computers', by: 'system', workers: 10, takes: 10, costPerHour: 0.5 }],
    [...spec.connectors.map((one) => (one.id === 'ask' ? { ...one, parks } : one)), { id: 'use', from: 'step', to: 'computers', role: 'uses' }],
  )
}

/** "A busy line" with the names its shapes have on a drawing. */
function busyFactory(): ArchDocument {
  const doc = docOf(busyLine())
  const labels: Record<string, string> = { agent: 'Coding agent', reviewer: 'Reviewer', ci: 'CI pipeline', reviewerAgent: 'Review agent', computers: 'Cloud computers' }
  for (const [id, label] of Object.entries(labels)) doc.nodes[id].label = label
  return doc
}

/** A line where CI sends a share of the work back to the agent. */
function reworkLine(failed: number): ArchDocument {
  return factoryDoc(
    [
      { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 600, varies: 1 },
      { id: 'agent', label: 'Coding agent', by: 'agent', takes: 60, laps: 5 },
      { id: 'ci', label: 'CI pipeline', by: 'code', takes: 30, outcomes: { passed: 1 - failed, failed } },
      { id: 'end', label: 'Merged', by: 'system' },
    ],
    [
      { id: 'e1', from: 'src', to: 'agent' },
      { id: 'e2', from: 'agent', to: 'ci' },
      { id: 'e3', from: 'ci', to: 'agent', on: 'failed' },
      { id: 'e4', from: 'ci', to: 'end', on: 'passed' },
      { id: 'e5', from: 'agent', to: 'end', on: 'gaveUp' },
    ],
  )
}

/** "A line with a reviewer" where the agent leaves three changes in ten flawed and the reviewer catches a share of them. */
function flawedLine(catches: number, flaws = 0.3): ArchDocument {
  const spec = lineWithReviewer()
  return factoryDoc(
    spec.shapes.map((shape) =>
      shape.id === 'agent' ? { ...shape, flaws } : shape.id === 'reviewer' ? { ...shape, workers: 8, hours: 'always' as const, catches, outcomes: { approved: 0.9, changed: 0.1 } } : shape,
    ),
    [...spec.connectors, { id: 'back', from: 'reviewer', to: 'agent', on: 'changed' }],
  )
}

/** Three pieces of work split down two lanes; the second lane never opens, so the join waits for parts for ever. */
function joinThatWaits(): ArchDocument {
  return factoryDoc(
    [
      { id: 'src', label: 'Source', role: 'source', by: 'system', makes: 'task', sends: 'all' },
      { id: 'a', label: 'Lane A', by: 'agent', takes: 60 },
      { id: 'b', label: 'Lane B', by: 'person', takes: 60, workers: 1, hours: 'closed' },
      { id: 'join', label: 'Join', by: 'code', joins: true },
      { id: 'end', label: 'End', by: 'system' },
    ],
    [
      { id: 'e1', from: 'src', to: 'a' },
      { id: 'e2', from: 'src', to: 'b' },
      { id: 'e3', from: 'a', to: 'join' },
      { id: 'e4', from: 'b', to: 'join' },
      { id: 'e5', from: 'join', to: 'end' },
    ],
  )
}

const three = scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 3 }] })

/** A desk that never opens. */
function closedDesk(): ArchDocument {
  return factoryDoc(
    [
      { id: 'src', label: 'Source', role: 'source', by: 'system', makes: 'task' },
      { id: 'desk', label: 'Desk', by: 'person', workers: 1, takes: 60, hours: 'closed' },
      { id: 'end', label: 'End', by: 'system' },
    ],
    [
      { id: 'e1', from: 'src', to: 'desk' },
      { id: 'e2', from: 'desk', to: 'end' },
    ],
  )
}

/** Two shapes that share one diagram inside, each fed by its own source. `inner`: what the shared diagram holds. */
function twoDoors(inner: { shapes: ShapeSpec[]; connectors: ConnectorSpec[] }, more: ConnectorSpec[] = []): ArchDocument {
  return factoryDoc(
    [
      { id: 'src1', label: 'Changes', role: 'source', by: 'system', makes: 'task', every: 300, varies: 1 },
      { id: 'src2', label: 'More changes', role: 'source', by: 'system', makes: 'task', every: 200, varies: 1 },
      { id: 'first', label: 'Build', by: 'code', inside: 'in' },
      { id: 'second', label: 'Build again', by: 'code', inside: 'in' },
      { id: 'ok', label: 'Shipped', by: 'system' },
    ],
    [
      { id: 'd1', from: 'src1', to: 'first' },
      { id: 'd2', from: 'src2', to: 'second' },
      { id: 'd3', from: 'first', to: 'ok' },
      { id: 'd4', from: 'second', to: 'ok' },
      ...more,
    ],
    { in: inner },
  )
}

/* ------------------------------------------------------------------- servedBy */

describe('servedBy: who a waiting place\'s line is for (10.3)', () => {
  it('is the shape the waiting place\'s hand-off leads to, and null for any other shape', () => {
    const { run, graph } = read(docOf(batchWithInbox()), day)
    expect(servedBy(run, graph, 'inbox')).toBe('reviewer')
    expect(servedBy(run, graph, 'reviewer')).toBeNull()
    expect(servedBy(run, graph, 'step')).toBeNull()
    expect(servedBy(run, graph, 'mails')).toBeNull()
    expect(servedBy(run, graph, 'not a shape')).toBeNull()
    // A kept run has the same totals by shape: it reads the same.
    expect(servedBy({ stations: run.stations }, graph, 'inbox')).toBe('reviewer')
  })

  it('is, of several, the one that took most of the work', () => {
    const queue = (connectors: ConnectorSpec[]): ArchDocument =>
      factoryDoc(
        [
          { id: 'src', label: 'Source', role: 'source', by: 'system', makes: 'task', every: 120, varies: 1 },
          { id: 'queue', label: 'Queue', role: 'wait', by: 'system' },
          { id: 'a', label: 'Desk A', by: 'person', workers: 1, takes: 60 },
          { id: 'b', label: 'Desk B', by: 'person', workers: 1, takes: 60 },
          { id: 'end', label: 'End', by: 'system' },
        ],
        [{ id: 'e1', from: 'src', to: 'queue' }, ...connectors, { id: 'e4', from: 'a', to: 'end' }, { id: 'e5', from: 'b', to: 'end' }],
      )
    const toA: ConnectorSpec = { id: 'qa', from: 'queue', to: 'a' }
    const toB: ConnectorSpec = { id: 'qb', from: 'queue', to: 'b' }
    for (const connectors of [
      [toA, toB],
      [toB, toA],
    ]) {
      const { run, graph } = read(queue(connectors), day)
      const a = run.stations.a.arrived
      const b = run.stations.b.arrived
      expect(a).not.toBe(b)
      expect(servedBy(run, graph, 'queue')).toBe(a > b ? 'a' : 'b')
    }
  })

  it('is null for a waiting place that nothing leaves', () => {
    const { run, graph } = read(
      factoryDoc(
        [
          { id: 'src', label: 'Source', role: 'source', by: 'system', makes: 'task', every: 600 },
          { id: 'queue', label: 'Queue', role: 'wait', by: 'system' },
        ],
        [{ id: 'e1', from: 'src', to: 'queue' }],
      ),
      day,
    )
    expect(servedBy(run, graph, 'queue')).toBeNull()
  })
})

/* ----------------------------------------------------------------- endedBadly */

describe('endedBadly: work ended failed at a shape', () => {
  it('says how many of what kind ended where, that nothing leaves the shape for the outcome, and brings Build\'s finding', () => {
    const { list, cases } = read(docOf(batchWithInbox()), week)
    const found = of(list, 'endedBadly')
    expect(found).toHaveLength(1)
    const rejected = casesWith(cases, (one) => one.fate === 'failed' && one.at === 'step' && one.outcome === 'rejected')
    expect(rejected.length).toBeGreaterThan(1)
    expect(found[0]).toEqual({
      id: 'endedBadly:step:rejected',
      code: 'endedBadly',
      level: 'bad',
      say: `${rejected.length} events were rejected at Explain the exceptions. Nothing leaves Explain the exceptions for rejected, so the work stops there.`,
      at: 'step',
      cases: rejected,
      advice: { code: 'badEndsHere', at: { node: 'step' }, outcome: 'rejected' },
    })
    expect(found[0].say).toMatchInlineSnapshot(`"43 events were rejected at Explain the exceptions. Nothing leaves Explain the exceptions for rejected, so the work stops there."`)
    // It is the first of the list: the worst first.
    expect(list[0]).toBe(found[0])
  })

  it('leaves the second sentence and the advice out when a hand-off asks for the outcome', () => {
    // A hand-off asks for "rejected" and takes only pull requests: the events still end there, and a way on is drawn.
    const spec = batchWithInbox()
    const { list, run } = read(factoryDoc(spec.shapes, [...spec.connectors, { id: 'no', from: 'step', to: 'sent', on: 'rejected', only: 'pull-request' }]), week)
    expect(run.totals.failed).toBeGreaterThan(0)
    const found = of(list, 'endedBadly')
    expect(found).toHaveLength(1)
    expect(found[0].say).toMatchInlineSnapshot(`"43 events were rejected at Explain the exceptions."`)
    expect(found[0].advice).toBeUndefined()
  })

  it('says nothing where no work ended failed', () => {
    // The same line with a way on for what is rejected; and a line where nothing can fail.
    const spec = batchWithInbox()
    const mended = read(factoryDoc(spec.shapes, [...spec.connectors, { id: 'no', from: 'step', to: 'sent', on: 'rejected' }]), week)
    expect(mended.run.totals.failed).toBe(0)
    expect(of(mended.list, 'endedBadly')).toEqual([])
    expect(of(read(docOf(lineWithReviewer()), week).list, 'endedBadly')).toEqual([])
  })

  it('has one finding for each shape and bad outcome, the most work first, each with an id of its own', () => {
    const { list, cases } = read(
      factoryDoc(
        [
          { id: 'src', label: 'Source', role: 'source', by: 'system', makes: 'task', every: 300, varies: 1 },
          { id: 'a', label: 'Check', by: 'code', takes: 10, outcomes: { ok: 0.5, failed: 0.3, rejected: 0.2 } },
          { id: 'b', label: 'Gate', by: 'code', takes: 10, outcomes: { ok: 0.9, denied: 0.1 } },
          { id: 'end', label: 'End', by: 'system' },
        ],
        [
          { id: 'e1', from: 'src', to: 'a' },
          { id: 'e2', from: 'a', to: 'b', on: 'ok' },
          { id: 'e3', from: 'b', to: 'end', on: 'ok' },
        ],
      ),
      week,
    )
    const found = of(list, 'endedBadly')
    expect(found.map((one) => one.id).sort()).toEqual(['endedBadly:a:failed', 'endedBadly:a:rejected', 'endedBadly:b:denied'])
    const counts = found.map((one) => one.cases?.length ?? 0)
    expect(counts).toEqual([...counts].sort((x, y) => y - x))
    for (const one of found) {
      const [, at, outcome] = one.id.split(':')
      expect(one.cases).toEqual(casesWith(cases, (work) => work.fate === 'failed' && work.at === at && work.outcome === outcome))
    }
    const byId = new Map(found.map((one) => [one.id, one]))
    expect(byId.get('endedBadly:a:failed')?.say).toMatchInlineSnapshot(`"423 tasks ended at Check, failed. Nothing leaves Check for failed, so the work stops there."`)
    expect(byId.get('endedBadly:a:rejected')?.say).toMatchInlineSnapshot(`"297 tasks were rejected at Check. Nothing leaves Check for rejected, so the work stops there."`)
    expect(byId.get('endedBadly:b:denied')?.say).toMatchInlineSnapshot(`"82 tasks were denied at Gate. Nothing leaves Gate for denied, so the work stops there."`)
    // Advice names the shape and the outcome: the two rows of one shape bring the same
    // place, each with its own outcome, which is the last part of its id.
    expect(byId.get('endedBadly:a:failed')?.advice).toEqual({ code: 'badEndsHere', at: { node: 'a' }, outcome: 'failed' })
    expect(byId.get('endedBadly:a:rejected')?.advice).toEqual({ code: 'badEndsHere', at: { node: 'a' }, outcome: 'rejected' })
    expect(byId.get('endedBadly:b:denied')?.advice).toEqual({ code: 'badEndsHere', at: { node: 'b' }, outcome: 'denied' })
    for (const one of found) expect(one.id.endsWith(`:${one.advice?.outcome}`), one.id).toBe(true)
  })

  it('brings, at a shape with two bad outcomes and no way on for either, the fix of each row\'s own outcome', () => {
    // A line with an agent before the check, so that Build offers "Send … back to Coding agent" for each outcome.
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'pull-request', every: 600, varies: 1 },
        { id: 'agent', label: 'Coding agent', by: 'agent', takes: 60, laps: 3 },
        { id: 'ci', label: 'CI pipeline', by: 'code', takes: 30, outcomes: { passed: 0.5, failed: 0.2, rejected: 0.3 } },
        { id: 'end', label: 'Merged', by: 'system' },
      ],
      [
        { id: 'e1', from: 'src', to: 'agent' },
        { id: 'e2', from: 'agent', to: 'ci' },
        { id: 'e4', from: 'ci', to: 'end', on: 'passed' },
      ],
    )
    const { list, graph } = read(doc, week)
    const found = of(list, 'endedBadly')
    expect(found.map((one) => one.id).sort()).toEqual(['endedBadly:ci:failed', 'endedBadly:ci:rejected'])
    const labels = new Map<string, string>()
    for (const one of found) {
      const advice = one.advice
      if (!advice) throw new Error(`${one.id} brings its advice`)
      expect(advice.at).toEqual({ node: 'ci' })
      labels.set(advice.outcome ?? '', fixesFor(advice.code, advice.at, doc, graph, advice.outcome)[0]?.label)
    }
    expect(labels.get('failed')).toBe('Send failed work back to Coding agent')
    expect(labels.get('rejected')).toBe('Send rejected work back to Coding agent')
    // Without the outcome both rows would bring the fixes of advice's first row there: that is what the field is for.
    expect(fixesFor('badEndsHere', { node: 'ci' }, doc, graph)[0]?.label).toBe('Send failed work back to Coding agent')
  })

  it('counts pieces of work, as cases() does: work gathered into a batch counts by what became of the batch', () => {
    const { list, cases, run } = read(
      factoryDoc(
        [
          { id: 'src', label: 'Signals', role: 'source', by: 'system', makes: 'signal', every: 600, varies: 0 },
          { id: 'batch', label: 'Batch', role: 'wait', by: 'system', gathers: 3 },
          { id: 'check', label: 'Check', by: 'code', takes: 30, outcomes: { failed: 1 } },
          { id: 'end', label: 'End', by: 'system' },
        ],
        [
          { id: 'e1', from: 'src', to: 'batch' },
          { id: 'e2', from: 'batch', to: 'check' },
          { id: 'e3', from: 'check', to: 'end', on: 'passed' },
        ],
      ),
      day,
    )
    const failed = casesWith(cases, (one) => one.fate === 'failed')
    const visits = run.stations.check.outcomes.failed
    // Three signals are one visit of their batch.
    expect(failed.length).toBeGreaterThan(visits)
    const [found] = of(list, 'endedBadly')
    expect(found.cases).toEqual(failed)
    expect(found.say).toBe(`${failed.length} signals ended at Check, failed. Nothing leaves Check for failed, so the work stops there.`)
    expect(found.say).toMatchInlineSnapshot(`"48 signals ended at Check, failed. Nothing leaves Check for failed, so the work stops there."`)
  })

  it('counts the copies of a shared shape together, says where they are, and names the shapes the work stops at (4.7, I3)', () => {
    // Both doorways without a way on for what fails inside: the work stops at the doorway it is inside of.
    const spec = doorway()
    const none = read(factoryDoc(spec.shapes, spec.connectors.filter((one) => one.id !== 'd4' && one.id !== 'd5'), spec.inner), week)
    const found = of(none.list, 'endedBadly')
    expect(found).toHaveLength(1)
    const inFirst = casesWith(none.cases, (one) => one.fate === 'failed' && one.at === 'first/test').length
    const inSecond = casesWith(none.cases, (one) => one.fate === 'failed' && one.at === 'second/test').length
    expect(inFirst).toBeGreaterThan(1)
    expect(inSecond).toBeGreaterThan(1)
    const mostInFirst = inFirst >= inSecond
    const where = mostInFirst ? `Build (${inFirst}) and Build again (${inSecond})` : `Build again (${inSecond}) and Build (${inFirst})`
    const stops = mostInFirst ? 'Build or Build again' : 'Build again or Build'
    expect(found[0].say).toBe(`${inFirst + inSecond} tasks ended at Test, inside ${where}, failed. Nothing leaves ${stops} for failed, so the work stops there.`)
    expect(found[0].say).toMatchInlineSnapshot(`"200 tasks ended at Test, inside Build (105) and Build again (95), failed. Nothing leaves Build or Build again for failed, so the work stops there."`)
    expect(found[0].id).toBe('endedBadly:in#test:failed')
    // Of several copies, the one with most; and Build's finding is the doorway's, where the fix is.
    expect(found[0].at).toBe(mostInFirst ? 'first/test' : 'second/test')
    expect(found[0].advice).toEqual({ code: 'badEndsHere', at: { node: mostInFirst ? 'first' : 'second' }, outcome: 'failed' })
    expect(found[0].cases).toHaveLength(inFirst + inSecond)

    // Only the second doorway without one: work ends in that copy alone.
    const one = read(factoryDoc(spec.shapes, spec.connectors.filter((link) => link.id !== 'd5'), spec.inner), week)
    const [only] = of(one.list, 'endedBadly')
    expect(only.say).toMatchInlineSnapshot(`"95 tasks ended at Test, inside Build again, failed. Nothing leaves Build again for failed, so the work stops there."`)
    expect(only.cases).toEqual(casesWith(one.cases, (work) => work.fate === 'failed' && work.at === 'second/test'))
    expect(only.at).toBe('second/test')
    expect(only.advice).toEqual({ code: 'badEndsHere', at: { node: 'second' }, outcome: 'failed' })

    // As the fixture is drawn, what fails inside leaves by the doorway's own hand-off: nothing ended failed.
    expect(of(read(docOf(spec), week).list, 'endedBadly')).toEqual([])
  })

  it('says of work that ended over budget where it ended and no more: the budget stopped it, not the drawing', () => {
    // A line whose budget runs out, and whose check also fails with no way on: the two ways of ending, side by side.
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'pull-request', every: 60 },
        { id: 'agent', label: 'Coding agent', by: 'agent', takes: 10, cost: 1 },
        { id: 'ci', label: 'CI pipeline', by: 'code', takes: 5, outcomes: { passed: 0.5, failed: 0.5 } },
        { id: 'end', label: 'Merged', by: 'system' },
        { id: 'cap', label: 'Budget', role: 'none', budget: 30 },
      ],
      [
        { id: 'e1', from: 'src', to: 'agent' },
        { id: 'e2', from: 'agent', to: 'ci' },
        { id: 'e3', from: 'ci', to: 'end', on: 'passed' },
      ],
    )
    const { list, cases, graph } = read(doc, scenario({ load: 'stream', clock: { lasts: 2 * HOUR } }))
    const over = of(list, 'endedBadly').filter((one) => one.id.endsWith(':overBudget'))
    expect(over.length).toBeGreaterThan(0)
    for (const one of over) {
      const ended = casesWith(cases, (work) => work.fate === 'failed' && work.outcome === 'overBudget' && work.at === one.at)
      expect(ended.length).toBeGreaterThan(0)
      expect(one.cases).toEqual(ended)
      expect(one.say).toBe(`${ended.length} pull ${ended.length === 1 ? 'request' : 'requests'} ended at ${graph.stations.get(one.at ?? '')?.label}, over budget.`)
      expect(one.advice).toBeUndefined()
    }
    expect(over.map((one) => one.say)).toMatchInlineSnapshot(`
      [
        "91 pull requests ended at Tickets, over budget.",
        "1 pull request ended at CI pipeline, over budget.",
      ]
    `)
    expect(over.reduce((sum, one) => sum + (one.cases?.length ?? 0), 0)).toBeGreaterThan(10)
    // What failed at the check with no way on keeps its second sentence and brings Build's fix.
    const failed = list.find((one) => one.id === 'endedBadly:ci:failed')
    expect(failed?.say).toMatchInlineSnapshot(`"19 pull requests ended at CI pipeline, failed. Nothing leaves CI pipeline for failed, so the work stops there."`)
    expect(failed?.cases).toEqual(casesWith(cases, (work) => work.fate === 'failed' && work.outcome === 'failed' && work.at === 'ci'))
    expect(failed?.advice).toEqual({ code: 'badEndsHere', at: { node: 'ci' }, outcome: 'failed' })
  })
})

/* --------------------------------------------------------------------- notMet */

describe('notMet: an expectation is not met', () => {
  const expects: Scenario['expects'] = [
    { measure: 'leadTimeSlow', is: 'under', value: HOUR },
    { measure: 'waiting', at: { node: 'reviewer' }, is: 'under', value: DAY, say: 'nobody waits for review longer than a day.' },
    { measure: 'done', is: 'over', value: 10 },
    { measure: 'busy', at: { node: 'merged' }, is: 'under', value: 0.5 },
    { measure: 'cost', is: 'under', value: 1 },
  ]

  it('has one finding for each expectation that is not met, and none for one that is met or cannot be said', () => {
    const { list, run } = read(docOf(lineWithReviewer()), { ...week, expects })
    expect(run.checks.map((entry) => entry.passed)).toEqual([false, false, true, null, false])
    const found = of(list, 'notMet')
    expect(found.map((one) => one.id)).toEqual(['notMet:0', 'notMet:1', 'notMet:4'])
    expect(found.every((one) => one.level === 'bad')).toBe(true)
    expect(found[0].say).toMatchInlineSnapshot(`"Expected: Lead time of the slow ones under 1 h. Lead time of the slow ones was 2.8 days, over 1 h."`)
    // The sentence the expectation was written with, and the measure at its shape.
    expect(found[1].say).toMatchInlineSnapshot(`"Expected: nobody waits for review longer than a day. Longest wait at Reviewer was 3.5 days, over 1 day."`)
    expect(found[2].say).toMatchInlineSnapshot(`"Expected: Cost under $1. Cost was $384.15, over $1."`)
    // The shape it is about, where it is about one.
    expect(found.map((one) => one.at)).toEqual([undefined, 'reviewer', undefined])
    expect(found.every((one) => one.cases === undefined && one.advice === undefined)).toBe(true)
  })

  it('says "under" of an expectation that asks for more', () => {
    const { list } = read(docOf(lineWithReviewer()), { ...week, expects: [{ measure: 'done', is: 'over', value: 100_000 }] })
    expect(says(list, 'notMet')).toMatchInlineSnapshot(`
      [
        "Expected: Done over 100,000. Done was 113, under 100,000.",
      ]
    `)
  })

  it('says nothing when every expectation is met, and nothing of one piece of work', () => {
    const met = read(docOf(lineWithReviewer()), { ...week, expects: [{ measure: 'done', is: 'over', value: 10 }] })
    expect(met.run.checks[0].passed).toBe(true)
    expect(of(met.list, 'notMet')).toEqual([])
    const { run, graph, reader, cases } = read(docOf(lineWithReviewer()), { ...week, expects })
    expect(of(findingsOf(run, graph, reader, { caseId: cases[0].case }), 'notMet')).toEqual([])
  })

  it('names the copy that did worst, of a shape several shapes share (4.7)', () => {
    const { list, run } = read(docOf(doorway()), { ...week, expects: [{ measure: 'cost', at: { node: 'build', diagram: 'in' }, is: 'under', value: 1 }] })
    const costs = { first: run.stations['first/build'].cost, second: run.stations['second/build'].cost }
    const worst = costs.second > costs.first ? 'second' : 'first'
    const [found] = of(list, 'notMet')
    expect(found.at).toBe(`${worst}/build`)
    expect(found.say.startsWith(`Expected: Cost at Compile under $1. Cost at Compile, inside ${worst === 'first' ? 'Build' : 'Build again'} was `)).toBe(true)
    expect(found.say).toMatchInlineSnapshot(`"Expected: Cost at Compile under $1. Cost at Compile, inside Build was $1,530, over $1."`)
  })
})

/* -------------------------------------------------------------------- stopped */

describe('stopped: the run stalled or outgrew a limit', () => {
  it('says that nothing could move any more, and what the work where most of it stands is held for', () => {
    const { list, run, cases } = read(joinThatWaits(), three)
    expect(run.stopped).toBe('stalled')
    expect(of(list, 'stopped')).toEqual([
      {
        id: 'stopped',
        code: 'stopped',
        level: 'bad',
        say: 'The run stopped because nothing could move any more. 3 pieces of work are held at Join for parts that never came.',
        at: 'join',
        cases: cases.map((one) => one.case),
      },
    ])
    // A run that stopped has said what is still inside, and where.
    expect(of(list, 'stillOpen')).toEqual([])
  })

  it('says that work stands in line where nothing takes it', () => {
    const { list, run } = read(closedDesk(), three)
    expect(run.stopped).toBe('stalled')
    expect(says(list, 'stopped')).toEqual(['The run stopped because nothing could move any more. 3 pieces of work are in line at Desk, where nothing takes them.'])
    expect(of(list, 'stillOpen')).toEqual([])
  })

  it('says that a run grew too big, with how much work was still inside', () => {
    const { list, run, cases } = read(docOf(lineWithReviewer()), week, { limits: { spans: 2000 } })
    expect(run.stopped).toBe('tooBig')
    const open = casesWith(cases, (one) => one.fate === 'open')
    expect(open.length).toBeGreaterThan(1)
    const [found] = of(list, 'stopped')
    expect(found.say).toBe(`The run stopped because it grew too big to work out whole. ${open.length} pieces of work were still inside.`)
    expect(found.say).toMatchInlineSnapshot(`"The run stopped because it grew too big to work out whole. 87 pieces of work were still inside."`)
    expect(found.cases).toEqual(open)
    expect(found.level).toBe('bad')
    expect(of(list, 'stillOpen')).toEqual([])
  })

  it('names the shape one piece of work kept coming back to, when a loop is why it grew too big', () => {
    const loop = factoryDoc(
      [
        { id: 'src', label: 'Source', role: 'source', by: 'system', makes: 'task' },
        { id: 'think', label: 'Think', by: 'agent', takes: 60 },
        { id: 'act', label: 'Act', by: 'agent', takes: 60, outcomes: { again: 1 } },
      ],
      [
        { id: 'e1', from: 'src', to: 'think' },
        { id: 'e2', from: 'think', to: 'act' },
        { id: 'e3', from: 'act', to: 'think', on: 'again' },
      ],
    )
    const { list, run } = read(loop, scenario({ load: 'stream', starts: [{ at: { node: 'src' }, when: 0, count: 2 }], clock: { lasts: 30 * DAY } }), { limits: { spans: 400 } })
    expect(run.stopped).toBe('tooBig')
    const [found] = of(list, 'stopped')
    expect(found.say).toMatchInlineSnapshot(`"The run stopped because it grew too big to work out whole. Task 2 came to Think 96 times."`)
    expect(['think', 'act']).toContain(found.at)
    expect(found.cases).toHaveLength(1)
  })

  it('says nothing of a run that ended or whose time was up', () => {
    expect(of(read(docOf(lineWithReviewer())).list, 'stopped')).toEqual([])
    const timeUp = read(docOf(lineWithReviewer()), week)
    expect(timeUp.run.stopped).toBe('timeUp')
    expect(of(timeUp.list, 'stopped')).toEqual([])
  })
})

/* ------------------------------------------------------------------ waitsMost */

describe('waitsMost: waiting at one shape is a tenth or more of all lead time', () => {
  it('says how long work stood in line there, how many at most, and its share of all the waiting', () => {
    const { list } = read(docOf(lineWithReviewer()), week)
    const found = of(list, 'waitsMost')
    expect(found).toHaveLength(1)
    expect(found[0].say).toMatchInlineSnapshot(`"Work stood in line at Reviewer for 3.5 days at the longest, with up to 275 waiting. 100% of all the waiting in this run was here."`)
    expect(found[0]).toMatchObject({ id: 'waitsMost:reviewer', code: 'waitsMost', level: 'warn', at: 'reviewer' })
  })

  it('names who the line is for at a waiting place, as servedBy does', () => {
    const { list, run, graph } = read(docOf(batchWithInbox()), day)
    const found = of(list, 'waitsMost').find((one) => one.at === 'inbox')
    expect(found?.say).toMatchInlineSnapshot(`"Work waited in Inbox for Reviewer for 12 min at the longest, with up to 2 waiting. 100% of all the waiting in this run was here."`)
    expect(servedBy(run, graph, 'inbox')).toBe('reviewer')
  })

  it('fires from a tenth of all lead time, one finding for each such shape, the longest line first', () => {
    const { list, run, cases } = read(docOf(batchWithInbox()), week)
    const lead = cases.reduce((sum, one) => sum + Math.max(0, (one.ended ?? run.ended) - one.born), 0)
    const found = of(list, 'waitsMost')
    const said = new Set(found.map((one) => one.at))
    // The step's line and the inbox's are both long in a week; every other shape is under the tenth.
    expect([...said]).toEqual(['step', 'inbox'])
    for (const [id, row] of Object.entries(run.stations)) expect(row.waited >= THRESHOLDS.lineShare * lead, id).toBe(said.has(id))
    const waited = found.map((one) => run.stations[one.at as string].waited)
    expect(waited).toEqual([...waited].sort((a, b) => b - a))
    expect(new Set(found.map((one) => one.id)).size).toBe(found.length)
    expect(found.map((one) => one.say)).toMatchInlineSnapshot(`
      [
        "Work stood in line at Explain the exceptions for 18 h at the longest, with up to 60 waiting. 88% of all the waiting in this run was here.",
        "Work waited in Inbox for Reviewer for 16 h at the longest, with up to 4 waiting. 12% of all the waiting in this run was here.",
      ]
    `)
  })

  it('says nothing where nothing waits', () => {
    // One piece of work on a Monday morning waits for nobody.
    expect(read(docOf(lineWithReviewer())).list).toEqual([])
  })

  it('says of one piece of work where it stood itself, with its share of its own time', () => {
    // Sent on a Friday at 18:00, it waits for the reviewer over the weekend.
    const { list, cases } = read(docOf(lineWithReviewer()), scenario({ clock: { day: 4, hour: 18 } }))
    expect(cases).toHaveLength(1)
    expect(of(list, 'waitsMost')).toEqual([
      {
        id: 'waitsMost:reviewer',
        code: 'waitsMost',
        level: 'warn',
        say: expect.any(String),
        at: 'reviewer',
        cases: [cases[0].case],
      },
    ])
    expect(says(list, 'waitsMost')).toMatchInlineSnapshot(`
      [
        "Pull request 1 stood in line at Reviewer for 2.6 days, 99% of its 2.6 days.",
      ]
    `)
  })

  it('sees the line for a machine at the machines, for the whole run and for one piece of work (R7)', () => {
    // Three tasks at once for an agent with no limit that works on the one machine there is.
    const { list, run, graph, reader, cases } = read(
      factoryDoc(
        [
          { id: 'src', label: 'Source', role: 'source', by: 'system', makes: 'task' },
          { id: 'agent', label: 'Agent', by: 'agent', takes: 600 },
          { id: 'pool', label: 'Machines', by: 'system', workers: 1 },
          { id: 'end', label: 'End', by: 'system' },
        ],
        [
          { id: 'e1', from: 'src', to: 'agent' },
          { id: 'use', from: 'agent', to: 'pool', role: 'uses' },
          { id: 'e2', from: 'agent', to: 'end' },
        ],
      ),
      scenario({ load: 'stream', starts: [{ at: { node: 'src' }, when: 0, count: 3 }], clock: { lasts: HOUR } }),
    )
    expect(run.stations.pool.waited).toBeGreaterThan(0)
    const [whole] = of(list, 'waitsMost')
    expect(whole.at).toBe('pool')
    expect(whole.say).toMatchInlineSnapshot(`"Work stood in line at Machines for 20 min at the longest, with up to 2 waiting. 100% of all the waiting in this run was here."`)
    // The last of the three waited for the two before it.
    const last = cases[cases.length - 1]
    const [own] = of(findingsOf(run, graph, reader, { caseId: last.case }), 'waitsMost')
    expect(own.at).toBe('pool')
    expect(own.say.startsWith(`${last.name} stood in line at Machines for `)).toBe(true)
    expect(own.say).toMatchInlineSnapshot(`"Task 3 stood in line at Machines for 20 min, 67% of its 30 min."`)
  })

  it('sees that line at the machines also where the use comes out of a shape inside another (the doors: `usesOf`, `goesTo`)', () => {
    // The same three tasks, with the agent inside "Team" and the use said to come out of the Agent
    // (`EdgeEnd.inside`): Team keeps the connector in its own list and uses nothing itself.
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Source', role: 'source', by: 'system', makes: 'task' },
        { id: 'w', label: 'Team', inside: 'in' },
        { id: 'pool', label: 'Machines', by: 'system', workers: 1 },
        { id: 'end', label: 'End', by: 'system' },
      ],
      [
        { id: 'e1', from: 'src', to: 'w' },
        { id: 'use', from: 'w', to: 'pool', role: 'uses' },
        { id: 'e2', from: 'w', to: 'end' },
      ],
      {
        in: {
          shapes: [
            { id: 'first', label: 'Intake', by: 'system', takes: 1 },
            { id: 'agent', label: 'Agent', by: 'agent', takes: 600 },
          ],
          connectors: [{ id: 'i1', from: 'first', to: 'agent' }],
        },
      },
    )
    doc.edges.use.source.inside = 'agent'
    const { list, run, graph, reader, cases } = read(doc, scenario({ load: 'stream', starts: [{ at: { node: 'src' }, when: 0, count: 3 }], clock: { lasts: HOUR } }))
    expect(graph.problems).toEqual([])
    expect(graph.stations.get('w/agent')?.uses).toEqual([])
    expect(graph.stations.get('w/agent')?.outer?.uses).toEqual(['use'])
    // The work is held at the Agent inside, for a machine: the record has it there, and the engine counts the wait at the machines.
    expect(run.spans.some((span) => span.kind === 'hold' && span.reason === 'machine' && span.at === 'w/agent')).toBe(true)
    expect(run.stations.pool.waited).toBeGreaterThan(0)
    const [whole] = of(list, 'waitsMost')
    expect(whole.at).toBe('pool')
    // One piece of work: its own hold is followed from the shape inside to the lender of what that shape uses.
    const last = cases[cases.length - 1]
    const [own] = of(findingsOf(run, graph, reader, { caseId: last.case }), 'waitsMost')
    expect(own.at).toBe('pool')
    expect(own.say).toMatchInlineSnapshot(`"Task 3 stood in line at Machines for 20 min, 67% of its 30 min."`)
  })

  it('counts the copies of a shared shape together, and says where they are (4.7)', () => {
    const spec = doorway()
    const inner = spec.inner?.in
    if (!inner) throw new Error('the fixture "a doorway" has a diagram inside')
    const slow = { shapes: inner.shapes.map((shape) => (shape.id === 'build' ? { ...shape, workers: 1, takes: 400 } : shape.id === 'test' ? { ...shape, outcomes: {} } : shape)), connectors: inner.connectors }
    const { list, run } = read(twoDoors(slow), day)
    expect(run.stations['first/build'].waited).toBeGreaterThan(0)
    expect(run.stations['second/build'].waited).toBeGreaterThan(0)
    const found = of(list, 'waitsMost')
    expect(found).toHaveLength(1)
    expect(found[0].id).toBe('waitsMost:in#build')
    expect(found[0].say).toMatchInlineSnapshot(`"Work stood in line at Compile, inside Build again and Build for 3.5 h at the longest, with up to 56 waiting. 100% of all the waiting in this run was here."`)
    // Of several copies, the one with most.
    expect(found[0].at).toBe(run.stations['first/build'].waited >= run.stations['second/build'].waited ? 'first/build' : 'second/build')
  })
})

/* ------------------------------------------------------------------ stillOpen */

describe('stillOpen: work was inside when the run stopped', () => {
  it('says how many, and how many of them stand where most of them do', () => {
    const { list, cases } = read(docOf(lineWithReviewer()), week)
    const open = casesWith(cases, (one) => one.fate === 'open')
    const there = casesWith(cases, (one) => one.fate === 'open' && one.at === 'reviewer')
    expect(there.length).toBeGreaterThan(1)
    expect(of(list, 'stillOpen')).toEqual([
      {
        id: 'stillOpen',
        code: 'stillOpen',
        level: 'warn',
        say: `${open.length} pieces of work were still in the factory when the run stopped, ${there.length === open.length ? 'all' : there.length} of them at Reviewer.`,
        at: 'reviewer',
        cases: open,
      },
    ])
    expect(says(list, 'stillOpen')).toMatchInlineSnapshot(`
      [
        "276 pieces of work were still in the factory when the run stopped, 275 of them at Reviewer.",
      ]
    `)
  })

  it('says nothing when all the work ended', () => {
    const { list, run } = read(docOf(lineWithReviewer()))
    expect(run.totals.open).toBe(0)
    expect(of(list, 'stillOpen')).toEqual([])
  })

  it('says nothing of a record that is still being worked out, and at its end what the whole run says', () => {
    const graph = readFactory(docOf(lineWithReviewer()))
    const growing = startSimulation(graph, week)
    growing.advance(2 * DAY)
    expect(growing.done).toBe(false)
    const early = findingsOf(growing.run, graph, readRun(growing.run, graph))
    expect(of(early, 'stillOpen')).toEqual([])
    expect(of(early, 'stopped')).toEqual([])
    while (!growing.done) growing.advance(Infinity)
    const whole = simulate(graph, week)
    expect(findingsOf(growing.run, graph, readRun(growing.run, graph))).toEqual(findingsOf(whole, graph, readRun(whole, graph)))
  })
})

/* ---------------------------------------------------------------- heldMachine */

describe('heldMachine: a unit was in use through a wait for an answer of an hour or more', () => {
  it('says who kept which unit, for how long at the longest and at what cost, and brings the call to let go of', () => {
    const { list, run, doc, graph } = read(batchOnComputers(), week)
    const found = of(list, 'heldMachine')
    expect(found).toHaveLength(1)
    expect(found[0].say).toMatchInlineSnapshot(`"Explain the exceptions kept a Cloud computer for 17 h while it waited for an answer: $8.26. If the ask frees its place, the computer goes back."`)
    expect(found[0]).toMatchObject({ id: 'heldMachine:step', code: 'heldMachine', level: 'warn', at: 'step', advice: { code: 'heldMachine', at: { edge: 'ask' } } })
    // The pieces of work it is about each made an ask that took an hour or more.
    const long = new Set(run.items.filter((item) => item.call && Math.min(item.ended ?? run.ended, run.ended) - item.born >= THRESHOLDS.heldMachine).map((item) => item.case))
    expect(found[0].cases?.length).toBeGreaterThan(0)
    for (const id of found[0].cases ?? []) expect(long.has(id)).toBe(true)
    // Build's fix for it, by the place the finding brings.
    const advice = found[0].advice
    if (!advice) throw new Error('the finding brings the call')
    expect(fixesFor(advice.code, advice.at, doc, graph).map((fix) => fix.label)).toEqual(['Free its place while it waits'])
  })

  it('says nothing when the ask lets go, when no answer takes an hour, and when nothing is used', () => {
    // The caller lets go of its computer while it waits.
    expect(of(read(batchOnComputers(true), week).list, 'heldMachine')).toEqual([])
    // A working day: the reviewer is there, and no answer takes an hour.
    const short = read(batchOnComputers(), day)
    expect(short.run.items.some((item) => item.call && (item.ended ?? short.run.ended) - item.born >= THRESHOLDS.heldMachine)).toBe(false)
    expect(of(short.list, 'heldMachine')).toEqual([])
    // The fixture as it is: the step waits as long, and uses nothing.
    expect(of(read(docOf(batchWithInbox()), week).list, 'heldMachine')).toEqual([])
  })

  it('names the call with its diagram when it is inside a shape', () => {
    const { list, doc, graph } = read(
      factoryDoc(
        [
          { id: 'src', label: 'Requests', role: 'source', by: 'system', makes: 'request', every: 1800, varies: 1 },
          { id: 'team', label: 'Team', by: 'agent', inside: 'in' },
          { id: 'end', label: 'End', by: 'system' },
        ],
        [
          { id: 'e1', from: 'src', to: 'team' },
          { id: 'e2', from: 'team', to: 'end' },
        ],
        {
          in: {
            shapes: [
              { id: 'worker', label: 'Worker', by: 'agent', workers: 4, takes: 120 },
              { id: 'pool', label: 'Sandboxes', by: 'system', workers: 10, costPerHour: 1 },
              { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' },
              { id: 'owner', label: 'Owner', by: 'person', workers: 1, takes: 300, hours: 'office', outcomes: { approved: 1 } },
            ],
            connectors: [
              { id: 'use', from: 'worker', to: 'pool', role: 'uses' },
              { id: 'ask', from: 'worker', to: 'inbox', role: 'call', carries: 'approval' },
              { id: 'serve', from: 'inbox', to: 'owner' },
            ],
          },
        },
      ),
      week,
    )
    const [found] = of(list, 'heldMachine')
    expect(found.say).toMatchInlineSnapshot(`"Worker kept a Sandbox for 16 h while it waited for an answer: $16.07. If the ask frees its place, the sandbox goes back."`)
    expect(found.at).toBe('team/worker')
    expect(found.advice).toEqual({ code: 'heldMachine', at: { edge: 'ask', diagram: 'in' } })
    expect(fixesFor('heldMachine', { edge: 'ask', diagram: 'in' }, doc, graph).map((fix) => fix.label)).toEqual(['Free its place while it waits'])
  })
})

/* ------------------------------------------------------------------ wentRound */

/** By the record: for each of the shapes given, the pieces of work that came to it on a lap after the first, and how many times. */
function cameBack(run: FactoryRun, at: readonly string[]): { pieces: Map<string, number>; times: Map<string, number> } {
  const cases = new Map<string, Set<number>>(at.map((id) => [id, new Set<number>()]))
  const visits = new Map<string, Set<string>>(at.map((id) => [id, new Set<string>()]))
  for (const span of run.spans) {
    if (span.kind === 'move' || span.via !== undefined || span.lap === undefined || span.lap <= 1) continue
    cases.get(span.at)?.add(span.case)
    visits.get(span.at)?.add(`${span.item}|${span.lap}`)
  }
  return { pieces: new Map([...cases].map(([id, set]) => [id, set.size])), times: new Map([...visits].map(([id, set]) => [id, set.size])) }
}

/** The copies a sentence names after "inside", in its order, each with the number beside it (1 when it has none). */
function besideCopies(say: string): Map<string, number> {
  const list = /, inside (.+?)\.(?: The most laps were \d+\.)?$/.exec(say)?.[1] ?? ''
  const copies = new Map<string, number>()
  for (const one of list.split(/, | and /)) {
    const found = /^(.+?)(?: \(([\d,]+)\))?$/.exec(one)
    if (found) copies.set(found[1], found[2] === undefined ? 1 : Number(found[2].replace(/,/g, '')))
  }
  return copies
}

describe('wentRound: a tenth or more of the work has a lap after the first', () => {
  it('says how many went round, by which way back most of them did, and the most laps', () => {
    const { list, cases } = read(busyFactory(), week)
    const found = of(list, 'wentRound')
    expect(found).toHaveLength(1)
    expect(found[0].say).toMatchInlineSnapshot(`"158 pieces of work went round again, most of them from CI pipeline back to Coding agent. The most laps were 4."`)
    expect(found[0]).toMatchObject({ id: 'wentRound', code: 'wentRound', level: 'warn', at: 'ci' })
    const round = found[0].cases ?? []
    expect(found[0].say.startsWith(`${round.length} pieces of work`)).toBe(true)
    expect(round.length).toBeGreaterThanOrEqual(THRESHOLDS.roundShare * cases.length)
    // Every one of them has rework by the engine's own count.
    const laps = new Map(cases.map((one) => [one.case, one.laps]))
    for (const id of round) expect(laps.get(id)).toBeGreaterThan(0)
  })

  it('says of every piece of work the run\'s finding lists that it went round, when it is asked alone', () => {
    const { list, run, graph, reader, cases } = read(busyFactory(), day)
    const round = of(list, 'wentRound')[0].cases ?? []
    expect(round.length).toBeGreaterThan(1)
    for (const work of cases) {
      const own = of(findingsOf(run, graph, reader, { caseId: work.case }), 'wentRound')
      expect(own.length, work.name).toBe(round.includes(work.case) ? 1 : 0)
      if (own.length > 0) expect(own[0].say.startsWith(`${work.name} went round again`)).toBe(true)
    }
  })

  it('fires from a tenth of the work and not under it', () => {
    const little = read(reworkLine(0.03), week)
    const some = casesWith(little.cases, (one) => one.laps > 0)
    expect(some.length).toBeGreaterThan(0)
    expect(some.length).toBeLessThan(THRESHOLDS.roundShare * little.cases.length)
    expect(of(little.list, 'wentRound')).toEqual([])

    const much = read(reworkLine(0.3), week)
    const [found] = of(much.list, 'wentRound')
    // One way back: all of them went it.
    expect(found.say).toMatchInlineSnapshot(`"233 pieces of work went round again, from CI pipeline back to Coding agent. The most laps were 5."`)
    expect(found.cases).toEqual(casesWith(much.cases, (one) => one.laps > 0))
  })

  it('says nothing where no work came back to a shape', () => {
    const { list, run } = read(docOf(lineWithReviewer()), week)
    expect(run.totals.laps).toBe(0)
    expect(of(list, 'wentRound')).toEqual([])
  })

  it('says "most of them" only where over half took the way it names: of three ways back taken alike, how many took it', () => {
    // Three lanes, each with its own way back, and a router that sends a third of the work down each.
    const lanes = ['A', 'B', 'C']
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 600, varies: 1 },
        { id: 'router', label: 'Router', by: 'code', takes: 1 },
        ...lanes.flatMap((lane): ShapeSpec[] => [
          { id: `w${lane}`, label: `Worker ${lane}`, by: 'agent', takes: 60, laps: 6 },
          { id: `c${lane}`, label: `Check ${lane}`, by: 'code', takes: 30, outcomes: { passed: 0.6, failed: 0.4 } },
        ]),
        { id: 'end', label: 'Done', by: 'system' },
      ],
      [
        { id: 'e0', from: 'src', to: 'router' },
        ...lanes.flatMap((lane): ConnectorSpec[] => [
          { id: `r${lane}`, from: 'router', to: `w${lane}`, share: 1 },
          { id: `x${lane}`, from: `w${lane}`, to: `c${lane}` },
          { id: `p${lane}`, from: `c${lane}`, to: 'end', on: 'passed' },
          { id: `f${lane}`, from: `c${lane}`, to: `w${lane}`, on: 'failed' },
          { id: `g${lane}`, from: `w${lane}`, to: 'end', on: 'gaveUp' },
        ]),
      ],
    )
    const pinned: string[] = []
    for (const seed of [1, 2, 3]) {
      const { list, run } = read(doc, week, { seed })
      const [found] = of(list, 'wentRound')
      pinned.push(found.say)
      const said = /^([\d,]+) pieces of work went round again, ([\d,]+) of them from Check ([ABC]) back to Worker \3\. The most laps were \d\.$/.exec(found.say)
      expect(said, found.say).not.toBeNull()
      if (!said) continue
      // By the record: the pieces of work that came to that lane's worker again.
      const back = new Set<number>()
      for (const span of run.spans) if (span.kind !== 'move' && span.via === undefined && (span.lap ?? 1) > 1 && span.at === `w${said[3]}`) back.add(span.case)
      const all = Number(said[1].replace(/,/g, ''))
      expect(Number(said[2].replace(/,/g, ''))).toBe(back.size)
      expect(all).toBe(found.cases?.length)
      // No lane took over half of them, and the one named took most.
      expect(back.size * 2).toBeLessThanOrEqual(all)
      for (const lane of lanes) {
        const there = new Set<number>()
        for (const span of run.spans) if (span.kind !== 'move' && span.via === undefined && (span.lap ?? 1) > 1 && span.at === `w${lane}`) there.add(span.case)
        expect(there.size, lane).toBeLessThanOrEqual(back.size)
      }
      expect(found.at).toBe(`c${said[3]}`)
    }
    expect(pinned).toMatchInlineSnapshot(`
      [
        "281 pieces of work went round again, 102 of them from Check A back to Worker A. The most laps were 6.",
        "286 pieces of work went round again, 107 of them from Check C back to Worker C. The most laps were 6.",
        "305 pieces of work went round again, 103 of them from Check B back to Worker B. The most laps were 6.",
      ]
    `)
  })

  it('names the hand-off that turned the work round, also for work that came in at the middle of the loop', () => {
    // Tickets come in at Pull request, in the middle of the loop Coding agent, Pull request, CI pipeline; plans come
    // in at Coding agent. A ticket that fails at CI comes to Pull request again by the agent's plain hand-off.
    const shapes: ShapeSpec[] = [
      { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'pull-request', every: 600, varies: 1 },
      { id: 'plans', label: 'Plans', role: 'source', by: 'system', makes: 'task', every: 3600, varies: 1 },
      { id: 'agent', label: 'Coding agent', by: 'agent', takes: 60, laps: 5 },
      { id: 'pr', label: 'Pull request', by: 'system' },
      { id: 'ci', label: 'CI pipeline', by: 'code', takes: 30, outcomes: { passed: 0.7, failed: 0.3 } },
      { id: 'end', label: 'Merged', by: 'system' },
    ]
    const connectors: ConnectorSpec[] = [
      { id: 'e0', from: 'tickets', to: 'pr' },
      { id: 'e1', from: 'plans', to: 'agent' },
      { id: 'e2', from: 'agent', to: 'pr' },
      { id: 'e3', from: 'pr', to: 'ci' },
      { id: 'e4', from: 'ci', to: 'agent', on: 'failed' },
      { id: 'e5', from: 'ci', to: 'end', on: 'passed' },
      { id: 'e6', from: 'agent', to: 'end', on: 'gaveUp' },
    ]
    const { list, run, graph, reader, cases } = read(factoryDoc(shapes, connectors), week)
    const [found] = of(list, 'wentRound')
    expect(found.say).toMatchInlineSnapshot(`"237 pieces of work went round again, from CI pipeline back to Coding agent. The most laps were 6."`)
    expect(found.at).toBe('ci')
    // A ticket that went round came to Pull request again before it came to the agent again: it says the same alone.
    const tickets = cases.filter((one) => one.source === 'tickets' && (found.cases ?? []).includes(one.case))
    expect(tickets.length).toBeGreaterThan(5)
    const alone: string[] = []
    for (const work of tickets.slice(0, 12)) {
      const [own] = of(findingsOf(run, graph, reader, { caseId: work.case }), 'wentRound')
      expect(own.say.startsWith(`${work.name} went round again, from CI pipeline back to Coding agent.`), own.say).toBe(true)
      expect(own.at).toBe('ci')
      alone.push(own.say)
    }
    expect(alone).toMatchInlineSnapshot(`
      [
        "Pull request 3 went round again, from CI pipeline back to Coding agent. The most laps were 2.",
        "Pull request 5 went round again, from CI pipeline back to Coding agent. The most laps were 2.",
        "Pull request 12 went round again, from CI pipeline back to Coding agent. The most laps were 3.",
        "Pull request 13 went round again, from CI pipeline back to Coding agent. The most laps were 2.",
        "Pull request 19 went round again, from CI pipeline back to Coding agent. The most laps were 3.",
        "Pull request 22 went round again, from CI pipeline back to Coding agent. The most laps were 2.",
        "Pull request 25 went round again, from CI pipeline back to Coding agent. The most laps were 2.",
        "Pull request 31 went round again, from CI pipeline back to Coding agent. The most laps were 4.",
        "Pull request 33 went round again, from CI pipeline back to Coding agent. The most laps were 3.",
        "Pull request 35 went round again, from CI pipeline back to Coding agent. The most laps were 3.",
        "Pull request 37 went round again, from CI pipeline back to Coding agent. The most laps were 6.",
        "Pull request 38 went round again, from CI pipeline back to Coding agent. The most laps were 4.",
      ]
    `)

    // A shape that only takes what is sent back (a fixer) is a part of the way back: the lap is named by the
    // hand-off that brings the work to a shape again.
    const fixer = read(
      factoryDoc(
        [
          { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'pull-request', every: 600, varies: 1 },
          { id: 'ci', label: 'CI pipeline', by: 'code', takes: 30, outcomes: { passed: 0.7, failed: 0.3 } },
          { id: 'fixer', label: 'CI fixer', by: 'agent', takes: 60, laps: 5 },
          { id: 'end', label: 'Merged', by: 'system' },
        ],
        [
          { id: 'e0', from: 'tickets', to: 'ci' },
          { id: 'e1', from: 'ci', to: 'fixer', on: 'failed' },
          { id: 'e2', from: 'fixer', to: 'ci' },
          { id: 'e3', from: 'ci', to: 'end', on: 'passed' },
          { id: 'e4', from: 'fixer', to: 'end', on: 'gaveUp' },
        ],
      ),
      week,
    )
    expect(of(fixer.list, 'wentRound')[0].say).toMatchInlineSnapshot(`"211 pieces of work went round again, from CI fixer back to CI pipeline. The most laps were 6."`)
  })

  it('makes no pass over the spans unless a tenth of the work may have gone round', () => {
    /** The same record with spans that cannot be read. */
    const guarded = (run: FactoryRun): FactoryRun =>
      Object.create(run, {
        spans: {
          get: () => {
            throw new Error('the spans were passed over')
          },
        },
      }) as FactoryRun
    const quiet = read(docOf(lineWithReviewer()), week)
    expect(findingsOf(guarded(quiet.run), quiet.graph, quiet.reader)).toEqual(quiet.list)
    const little = read(reworkLine(0.03), week)
    expect(findingsOf(guarded(little.run), little.graph, little.reader)).toEqual(little.list)
    const failing = read(docOf(batchWithInbox()), week)
    expect(findingsOf(guarded(failing.run), failing.graph, failing.reader)).toEqual(failing.list)
    // Where it may have, the one pass is made.
    const much = read(reworkLine(0.3), week)
    expect(() => findingsOf(guarded(much.run), much.graph, much.reader)).toThrow('the spans were passed over')
  })

  it('counts the copies of a shared shape together; a lap inside a shape counts for the run and for one piece of work alike', () => {
    const inner = {
      shapes: [
        { id: 'start', label: 'Start', role: 'source' as const, by: 'system' as const, every: 5, makes: 'task' },
        { id: 'loop', label: 'Agent loop', by: 'agent' as const, takes: 60, laps: 4 },
        { id: 'eval', label: 'Evaluator', by: 'code' as const, takes: 5, outcomes: { good: 0.6, again: 0.4 } },
      ],
      connectors: [
        { id: 'i0', from: 'start', to: 'loop' },
        { id: 'i1', from: 'loop', to: 'eval' },
        { id: 'i2', from: 'eval', to: 'loop', on: 'again' },
      ],
    }
    const { list, run, graph, reader, cases } = read(
      twoDoors(inner, [
        { id: 'g1', from: 'first', to: 'ok', on: 'gaveUp' },
        { id: 'g2', from: 'second', to: 'ok', on: 'gaveUp' },
      ]),
      day,
    )
    const [found] = of(list, 'wentRound')
    expect(found.say).toMatchInlineSnapshot(`"83 pieces of work went round again, from Evaluator back to Agent loop, inside Build again (46) and Build (37). The most laps were 4."`)
    expect(['first/eval', 'second/eval']).toContain(found.at)
    // The number beside a copy is how many PIECES OF WORK came back there, which is what the sentence counts
    // (4.7), not how many times work came back: here some work comes back to one copy two and three times.
    const back = cameBack(run, ['first/loop', 'second/loop'])
    expect(back.times.get('first/loop')).toBeGreaterThan(back.pieces.get('first/loop') ?? 0)
    expect(besideCopies(found.say)).toEqual(new Map([['Build', back.pieces.get('first/loop')], ['Build again', back.pieces.get('second/loop')]]))
    // The finding is at the copy that sent most of the work back, which is the one the sentence names first.
    const inFirst = back.pieces.get('first/loop') ?? 0
    const inSecond = back.pieces.get('second/loop') ?? 0
    if (inFirst !== inSecond) expect(found.at).toBe(inFirst > inSecond ? 'first/eval' : 'second/eval')
    expect([...besideCopies(found.say).keys()][0]).toBe(found.at === 'first/eval' ? 'Build' : 'Build again')
    // Every piece of work the run's finding lists says so when it is asked alone, with where: its laps were
    // inside the one shape it came through. A piece of work the finding does not list says nothing of it.
    const round = found.cases ?? []
    expect(round.length).toBeGreaterThan(1)
    const alone: string[] = []
    for (const caseId of round) {
      const work = cases.find((one) => one.case === caseId)
      const [own] = of(findingsOf(run, graph, reader, { caseId }), 'wentRound')
      expect(own.say).toMatch(new RegExp(`^${work?.name} went round again, from Evaluator back to Agent loop, inside (Build|Build again)\\.( The most laps were \\d\\.)?$`))
      expect(own.cases).toEqual([caseId])
      expect(['first/eval', 'second/eval']).toContain(own.at)
      alone.push(own.say)
    }
    // The first six of them, to the letter.
    expect(alone.slice(0, 6)).toMatchInlineSnapshot(`
      [
        "Task 3 went round again, from Evaluator back to Agent loop, inside Build again. The most laps were 2.",
        "Task 5 went round again, from Evaluator back to Agent loop, inside Build. The most laps were 2.",
        "Task 6 went round again, from Evaluator back to Agent loop, inside Build again. The most laps were 2.",
        "Task 8 went round again, from Evaluator back to Agent loop, inside Build. The most laps were 2.",
        "Task 18 went round again, from Evaluator back to Agent loop, inside Build again. The most laps were 2.",
        "Task 23 went round again, from Evaluator back to Agent loop, inside Build. The most laps were 3.",
      ]
    `)
    const straight = cases.find((one) => !round.includes(one.case))
    if (!straight) throw new Error('some work passes the evaluator the first time')
    expect(of(findingsOf(run, graph, reader, { caseId: straight.case }), 'wentRound')).toEqual([])
  })
})

/* -------------------------------------------------------------------- escaped */

describe('escaped: flawed work ended as done', () => {
  it('says how many, and who caught most of the others', () => {
    const { list, run, cases } = read(flawedLine(0.5), week)
    expect(run.totals.escaped).toBeGreaterThan(1)
    expect(run.stations.reviewer.caught).toBeGreaterThan(1)
    const flawed = casesWith(cases, (one) => one.flawed && one.fate === 'done')
    expect(of(list, 'escaped')).toEqual([
      {
        id: 'escaped',
        code: 'escaped',
        level: 'warn',
        say: `${run.totals.escaped} flawed pieces of work ended as done. Reviewer caught ${run.stations.reviewer.caught} others.`,
        at: 'reviewer',
        cases: flawed,
      },
    ])
    expect(says(list, 'escaped')).toMatchInlineSnapshot(`
      [
        "71 flawed pieces of work ended as done. Reviewer caught 67 others.",
      ]
    `)
    expect(flawed).toHaveLength(run.totals.escaped)
  })

  it('says that nothing could catch them when nothing caught any', () => {
    const { list, run } = read(flawedLine(0), week)
    expect(run.totals.escaped).toBeGreaterThan(1)
    const [found] = of(list, 'escaped')
    expect(found.say).toBe(`${run.totals.escaped} flawed pieces of work ended as done. Nothing on their way could catch them.`)
    expect(found.say).toMatchInlineSnapshot(`"115 flawed pieces of work ended as done. Nothing on their way could catch them."`)
    expect(found.at).toBeUndefined()
  })

  it('says nothing when no flawed work ended as done', () => {
    const clean = read(flawedLine(0.5, 0), week)
    expect(clean.run.totals.escaped).toBe(0)
    expect(of(clean.list, 'escaped')).toEqual([])
    expect(of(read(docOf(lineWithReviewer()), week).list, 'escaped')).toEqual([])
  })
})

/* ------------------------------------------------------------------ the order */

describe('the list', () => {
  it('is ordered by level, then by the table, and every finding has the level of its code', () => {
    const runs = [
      read(batchOnComputers(), { ...week, expects: [{ measure: 'leadTimeSlow', is: 'under', value: 60 }] }),
      read(flawedLine(0.5), { ...week, expects: [{ measure: 'escaped', is: 'under', value: 1 }] }),
      read(busyFactory(), week),
      read(joinThatWaits(), three),
    ]
    const seen = new Set<RunFindingCode>()
    for (const { list } of runs) {
      expect(list.length).toBeGreaterThan(0)
      const places = list.map((one) => TABLE.indexOf(one.code))
      expect(places).toEqual([...places].sort((a, b) => a - b))
      for (const one of list) {
        expect(one.level, one.id).toBe(LEVEL[one.code])
        seen.add(one.code)
      }
      const bad = list.findIndex((one) => one.level !== 'bad')
      expect(list.slice(bad < 0 ? list.length : bad).every((one) => one.level !== 'bad')).toBe(true)
      // An id is one row's alone.
      expect(new Set(list.map((one) => one.id)).size).toBe(list.length)
    }
    // Between them these runs say every code of the table.
    expect([...seen].sort()).toEqual([...TABLE].sort())
    expect(runs[0].list.map((one) => one.code)).toEqual(['endedBadly', 'notMet', 'waitsMost', 'waitsMost', 'stillOpen', 'heldMachine'])
  })

  it('says the same list for the same run, and changes nothing in the record', () => {
    const { run, graph, reader, list } = read(busyFactory(), day)
    const before = JSON.stringify(run)
    expect(findingsOf(run, graph, reader)).toEqual(list)
    expect(JSON.stringify(run)).toBe(before)
  })
})

/* ------------------------------------------------ every fixture of the engine */

describe('on every fixture of the engine (15.3): what holds of any list', () => {
  const fixtures: Array<[string, () => CaseSpec, Scenario[]]> = [
    ['a ticket becomes a pull request', ticketToPr, [scenario({ steps: toldTicketSteps })]],
    ['a busy line', busyLine, []],
    ['emails', emails, []],
    ['emails, kept', emailsKept, []],
    ['split and join', splitAndJoin, []],
    ['a told split', toldSplit, [scenario({ steps: toldSplitSteps })]],
    ['a line with a reviewer', lineWithReviewer, []],
    ['a batch with a call into an inbox', batchWithInbox, []],
    ['a doorway', doorway, []],
  ]
  // The same expectations of every run: some are met, some are not, some cannot be said.
  const expects: Scenario['expects'] = [
    { measure: 'leadTimeSlow', is: 'under', value: HOUR },
    { measure: 'done', is: 'over', value: 5 },
    { measure: 'failed', is: 'under', value: 1, say: 'Nothing fails.' },
    { measure: 'escaped', is: 'under', value: 1 },
  ]

  for (const [name, spec, told] of fixtures) {
    it(`"${name}": one piece of work, a day and a week, the whole run and piece by piece`, () => {
      const doc = docOf(spec())
      for (const one of [scenario(), day, week, ...told]) {
        const { run, graph, reader, cases, list } = read(doc, { ...one, expects })
        const known = new Set(cases.map((work) => work.case))
        const holds = (found: readonly RunFinding[], caseId?: number): void => {
          const places = found.map((finding) => TABLE.indexOf(finding.code))
          // By level, then by the table: every code of the table is bad or a warning, the bad ones first.
          expect(places).toEqual([...places].sort((x, y) => x - y))
          expect(new Set(found.map((finding) => finding.id)).size).toBe(found.length)
          expect(new Set(found.map((finding) => finding.say)).size).toBe(found.length)
          for (const finding of found) {
            expect(finding.level, finding.id).toBe(LEVEL[finding.code])
            expect(finding.id.startsWith(finding.code), finding.id).toBe(true)
            // One or two whole sentences, with every number and name in them said. (A sentence may begin with a
            // shape's name, which is said as it is written: some of these fixtures name their shapes small.)
            expect(finding.say, finding.id).toMatch(/^\S[^]*\.$/)
            expect(finding.say, finding.id).not.toMatch(/undefined|NaN|null|–|\s\s|\[object|Infinity|\.\./)
            if (finding.at !== undefined) expect(graph.stations.has(finding.at), `${finding.id} at ${finding.at}`).toBe(true)
            for (const id of finding.cases ?? []) expect(caseId === undefined ? known.has(id) : id === caseId, `${finding.id}, piece of work ${id}`).toBe(true)
            if (finding.advice) expect(finding.advice.code).toBe(finding.code === 'endedBadly' ? 'badEndsHere' : 'heldMachine')
          }
        }
        holds(list)
        // What the list says of the whole run is what the engine counted.
        const count = (fate: CaseSummary['fate']): number => casesWith(cases, (work) => work.fate === fate).length
        expect(of(list, 'endedBadly').reduce((sum, finding) => sum + (finding.cases?.length ?? 0), 0)).toBe(count('failed'))
        expect(of(list, 'notMet')).toHaveLength(run.checks.filter((entry) => entry.passed === false).length)
        const stuck = run.stopped === 'stalled' || run.stopped === 'tooBig'
        expect(of(list, 'stopped')).toHaveLength(stuck ? 1 : 0)
        expect(of(list, 'stillOpen')).toHaveLength(!stuck && count('open') > 0 ? 1 : 0)
        expect(of(list, 'stillOpen')[0]?.cases ?? []).toHaveLength(stuck ? 0 : count('open'))
        expect(of(list, 'escaped')).toHaveLength(run.totals.escaped > 0 ? 1 : 0)
        expect(of(list, 'escaped')[0]?.cases ?? []).toHaveLength(run.totals.escaped)
        // Piece by piece: the first of them, and one of each way of ending.
        const picked = new Set(cases.slice(0, 12).map((work) => work.case))
        for (const fate of ['done', 'failed', 'dropped', 'open'] as const) {
          const first = cases.find((work) => work.fate === fate)
          if (first) picked.add(first.case)
        }
        for (const caseId of picked) {
          const own = findingsOf(run, graph, reader, { caseId })
          holds(own, caseId)
          expect(of(own, 'notMet')).toEqual([])
          const work = cases.find((candidate) => candidate.case === caseId)
          expect(of(own, 'endedBadly')).toHaveLength(work?.fate === 'failed' ? 1 : 0)
        }
      }
    })
  }
})

/* ------------------------------------------------- a drawing that has changed */

describe('a run read on a drawing that has changed since', () => {
  it('names a shape the drawing no longer has as the run called it, and says nothing of what leaves it', () => {
    const spec = batchWithInbox()
    const { run, reader, cases } = read(docOf(spec), week)
    // The step is taken out of the drawing after the run was made.
    const now = readFactory(factoryDoc(spec.shapes.filter((shape) => shape.id !== 'step'), spec.connectors.filter((one) => one.from !== 'step' && one.to !== 'step')))
    expect(now.stations.has('step')).toBe(false)
    const list = findingsOf(run, now, reader)
    const rejected = casesWith(cases, (one) => one.fate === 'failed' && one.at === 'step')
    const [ended] = of(list, 'endedBadly')
    expect(ended.say).toBe(`${rejected.length} events were rejected at Explain the exceptions.`)
    expect(ended.advice).toBeUndefined()
    expect(says(list, 'waitsMost')[0]).toMatch(/^Work stood in line at Explain the exceptions for /)
    expect(says(list, 'stillOpen')[0]).toMatch(/ of them at Explain the exceptions\.$/)
    // A shape that is still there keeps the name the drawing gives it.
    expect(says(list, 'waitsMost')[1]).toMatch(/^Work waited in Inbox for Reviewer for /)
    // The whole list, to the letter.
    expect(list.map((one) => one.say)).toMatchInlineSnapshot(`
      [
        "43 events were rejected at Explain the exceptions.",
        "Work stood in line at Explain the exceptions for 18 h at the longest, with up to 60 waiting. 88% of all the waiting in this run was here.",
        "Work waited in Inbox for Reviewer for 16 h at the longest, with up to 4 waiting. 12% of all the waiting in this run was here.",
        "64 pieces of work were still in the factory when the run stopped, all of them at Explain the exceptions.",
      ]
    `)
  })
})

/* ----------------------------------------------------- about one piece of work */

describe('with caseId: about that piece of work alone', () => {
  it('says of a piece of work that failed where it ended, and nothing of the others', () => {
    const { run, graph, reader, cases } = read(docOf(batchWithInbox()), week)
    const failed = cases.find((one) => one.fate === 'failed')
    if (!failed) throw new Error('some work is rejected in a week')
    const list = findingsOf(run, graph, reader, { caseId: failed.case })
    expect(of(list, 'endedBadly')).toEqual([
      {
        id: 'endedBadly:step:rejected',
        code: 'endedBadly',
        level: 'bad',
        say: '1 event was rejected at Explain the exceptions. Nothing leaves Explain the exceptions for rejected, so the work stops there.',
        at: 'step',
        cases: [failed.case],
        advice: { code: 'badEndsHere', at: { node: 'step' }, outcome: 'rejected' },
      },
    ])
    for (const one of list) for (const id of one.cases ?? []) expect(id).toBe(failed.case)
    // A piece of work that was done there did not end badly.
    const done = cases.find((one) => one.fate === 'done')
    if (!done) throw new Error('some work is done in a week')
    expect(of(findingsOf(run, graph, reader, { caseId: done.case }), 'endedBadly')).toEqual([])
  })

  it('says of a piece of work that went round by which way back, by its name', () => {
    const { run, graph, reader, cases } = read(reworkLine(0.3), week)
    const round = cases.find((one) => one.laps > 0)
    const straight = cases.find((one) => one.laps === 0)
    if (!round || !straight) throw new Error('some work goes round and some does not')
    const [found] = of(findingsOf(run, graph, reader, { caseId: round.case }), 'wentRound')
    expect(found.say.startsWith(`${round.name} went round again, from CI pipeline back to Coding agent.`)).toBe(true)
    expect(found.say).toMatchInlineSnapshot(`"Task 7 went round again, from CI pipeline back to Coding agent. The most laps were 2."`)
    expect(found.cases).toEqual([round.case])
    expect(of(findingsOf(run, graph, reader, { caseId: straight.case }), 'wentRound')).toEqual([])
  })

  it('says of a piece of work that is still inside where it is, and where it stood in line', () => {
    const { run, graph, reader, cases } = read(docOf(lineWithReviewer()), week)
    const open = cases.find((one) => one.fate === 'open' && one.at === 'reviewer')
    if (!open) throw new Error('work is still at the reviewer after a week')
    const list = findingsOf(run, graph, reader, { caseId: open.case })
    expect(list.map((one) => one.code)).toEqual(['waitsMost', 'stillOpen'])
    expect(list[0].say.startsWith(`${open.name} stood in line at Reviewer for `)).toBe(true)
    expect(list[0].say).toMatchInlineSnapshot(`"Pull request 114 stood in line at Reviewer for 3.5 days, 100% of its 3.5 days."`)
    expect(list[1].say).toBe('1 piece of work was still in the factory when the run stopped, at Reviewer.')
    expect(list.every((one) => one.cases?.length === 1 && one.cases[0] === open.case)).toBe(true)
  })

  it('says of a piece of work that kept a machine through an ask what it kept, and of a held piece why the run stopped', () => {
    const held = read(batchOnComputers(), week)
    const kept = of(held.list, 'heldMachine')[0].cases?.[0]
    expect(kept).toBeDefined()
    const [found] = of(findingsOf(held.run, held.graph, held.reader, { caseId: kept }), 'heldMachine')
    expect(found.say).toMatchInlineSnapshot(`"Explain the exceptions kept a Cloud computer for 15 h while it waited for an answer: $7.74. If the ask frees its place, the computer goes back."`)
    expect(found.cases).toEqual([kept])

    const stalled = read(joinThatWaits(), three)
    expect(says(findingsOf(stalled.run, stalled.graph, stalled.reader, { caseId: stalled.cases[0].case }), 'stopped')).toEqual([
      'The run stopped because nothing could move any more. 1 piece of work is held at Join for parts that never came.',
    ])
  })

  it('has nothing to say of a piece of work the run does not have, or of one where nothing stands out', () => {
    const { run, graph, reader, cases } = read(docOf(lineWithReviewer()), day)
    expect(findingsOf(run, graph, reader, { caseId: 987_654 })).toEqual([])
    expect(findingsOf(run, graph, reader, { caseId: -1 })).toEqual([])
    // The lead is the first in: it waits for nobody and is done.
    expect(cases[0].fate).toBe('done')
    expect(findingsOf(run, graph, reader, { caseId: cases[0].case })).toEqual([])
  })
})

/* ----------------------------------------------------------------- check 24 */

describe('"A line to finish" under "A working day" (check 24)', () => {
  const working = BUILT_IN_SCENARIOS.find((one) => one.id === 'builtin:day')

  it('says first that pull requests ended at CI pipeline, failed, and brings the fix "Send failed work back to Coding agent"', () => {
    const doc = loadSample('line-to-finish', CLASSIC_THEME)
    if (!doc || !working) throw new Error('the example "line-to-finish" and the scenario "A working day" ship with the app')
    const { list, graph, cases } = read(doc, working, { part: 'load' })
    expect(list[0].code).toBe('endedBadly')
    expect(list[0].say).toMatchInlineSnapshot(`"2 pull requests ended at CI pipeline, failed. Nothing leaves CI pipeline for failed, so the work stops there."`)
    expect(list[0].cases).toEqual(casesWith(cases, (work) => work.fate === 'failed' && work.at === 'n_ci' && work.outcome === 'failed'))
    // The rows after it, as Observe's "Worth a look" and Simulate's card list them.
    expect(list.map((one) => `${one.code}: ${one.say}`)).toMatchInlineSnapshot(`
      [
        "endedBadly: 2 pull requests ended at CI pipeline, failed. Nothing leaves CI pipeline for failed, so the work stops there.",
        "waitsMost: Work stood in line at Reviewer for 1.4 h at the longest, with up to 4 waiting. 94% of all the waiting in this run was here.",
        "stillOpen: 4 pieces of work were still in the factory when the run stopped, 3 of them at Coding agent.",
        "wentRound: 2 pieces of work went round again, from Reviewer back to Coding agent. The most laps were 3.",
      ]
    `)
    const advice = list[0].advice
    expect(advice).toEqual({ code: 'badEndsHere', at: { node: 'n_ci' }, outcome: 'failed' })
    if (!advice) throw new Error('the finding brings its advice')
    expect(fixesFor(advice.code, advice.at, doc, graph)[0].label).toBe('Send failed work back to Coding agent')
    expect(fixesFor(advice.code, advice.at, doc, graph, advice.outcome)[0].label).toBe('Send failed work back to Coding agent')
  })

  it('brings each row its own fix when CI pipeline ends as failed or as rejected (the second checker\'s case, in the real app)', () => {
    const shipped = loadSample('line-to-finish', CLASSIC_THEME)
    if (!shipped || !working) throw new Error('the example "line-to-finish" and the scenario "A working day" ship with the app')
    const doc = structuredClone(shipped)
    const ci = doc.nodes.n_ci
    ci.factory = { ...ci.factory, outcomes: { passed: 0.5, failed: 0.2, rejected: 0.3 } }
    const { list, graph, cases } = read(doc, working, { part: 'load' })
    const rows = of(list, 'endedBadly').filter((one) => one.at === 'n_ci')
    expect(rows.map((one) => one.advice?.outcome).sort()).toEqual(['failed', 'rejected'])
    // The two rows to the letter, the one with most work first.
    expect(rows.map((one) => one.say)).toMatchInlineSnapshot(`
      [
        "4 pull requests ended at CI pipeline, failed. Nothing leaves CI pipeline for failed, so the work stops there.",
        "2 pull requests were rejected at CI pipeline. Nothing leaves CI pipeline for rejected, so the work stops there.",
      ]
    `)
    for (const one of rows) {
      const advice = one.advice
      if (!advice) throw new Error(`${one.id} brings its advice`)
      const outcome = advice.outcome ?? ''
      expect(one.say).toContain(`Nothing leaves CI pipeline for ${outcome}, so the work stops there.`)
      // The figure is the work that ended so, by the list of all work.
      const ended = casesWith(cases, (work) => work.fate === 'failed' && work.at === 'n_ci' && work.outcome === outcome)
      expect(one.cases, outcome).toEqual(ended)
      expect(ended.length, outcome).toBeGreaterThan(0)
      expect(one.say.startsWith(`${ended.length} pull request${ended.length === 1 ? ' ' : 's '}`), one.say).toBe(true)
      expect(fixesFor(advice.code, advice.at, doc, graph, advice.outcome)[0].label).toBe(`Send ${outcome} work back to Coding agent`)
    }
  })

  it('says the same of the same line drawn by hand', () => {
    const doc = factoryDoc(
      [
        { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 1200, varies: 1 },
        { id: 'agent', label: 'Coding agent', by: 'agent', workers: 4, takes: 600, varies: 0.5 },
        { id: 'pr', label: 'Pull request', by: 'system', makes: 'pull-request' },
        { id: 'ci', label: 'CI pipeline', by: 'code', workers: 4, takes: 300, outcomes: { passed: 0.7, failed: 0.3 } },
        { id: 'main', label: 'Main branch', by: 'system' },
      ],
      [
        { id: 'e1', from: 'tickets', to: 'agent' },
        { id: 'e2', from: 'agent', to: 'pr' },
        { id: 'e3', from: 'pr', to: 'ci' },
        { id: 'e4', from: 'ci', to: 'main', on: 'passed' },
      ],
    )
    const { list, graph } = read(doc, day)
    expect(list[0].say).toMatchInlineSnapshot(`"9 pull requests ended at CI pipeline, failed. Nothing leaves CI pipeline for failed, so the work stops there."`)
    expect(list[0].advice).toEqual({ code: 'badEndsHere', at: { node: 'ci' }, outcome: 'failed' })
    expect(fixesFor('badEndsHere', { node: 'ci' }, doc, graph)[0].label).toBe('Send failed work back to Coding agent')
  })
})

/* ------------------------------------------------------------- the reference */

describe('the reference, "Agent platform 2027" (7.4 A)', () => {
  const doc = loadSample('agent-platform-2027', CLASSIC_THEME)
  const told = (name: string): Scenario => {
    const found = doc ? scenariosOf(doc).find((one) => one.name === name) : undefined
    if (!doc || !found) throw new Error(`the example "agent-platform-2027" ships with the scenario "${name}"`)
    return found
  }

  it('"Month-end close": the line is in the Inbox, and the sentence names Reviewer, as servedBy does (10.3)', () => {
    if (!doc) throw new Error('the example "agent-platform-2027" ships with the app')
    const { list, run, graph } = read(doc, told('Month-end close'), { part: 'load' })
    const inbox = run.totals.bottleneck
    if (inbox === null) throw new Error('work waits somewhere in a month-end close')
    expect(graph.stations.get(inbox)).toMatchObject({ label: 'Inbox', role: 'wait' })
    const server = servedBy(run, graph, inbox)
    expect(server === null ? null : graph.stations.get(server)?.label).toBe('Reviewer')
    const [found] = of(list, 'waitsMost')
    expect(found.at).toBe(inbox)
    expect(found.say).toMatchInlineSnapshot(`"Work waited in Inbox for Reviewer for 1.7 days at the longest, with up to 24 waiting. 100% of all the waiting in this run was here."`)
    // The whole list of that run, as Simulate's card and Observe's "Worth a look" say it.
    expect(list.map((one) => `${one.code}: ${one.say}`)).toMatchInlineSnapshot(`
      [
        "waitsMost: Work waited in Inbox for Reviewer for 1.7 days at the longest, with up to 24 waiting. 100% of all the waiting in this run was here.",
        "wentRound: 7 pieces of work went round again, from Reviewer approves back to Explain exceptions. The most laps were 3.",
        "escaped: 1 flawed piece of work ended as done. Reviewer caught 4 others.",
      ]
    `)
  })

  it('"Month-end close" with the review skipped: flawed work ends as done, and nothing on its way could catch it', () => {
    if (!doc) throw new Error('the example "agent-platform-2027" ships with the app')
    const close = told('Month-end close')
    const skip = close.whatIfs?.find((one) => one.name === 'No human review')
    if (!skip) throw new Error('the scenario ships with the what-if "No human review"')
    const { list, run, cases } = read(doc, close, { part: 'load', whatIf: skip.id })
    expect(run.totals.escaped).toBeGreaterThan(0)
    expect(Object.values(run.stations).some((row) => row.caught > 0)).toBe(false)
    const [found] = of(list, 'escaped')
    expect(found.say).toMatchInlineSnapshot(`"4 flawed pieces of work ended as done. Nothing on their way could catch them."`)
    expect(found.say.startsWith(`${run.totals.escaped} flawed`)).toBe(true)
    expect(found.at).toBeUndefined()
    expect(found.cases).toEqual(casesWith(cases, (one) => one.flawed && one.fate === 'done'))
  })

  it('"A budget runs out": work that ended over budget is said in one sentence and brings no fix, since the budget stopped it and not the drawing', () => {
    if (!doc) throw new Error('the example "agent-platform-2027" ships with the app')
    const { list, graph, cases } = read(doc, told('A budget runs out'), { part: 'load' })
    const over = of(list, 'endedBadly').filter((one) => one.id.endsWith(':overBudget'))
    expect(over.length).toBeGreaterThan(0)
    expect(over.map((one) => one.say)).toMatchInlineSnapshot(`
      [
        "28 events ended at Mail stream, over budget.",
        "8 requests ended at Partner, over budget.",
        "2 signals ended at Mail agent, over budget.",
      ]
    `)
    for (const one of over) {
      expect(one.say, one.id).toMatch(/^[\d,]+ [a-z][a-z ]* ended at [^.]+, over budget\.$/)
      expect(one.advice, one.id).toBeUndefined()
      expect(one.at === undefined ? undefined : graph.stations.has(one.at), one.id).toBe(true)
      expect(one.cases, one.id).toEqual(casesWith(cases, (work) => work.fate === 'failed' && work.outcome === 'overBudget' && work.at === one.at))
    }
    // No row of this run points at a fault of the drawing that advice has no row for.
    for (const one of list) if (one.advice) expect(fixesFor(one.advice.code, one.advice.at, doc, graph).length, one.id).toBeGreaterThan(0)
  })

  it('"An approval that waits over a weekend": not met as drawn, a computer kept through the ask, and met when the ask lets go', () => {
    if (!doc) throw new Error('the example "agent-platform-2027" ships with the app')
    const approval = told('An approval that waits over a weekend')
    const drawn = read(doc, approval, { part: 'lead' })
    expect(drawn.run.checks.map((entry) => entry.passed)).toEqual([false])
    // The table of 10.5, with the figures of this run: the expectation in its own words, begun small.
    expect(drawn.list[0].code).toBe('notMet')
    expect(drawn.list[0].say).toMatchInlineSnapshot(`"Expected: a computer is not held while people decide. Cost at Cloud computers was $31.78, over $1."`)
    const [held] = of(drawn.list, 'heldMachine')
    expect(held.say).toMatchInlineSnapshot(`"Lead agent kept a Cloud computer for 2.6 days while it waited for an answer: $31.60. If the ask frees its place, the computer goes back."`)
    expect(held.cases).toEqual([drawn.cases[0].case])
    const advice = held.advice
    if (!advice) throw new Error('the finding brings the call')
    expect(advice.code).toBe('heldMachine')
    expect(fixesFor(advice.code, advice.at, doc, drawn.graph).map((fix) => fix.label)).toEqual(['Free its place while it waits'])
    // The line itself is where the request waits: in the Inbox, for the reviewer.
    expect(says(drawn.list, 'waitsMost')).toMatchInlineSnapshot(`
      [
        "Refund for Acme waited in Inbox for Reviewer for 2.6 days, 99% of its 2.6 days.",
      ]
    `)
    // Nothing else is said of that run.
    expect(drawn.list.map((one) => one.code)).toEqual(['notMet', 'waitsMost', 'heldMachine'])

    // The what-if of the scenario is that fix: the expectation is met, and no computer is kept.
    const letsGo = approval.whatIfs?.find((one) => one.name === 'Free its place while it waits')
    if (!letsGo) throw new Error('the scenario ships with the what-if "Free its place while it waits"')
    const mended = read(doc, approval, { part: 'lead', whatIf: letsGo.id })
    expect(mended.run.checks.map((entry) => entry.passed)).toEqual([true])
    expect(of(mended.list, 'notMet')).toEqual([])
    expect(of(mended.list, 'heldMachine')).toEqual([])
  })
})

/* ------------------------------------------------- the drawing kept as it was made (4.7) */

describe('"AI software factory": a shape inside a diagram that six agents share (4.7)', () => {
  it('asks an expectation at "Tool call" of every copy, and names the one that did worst, with where it is', () => {
    const doc = loadSample('ai-software-factory', CLASSIC_THEME)
    const working = BUILT_IN_SCENARIOS.find((one) => one.id === 'builtin:day')
    if (!doc || !working) throw new Error('the example "ai-software-factory" and the scenario "A working day" ship with the app')
    const drawn = readFactory(doc)
    const copies = [...drawn.stations.values()].filter((station) => station.label === 'Tool call' && station.parent !== null)
    expect(copies).toHaveLength(6)
    const [first] = copies
    expect(new Set(copies.map((station) => `${station.diagram}#${station.nodeId}`)).size).toBe(1)
    const at = { node: first.nodeId, diagram: first.diagram ?? undefined }
    const { list, run, graph } = read(doc, { ...working, expects: [{ measure: 'done', at, is: 'over', value: 100_000 }] }, { part: 'load' })
    // The worst of the copies that took part is the one where fewest tool calls were done.
    const part = copies.filter((station) => Object.hasOwn(run.stations, station.id))
    expect(part.length).toBeGreaterThan(1)
    const done = part.map((station) => run.stations[station.id].finished)
    const least = Math.min(...done)
    const worst = part.filter((_, place) => done[place] === least).map((station) => station.id)
    const [found] = of(list, 'notMet')
    expect(worst).toContain(found.at)
    const door = graph.stations.get(graph.stations.get(found.at ?? '')?.parent ?? '')?.label
    expect(door).toBeTruthy()
    expect(found.say).toBe(`Expected: Done at Tool call over 100,000. Done at Tool call, inside ${door} was ${least}, under 100,000.`)
    expect(sayAnswer(run.checks[0], run, graph)).toBe(`Done at Tool call, inside ${door}: ${least}`)
    expect(found.say).toMatchInlineSnapshot(`"Expected: Done at Tool call over 100,000. Done at Tool call, inside Review agent was 4, under 100,000."`)
  })

  it('says beside each agent how many pieces of work went round inside it, and is at the Evaluator of the agent named first', () => {
    const doc = loadSample('ai-software-factory', CLASSIC_THEME)
    const working = BUILT_IN_SCENARIOS.find((one) => one.id === 'builtin:day')
    if (!doc || !working) throw new Error('the example "ai-software-factory" and the scenario "A working day" ship with the app')
    const { list, run, graph } = read(doc, working, { part: 'load' })
    const [found] = of(list, 'wentRound')
    expect(found.say).toMatchInlineSnapshot(`"9 pieces of work went round again, most of them from Evaluator back to Agent loop, inside Infra agent (3), Chief of staff (3), Coding agent (2), Orchestrator (2), Review agent and Always-on agent. The most laps were 3."`)
    // By the record, agent by agent: the pieces of work that came back to its "Agent loop".
    const loops = [...graph.stations.values()].filter((station) => station.label === 'Agent loop' && station.parent !== null)
    const back = cameBack(run, loops.map((station) => station.id))
    const byAgent = new Map<string, number>()
    for (const station of loops) {
      const pieces = back.pieces.get(station.id) ?? 0
      if (pieces > 0) byAgent.set(graph.stations.get(station.parent ?? '')?.label ?? '', pieces)
    }
    expect(byAgent.size).toBeGreaterThan(1)
    const said = besideCopies(found.say)
    expect(new Map([...said].sort())).toEqual(new Map([...byAgent].sort()))
    // No agent has more of them than there are, and the agents are named with the most first.
    const count = found.cases?.length ?? 0
    for (const pieces of said.values()) expect(pieces).toBeLessThanOrEqual(count)
    expect([...said.values()]).toEqual([...said.values()].sort((a, b) => b - a))
    // Of the six copies of "Evaluator" the finding is at the one inside the agent with most, the first named.
    const at = graph.stations.get(found.at ?? '')
    expect(at?.label).toBe('Evaluator')
    expect(graph.stations.get(at?.parent ?? '')?.label).toBe([...said.keys()][0])
    expect(said.get([...said.keys()][0])).toBe(Math.max(...byAgent.values()))
  })
})

/* ------------------------------------------- a fork inside a loop */

describe('a fork inside a loop: a copy the fork makes begins no lap of its own', () => {
  /** By the record: the visits a copy of a fork (a part) made to a shape for the first time itself, on a lap after the first. */
  function firstVisitsOfParts(run: FactoryRun, at: string, caseId?: number): number {
    const been = new Set<number>()
    let found = 0
    for (const span of run.spans) {
      if (span.kind === 'move' || span.via !== undefined || span.at !== at || been.has(span.item)) continue
      const item = run.items[span.item]
      if (item.call || item.parent === null || (caseId !== undefined && span.case !== caseId)) continue
      been.add(span.item)
      if ((span.lap ?? 1) > 1) found++
    }
    return found
  }

  it('says of a line whose check forks and joins that the work went round from the join back to the agent, and nothing of the join itself', () => {
    // The agent's pull request starts a build and, beside it, a scan; "All green?" joins the two and sends four in
    // ten back to the agent. On every pass the scan is a new copy: it comes to the join for the first time itself,
    // with the lap of the pull request it is a part of.
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'pull-request', every: 600, varies: 1 },
        { id: 'agent', label: 'Coding agent', by: 'agent', takes: 60, laps: 5 },
        { id: 'event', label: 'PR event', by: 'system', sends: 'all' },
        { id: 'build', label: 'Build', by: 'code', takes: 30 },
        { id: 'scan', label: 'Security scan', by: 'code', takes: 20 },
        { id: 'green', label: 'All green?', by: 'code', joins: true, takes: 5, outcomes: { passed: 0.6, failed: 0.4 } },
        { id: 'end', label: 'Merged', by: 'system' },
      ],
      [
        { id: 'e1', from: 'src', to: 'agent' },
        { id: 'e2', from: 'agent', to: 'event' },
        { id: 'e3', from: 'event', to: 'build' },
        { id: 'e4', from: 'event', to: 'scan' },
        { id: 'e5', from: 'build', to: 'green' },
        { id: 'e6', from: 'scan', to: 'green' },
        { id: 'e7', from: 'green', to: 'agent', on: 'failed' },
        { id: 'e8', from: 'green', to: 'end', on: 'passed' },
        { id: 'e9', from: 'agent', to: 'end', on: 'gaveUp' },
      ],
    )
    const { list, run, graph, reader, cases } = read(doc, week)
    // The record has what was read as a lap: copies that come to the join for the first time on a lap after the first.
    expect(firstVisitsOfParts(run, 'green')).toBeGreaterThan(10)
    const [found] = of(list, 'wentRound')
    expect(found.say).toMatchInlineSnapshot(`"290 pieces of work went round again, from All green? back to Coding agent. The most laps were 5."`)
    expect(found.at).toBe('green')
    expect(found.cases).toEqual(casesWith(cases, (one) => one.laps > 0))
    // One piece of work at a time: the same way back, and never "back to All green?".
    const round = cases.filter((one) => (found.cases ?? []).includes(one.case))
    expect(round.length).toBeGreaterThan(20)
    const alone: string[] = []
    for (const work of round) {
      const [own] = of(findingsOf(run, graph, reader, { caseId: work.case }), 'wentRound')
      expect(own.say.startsWith(`${work.name} went round again, from All green? back to Coding agent.`), own.say).toBe(true)
      expect(own.at).toBe('green')
      alone.push(own.say)
    }
    expect(alone.slice(0, 4)).toMatchInlineSnapshot(`
      [
        "Pull request 4 went round again, from All green? back to Coding agent. The most laps were 2.",
        "Pull request 5 went round again, from All green? back to Coding agent. The most laps were 2.",
        "Pull request 8 went round again, from All green? back to Coding agent. The most laps were 2.",
        "Pull request 12 went round again, from All green? back to Coding agent. The most laps were 3.",
      ]
    `)
  })

  it('still names the way back that a copy itself was sent by: a scan that sends its copy back to the agent, for a bad outcome or for none', () => {
    // The scan is one lane of the fork; four in ten of its copies go back to the agent, which the pull request
    // they are a part of came from. The copy was never at the agent itself, and it was sent back there.
    for (const back of ['failed', 'again']) {
      const doc = factoryDoc(
        [
          { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'pull-request', every: 600, varies: 1 },
          { id: 'agent', label: 'Coding agent', by: 'agent', takes: 60, laps: 5 },
          { id: 'event', label: 'PR event', by: 'system', sends: 'all' },
          { id: 'build', label: 'Build', by: 'code', takes: 30 },
          { id: 'scan', label: 'Security scan', by: 'code', takes: 20, outcomes: { done: 0.6, [back]: 0.4 } },
          { id: 'green', label: 'All green?', by: 'code', joins: true, takes: 5 },
          { id: 'end', label: 'Merged', by: 'system' },
        ],
        [
          { id: 'e1', from: 'src', to: 'agent' },
          { id: 'e2', from: 'agent', to: 'event' },
          { id: 'e3', from: 'event', to: 'build' },
          { id: 'e4', from: 'event', to: 'scan' },
          { id: 'e5', from: 'build', to: 'green' },
          { id: 'e6', from: 'scan', to: 'green', on: 'done' },
          { id: 'e7', from: 'scan', to: 'agent', on: back },
          { id: 'e8', from: 'green', to: 'end' },
          { id: 'e9', from: 'agent', to: 'end', on: 'gaveUp' },
        ],
      )
      const { list, run, cases } = read(doc, week)
      // The copies are what comes to the agent again: for the first time themselves, on a lap after the first.
      expect(firstVisitsOfParts(run, 'agent'), back).toBeGreaterThan(10)
      const [found] = of(list, 'wentRound')
      expect(found.say, back).toBe('325 pieces of work went round again, from Security scan back to Coding agent. The most laps were 5.')
      expect(found.at, back).toBe('scan')
      expect(found.cases, back).toEqual(casesWith(cases, (one) => one.laps > 0))
    }
  })

  it('names no way back of a lane that hands its work ON to the join for a bad or a warning outcome: only the join sent the work back', () => {
    // The first drawing with one change: the second lane is Lint, and it hands its copy on to "All green?" whether
    // the copy passed or not, by a hand-off for each outcome. The one for what did not pass asks for a bad or a
    // warning outcome and leads FORWARD: the join is no shape the copy can have come from. So the copy comes to
    // the join by going forward, and the join alone sends work back.
    const alone = new Map<string, string[]>()
    for (const second of ['failed', 'rejected', 'changed', 'slow']) {
      const doc = factoryDoc(
        [
          { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'pull-request', every: 600, varies: 1 },
          { id: 'agent', label: 'Coding agent', by: 'agent', takes: 60, laps: 5 },
          { id: 'event', label: 'PR event', by: 'system', sends: 'all' },
          { id: 'build', label: 'Build', by: 'code', takes: 30 },
          { id: 'lint', label: 'Lint', by: 'code', takes: 20, outcomes: { passed: 0.7, [second]: 0.3 } },
          { id: 'green', label: 'All green?', by: 'code', joins: true, takes: 5, outcomes: { passed: 0.6, failed: 0.4 } },
          { id: 'end', label: 'Merged', by: 'system' },
        ],
        [
          { id: 'e1', from: 'src', to: 'agent' },
          { id: 'e2', from: 'agent', to: 'event' },
          { id: 'e3', from: 'event', to: 'build' },
          { id: 'e4', from: 'event', to: 'lint' },
          { id: 'e5', from: 'build', to: 'green' },
          { id: 'e6', from: 'lint', to: 'green', on: 'passed' },
          { id: 'e6b', from: 'lint', to: 'green', on: second },
          { id: 'e7', from: 'green', to: 'agent', on: 'failed' },
          { id: 'e8', from: 'green', to: 'end', on: 'passed' },
          { id: 'e9', from: 'agent', to: 'end', on: 'gaveUp' },
        ],
      )
      const { list, run, graph, reader, cases } = read(doc, week)
      // By the record: copies come to the join for the first time themselves on a lap after the first, many of
      // them along Lint's hand-off for what did not pass; and no hand-off but the join's leads to the agent again.
      expect(firstVisitsOfParts(run, 'green'), second).toBeGreaterThan(10)
      const along = new Map<string, Set<number>>()
      for (const span of run.spans) {
        if (span.kind !== 'move' || span.back) continue
        const pieces = along.get(span.at)
        if (pieces) pieces.add(span.case)
        else along.set(span.at, new Set([span.case]))
      }
      expect(along.get('e6b')?.size ?? 0, second).toBeGreaterThan(100)
      const sentBack = [...(along.get('e7') ?? [])].sort((a, b) => a - b)
      const [found] = of(list, 'wentRound')
      expect(found.say, second).toBe('290 pieces of work went round again, from All green? back to Coding agent. The most laps were 5.')
      expect(found.at, second).toBe('green')
      expect(found.cases, second).toEqual(casesWith(cases, (one) => one.laps > 0))
      expect([...(found.cases ?? [])].sort((a, b) => a - b), second).toEqual(sentBack)
      // One piece of work at a time: the same way back, and never one from Lint.
      const said: string[] = []
      for (const work of cases.filter((one) => (found.cases ?? []).includes(one.case))) {
        const [own] = of(findingsOf(run, graph, reader, { caseId: work.case }), 'wentRound')
        expect(own.say.startsWith(`${work.name} went round again, from All green? back to Coding agent.`), `${second}: ${own.say}`).toBe(true)
        expect(own.at, second).toBe('green')
        said.push(own.say)
      }
      alone.set(second, said)
    }
    // Which pieces of work the join sends back, and how often, is the join's own chance: every one of them says
    // the same alone whatever Lint's hand-off asks for. The first four, to the letter.
    for (const [second, said] of alone) expect(said, second).toEqual(alone.get('failed'))
    expect(alone.get('failed')?.slice(0, 4)).toMatchInlineSnapshot(`
      [
        "Pull request 4 went round again, from All green? back to Coding agent. The most laps were 2.",
        "Pull request 5 went round again, from All green? back to Coding agent. The most laps were 2.",
        "Pull request 8 went round again, from All green? back to Coding agent. The most laps were 2.",
        "Pull request 12 went round again, from All green? back to Coding agent. The most laps were 3.",
      ]
    `)
  })

  it('"AI software factory", run 2: "Pull request 6" comes through the fork inside CI four times and is said to have been sent back to the agent, not to have gone round at "All green?"', () => {
    const doc = loadSample('ai-software-factory', CLASSIC_THEME)
    const working = BUILT_IN_SCENARIOS.find((one) => one.id === 'builtin:day')
    if (!doc || !working) throw new Error('the example "ai-software-factory" and the scenario "A working day" ship with the app')
    const { run, graph, reader, cases } = read(doc, working, { part: 'load', seed: 2 })
    const six = cases.find((one) => one.name === 'Pull request 6')
    if (!six) throw new Error('the day has a sixth pull request')
    const join = [...graph.stations.values()].find((station) => station.label === 'All green?' && graph.stations.get(station.parent ?? '')?.label === 'CI pipeline')
    if (!join) throw new Error('"Inside CI" joins at "All green?"')
    // Its copies come to the join for the first time themselves on its second, third and fourth lap there.
    expect(firstVisitsOfParts(run, join.id, six.case)).toBeGreaterThan(2)
    const [own] = of(findingsOf(run, graph, reader, { caseId: six.case }), 'wentRound')
    expect(own.say).toMatchInlineSnapshot(`"Pull request 6 went round again, from Unit tests back to Coding agent. The most laps were 4."`)
    expect(graph.stations.get(own.at ?? '')?.parent).toBeNull()
    // No piece of work of that day is said to have gone round at the join, and the run's own sentence stands.
    for (const work of cases) {
      for (const one of of(findingsOf(run, graph, reader, { caseId: work.case }), 'wentRound')) expect(one.say, work.name).not.toMatch(/back to All green\?/)
    }
    expect(says(findingsOf(run, graph, reader), 'wentRound')).toMatchInlineSnapshot(`
      [
        "7 pieces of work went round again, most of them from Evaluator back to Agent loop, inside Chief of staff (4), Coding agent (4), Orchestrator (2) and Always-on agent. The most laps were 4.",
      ]
    `)
  })

  it('"Delivery workflow, as drawn on the whiteboard", run 3: the run itself was said to have gone round "from Lint back to All green?"; it names the loop inside the agent', () => {
    const doc = loadSample('whiteboard-workflow', CLASSIC_THEME)
    const working = BUILT_IN_SCENARIOS.find((one) => one.id === 'builtin:day')
    if (!doc || !working) throw new Error('the example "whiteboard-workflow" and the scenario "A working day" ship with the app')
    const { list, run, graph } = read(doc, working, { part: 'load', seed: 3 })
    const join = [...graph.stations.values()].find((station) => station.label === 'All green?' && station.parent !== null)
    if (!join) throw new Error('"Inside CI" joins at "All green?"')
    expect(firstVisitsOfParts(run, join.id)).toBeGreaterThan(0)
    const [found] = of(list, 'wentRound')
    expect(found.say).not.toMatch(/All green\?/)
    expect(found.say).toMatchInlineSnapshot(`"3 pieces of work went round again, most of them from Evaluator back to Agent loop, inside AGENT. The most laps were 3."`)
    expect(graph.stations.get(found.at ?? '')?.label).toBe('Evaluator')
  })
})

/* ------------------------------------------------------- what it may cost (5.5) */

describe('the budget of 5.5: 2 ms for a day\'s run, 20 ms for a week\'s', () => {
  /**
   * The quickest of several goes, in milliseconds: a shared machine is held to what it can do, not to its worst
   * moment. Each go reads the record afresh, with a reader of its own whose list of work is made before the
   * clock starts (`cases()` has a row of its own in 5.5): nothing an earlier go remembered counts as speed.
   */
  function quickest(run: FactoryRun, graph: ReturnType<typeof readFactory>, goes = 15): number {
    // A record of its own each go: the list is remembered by the run, and what is remembered is not speed.
    const unread = Array.from({ length: goes }, () => {
      const fresh: FactoryRun = { ...run }
      const reader = readRun(fresh, graph)
      reader.cases()
      return { fresh, reader }
    })
    return quickestOf(unread.length, (go) => findingsOf(unread[go].fresh, graph, unread[go].reader))
  }

  it('holds on "a busy line", where a tenth of the work goes round and the spans are passed over', () => {
    const measured: string[] = []
    for (const [told, budget, name] of [
      [day, 2, 'a day'],
      [week, 20, 'a week'],
    ] as const) {
      const { run, graph, cases, list } = read(busyFactory(), told)
      expect(of(list, 'wentRound')).toHaveLength(1)
      const took = quickest(run, graph)
      measured.push(`${name} (${run.spans.length} spans, ${cases.length} pieces of work) ${took.toFixed(2)} ms of ${budget} ms`)
      expect(took, `${run.spans.length} spans of ${cases.length} pieces of work took ${took.toFixed(2)} ms`).toBeLessThan(budget)
    }
    console.info(`findingsOf on "a busy line", the quickest of 15 on a fresh reader: ${measured.join('; ')}`)
  })

  it('holds for one piece of work of a week\'s run', () => {
    const { run, graph, reader, cases } = read(busyFactory(), week)
    const round = cases.find((one) => one.laps > 0) ?? cases[0]
    // With the reader the view has for the run: opening a piece of work is the trace's row of 5.5, not this one.
    const took = quickestOf(9, () => findingsOf(run, graph, reader, { caseId: round.case }))
    console.info(`findingsOf for one piece of work of ${cases.length} in a week of "a busy line": ${took.toFixed(3)} ms of 2 ms`)
    expect(took, `one piece of work of ${cases.length} took ${took.toFixed(2)} ms`).toBeLessThan(2)
  })
})

/* ------------------------------------------------- remembered by the run (5.5) */

describe('the findings of a run are remembered by the run (5.5)', () => {
  /** A reader that counts how often its list of work is asked for: once for each time the findings are worked out. */
  function counting(reader: ReturnType<typeof readRun>): { reader: ReturnType<typeof readRun>; asked: () => number } {
    let asked = 0
    const spy = Object.create(reader, {
      cases: {
        value: () => {
          asked++
          return reader.cases()
        },
      },
    }) as ReturnType<typeof readRun>
    return { reader: spy, asked: () => asked }
  }

  it('works the list out once for a record as it stands, and hands every caller a list of its own', () => {
    const { run, graph, reader } = read(busyFactory(), day)
    const fresh: FactoryRun = { ...run }
    const { reader: spy, asked } = counting(reader)
    const first = findingsOf(fresh, graph, spy)
    expect(first.length).toBeGreaterThan(1)
    expect(asked()).toBe(1)
    const second = findingsOf(fresh, graph, spy)
    expect(asked()).toBe(1)
    expect(second).toEqual(first)
    expect(second).not.toBe(first)
    expect(second[0]).not.toBe(first[0])
    // What a caller does to its list changes nothing for the next one.
    second[0].say = 'changed'
    second.length = 0
    expect(findingsOf(fresh, graph, spy)).toEqual(first)
    expect(asked()).toBe(1)
    // One piece of work is asked anew, and leaves the run's list as it was.
    const round = (first.find((one) => one.code === 'wentRound')?.cases ?? [])[0]
    expect(findingsOf(fresh, graph, spy, { caseId: round }).map((one) => one.code)).toContain('wentRound')
    expect(asked()).toBe(2)
    expect(findingsOf(fresh, graph, spy)).toEqual(first)
    expect(asked()).toBe(2)
  })

  it('hands out lists that share nothing, all the way down: a finding\'s pieces of work and the place of its advice are the caller\'s own', () => {
    // A week of a line where work fails with no way on: findings with many pieces of work, and one with advice.
    const { run, graph, reader } = read(reworkLine(0.3), week)
    const line = factoryDoc(
      [
        { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 600, varies: 1 },
        { id: 'ci', label: 'CI pipeline', by: 'code', takes: 30, outcomes: { passed: 0.7, failed: 0.3 } },
        { id: 'end', label: 'Merged', by: 'system' },
      ],
      [
        { id: 'e1', from: 'src', to: 'ci' },
        { id: 'e2', from: 'ci', to: 'end', on: 'passed' },
      ],
    )
    const failing = read(line, week)
    expect(failing.list.some((one) => one.advice !== undefined)).toBe(true)
    for (const made of [{ run, graph, reader }, failing]) {
      const fresh: FactoryRun = { ...made.run }
      const first = findingsOf(fresh, made.graph, made.reader)
      const kept = structuredClone(first)
      const second = findingsOf(fresh, made.graph, made.reader)
      expect(second).toEqual(kept)
      expect(first.some((one) => (one.cases?.length ?? 0) > 1)).toBe(true)
      for (const [place, one] of first.entries()) {
        if (one.cases) expect(second[place].cases, one.id).not.toBe(one.cases)
        if (one.advice) {
          expect(second[place].advice, one.id).not.toBe(one.advice)
          expect(second[place].advice?.at, one.id).not.toBe(one.advice.at)
        }
      }
      // A caller that empties a finding's pieces of work, or writes another place into its advice, changes its own.
      for (const one of first) {
        if (one.cases) (one.cases as number[]).length = 0
        if (one.advice) Object.assign(one.advice.at, { node: 'elsewhere', edge: 'elsewhere' })
        if (one.advice) one.advice.outcome = 'another'
      }
      expect(second).toEqual(kept)
      expect(findingsOf(fresh, made.graph, made.reader)).toEqual(kept)
    }
  })

  it('remembers nothing of a record that is still being worked out, and works the list out again when the drawing is another', () => {
    const doc = busyFactory()
    const graph = readFactory(doc)
    const sim = startSimulation(graph, day, {})
    sim.advance(HOUR)
    const early = counting(readRun(sim.run, graph))
    // A record that is still being worked out is asked anew every time: what it holds changes in place.
    const growing = findingsOf(sim.run, graph, early.reader)
    expect(findingsOf(sim.run, graph, early.reader)).toEqual(growing)
    expect(early.asked()).toBe(2)
    sim.advance(Infinity)
    expect(sim.done).toBe(true)
    const whole = findingsOf(sim.run, graph, early.reader)
    expect(early.asked()).toBe(3)
    expect(findingsOf(sim.run, graph, early.reader)).toEqual(whole)
    expect(early.asked()).toBe(3)
    expect(whole).toEqual(findingsOf({ ...sim.run }, graph, readRun(sim.run, graph)))
    expect(whole.map((one) => one.code)).toContain('stillOpen')
    expect(growing.map((one) => one.code)).not.toContain('stillOpen')
    // The same record read on another reading of the drawing: said anew, in that drawing's names.
    const renamed = readFactory({ ...doc })
    expect(renamed).not.toBe(graph)
    const other = counting(readRun(sim.run, renamed))
    expect(findingsOf(sim.run, renamed, other.reader)).toEqual(whole)
    expect(other.asked()).toBe(1)
  })
})

/* ------------------------------------- the five about the bottleneck (T6.2) */

describe('the five about the bottleneck (ai-factory-toc.md, T6.2): made when the bottleneck of the run is handed in', () => {
  const FIVE: RunFindingCode[] = ['secondLine', 'hasRoom', 'keepsPlace', 'hourWorth', 'openMoney']
  const ofFive = (list: readonly RunFinding[]): RunFinding[] => list.filter((one) => FIVE.includes(one.code))

  /** A run of the load with the bottleneck the rule names for it, Simulate's own verdict handed in. */
  function ruled(doc: ArchDocument, told: Scenario, opts?: SimulateOptions) {
    const base = read(doc, told, { part: 'load', ...opts })
    const constraint = constraintOf(base.run, base.graph, base.reader, verdict(base.run, base.graph, base.reader, null))
    return { ...base, constraint, with: findingsOf(base.run, base.graph, base.reader, { constraint }) }
  }

  /** A scenario of an example as it ships. */
  function shipped(sample: string, name: string): { doc: ArchDocument; told: Scenario } {
    const doc = loadSample(sample, CLASSIC_THEME)
    const told = doc ? scenariosOf(doc).find((one) => one.name === name) : undefined
    if (!doc || !told) throw new Error(`the example "${sample}" ships with the scenario "${name}"`)
    return { doc, told }
  }

  it('follow the eight, in the table\'s order, each a hint that names the thing to try that answers it: the busy week of "Review becomes the bottleneck"', () => {
    const { doc, told } = shipped('review-bottleneck', 'One pull request in a busy week')
    const { list, graph, constraint, with: all } = ruled(doc, told)
    const name = (id: string | null | undefined): string | undefined => (id == null ? undefined : graph.stations.get(id)?.label)
    expect(name(constraint.at)).toBe('Reviewers')
    // The eight stand first, as they are without the bottleneck; the five follow.
    expect(all.slice(0, list.length)).toEqual(list)
    expect(list.every((one) => one.level !== 'hint')).toBe(true)
    const five = all.slice(list.length)
    expect(five.map((one) => [one.code, one.level, name(one.at), one.play])).toEqual([
      ['secondLine', 'hint', 'Coding agents', 'startLess'],
      ['hasRoom', 'hint', 'Merge queue', undefined],
      ['hourWorth', 'hint', 'Reviewers', 'allHours'],
      ['openMoney', 'hint', undefined, 'startLess'],
    ])
    expect(five.map((one) => one.say)).toEqual([
      'A second line grows at Coding agents: 185 in line at the end. Work sent back feeds it: 912 arrivals for 704 pieces of work.',
      'Merge queue has room: busy 13% of the time. It can only finish what Reviewers lets through.',
      'The factory got 2.7 pull requests done for each hour Reviewers was open.',
      '$517.50 of the $639 this run cost is in work that was not finished.',
    ])
    expect(new Set(five.map((one) => one.id)).size).toBe(4)
    // None says the verdict a second time.
    for (const one of five) expect(one.say).not.toMatch(/falls behind|The bottleneck is/i)
    // The list is the caller's own, and the same each time it is asked.
    all.pop()
    expect(findingsOf(ruled(doc, told).run, graph, ruled(doc, told).reader, { constraint })).toHaveLength(list.length + 4)
  })

  it('are worked out once for a record and a bottleneck: the same list again, the caller\'s own; another bottleneck, another list', () => {
    const { doc, told } = shipped('review-bottleneck', 'One pull request in a busy week')
    const { run, graph, reader, constraint, with: first } = ruled(doc, told)
    const again = findingsOf(run, graph, reader, { constraint })
    expect(again).toEqual(first)
    expect(again).not.toBe(first)
    // What a caller does to its list changes nothing that is kept.
    const five = ofFive(again)
    five[0].say = 'changed'
    again.length = 0
    expect(findingsOf(run, graph, reader, { constraint })).toEqual(first)
    // Another bottleneck for the same record: no second line, no room, another shape's hour.
    const other: Constraint = { ...constraint, at: constraint.second, second: null, room: [], kind: 'tooFew' }
    const said = ofFive(findingsOf(run, graph, reader, { constraint: other }))
    expect(said.map((one) => one.code)).toEqual(['hourWorth', 'openMoney'])
    expect(said[0].say).toBe('The factory got 0.9 pull requests done for each hour Coding agents was open.')
    expect(said[0].play).toBe('oneMore')
    // And the first one again, as it was.
    expect(findingsOf(run, graph, reader, { constraint })).toEqual(first)
  })

  it('are made only with the bottleneck, and never of one piece of work', () => {
    const { doc, told } = shipped('review-bottleneck', 'One pull request in a busy week')
    const { run, graph, reader, list, cases, constraint } = ruled(doc, told)
    expect(ofFive(list)).toEqual([])
    expect(ofFive(findingsOf(run, graph, reader, {}))).toEqual([])
    expect(ofFive(findingsOf(run, graph, reader, { constraint, caseId: cases[0].case }))).toEqual([])
    expect(findingsOf(run, graph, reader, { constraint, caseId: cases[0].case })).toEqual(findingsOf(run, graph, reader, { caseId: cases[0].case }))
  })

  it('are not made of the lead\'s record: the bottleneck is the load\'s, whichever part is on the stage', () => {
    const { doc, told } = shipped('review-bottleneck', 'One pull request in a busy week')
    const { constraint } = ruled(doc, told)
    const lead = read(doc, told, { part: 'lead' })
    expect(lead.run.part).toBe('lead')
    expect(findingsOf(lead.run, lead.graph, lead.reader, { constraint })).toEqual(lead.list)
  })

  it('says that work sent back feeds a second line only where what arrived there is over what started by a tenth', () => {
    const { doc, told } = shipped('review-bottleneck', 'One pull request in a busy week')
    const whatIf = (told.whatIfs ?? []).find((one) => one.name === 'Nothing goes to people first')
    if (!whatIf) throw new Error('the scenario ships with "Nothing goes to people first"')
    const { graph, constraint, with: all } = ruled(doc, told, { whatIf: whatIf.id })
    expect(graph.stations.get(constraint.at ?? '')?.label).toBe('Coding agents')
    expect(says(all, 'secondLine')).toEqual(['A second line grows at Reviewers: 85 in line at the end.'])
    // What an hour of the bottleneck is worth names the first thing to try for its kind: too few at once.
    expect(of(all, 'hourWorth').map((one) => [one.say, one.play])).toEqual([['The factory got 3.6 pull requests done for each hour Coding agents was open.', 'oneMore']])
    // Four shapes after it have room; none of them costs by the hour, so none names "Spend less where there is room".
    expect(says(all, 'hasRoom')).toEqual([
      'CI pipeline has room: busy 26% of the time. It can only finish what Coding agents lets through.',
      'Correctness has room: busy 17% of the time. It can only finish what Coding agents lets through.',
      'Security has room: busy 17% of the time. It can only finish what Coding agents lets through.',
      'Tests has room: busy 18% of the time. It can only finish what Coding agents lets through.',
    ])
    expect(of(all, 'hasRoom').every((one) => one.play === undefined)).toBe(true)
  })

  it('says nothing of a second line, of room or of an hour where the run keeps up: no bottleneck limits what gets done', () => {
    const { doc, told } = shipped('agent-platform-2027', 'Month-end close')
    const { constraint, with: all } = ruled(doc, told)
    expect(constraint.none).toBe('keepsUp')
    expect(ofFive(all).map((one) => one.code).filter((code) => code === 'secondLine' || code === 'hasRoom' || code === 'hourWorth')).toEqual([])
  })

  it('keepsPlace: a busy shape that for half of its busy time or more only waited for an answer; not where it is the bottleneck\'s kind', () => {
    const spec = askKeepsPlace()
    const { run, graph, reader, constraint } = ruled(docOf(spec), scenario(spec.scenario))
    // The rule names the lead agent, and its kind is that it keeps its place: the card has said it.
    expect(constraint).toMatchObject({ at: 'lead', kind: 'keepsPlace' })
    expect(of(findingsOf(run, graph, reader, { constraint }), 'keepsPlace')).toEqual([])
    // Where another shape is named, the finding says it, with "Free its place while it waits".
    const other: Constraint = { ...constraint, at: 'person', seenAt: 'inbox', kind: 'hours', also: null }
    expect(of(findingsOf(run, graph, reader, { constraint: other }), 'keepsPlace')).toEqual([
      { id: 'keepsPlace:lead', code: 'keepsPlace', level: 'hint', say: 'Lead agent is busy 100% of the time, and for 100% of that it only waits for an answer.', at: 'lead', play: 'letGo' },
    ])
    // Not of a run worked out without each call.
    expect(of(findingsOf({ ...run, detail: 'light' }, graph, reader, { constraint: other }), 'keepsPlace')).toEqual([])
  })

  it('keepsPlace is not listed where heldMachine says it for that shape', () => {
    // The step keeps its place and a Cloud computer through its ask: `heldMachine` is in the list for it.
    const kept = ruled(batchOnComputers(), week)
    expect(of(kept.with, 'heldMachine').map((one) => one.at)).toEqual(['step'])
    expect(of(kept.with, 'keepsPlace')).toEqual([])
  })

  it('openMoney: said from a tenth of what the run cost; with nothing spent, nothing is said', () => {
    // Nothing costs anything here: a ticket every five minutes for one reviewer who takes half an hour.
    const free = factoryDoc(
      [
        { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 300 },
        { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: 1800, hours: 'always' },
      ],
      [{ id: 'to-review', from: 'tickets', to: 'reviewer' }],
    )
    const none = ruled(free, scenario({ load: 'stream', clock: { lasts: 4 * HOUR } }))
    expect(none.run.totals.cost).toBe(0)
    expect(none.run.totals.open).toBeGreaterThan(10)
    expect(of(none.with, 'openMoney')).toEqual([])
    // On the examples as they ship: said exactly where what was spent on unfinished work is a tenth of the cost or more.
    let said = 0
    for (const [sample, name] of [
      ['review-bottleneck', 'One pull request in a busy week'],
      ['ticket-to-pull-request', 'A ticket becomes a merged pull request'],
      ['agent-platform-2027', 'Month-end close'],
    ]) {
      const { doc, told } = shipped(sample, name)
      const { run, graph, reader, with: all } = ruled(doc, told)
      const open = openCost(run, graph, reader)
      const found = of(all, 'openMoney')
      expect(found.length, name).toBe(run.totals.cost > 0 && open > 0 && open >= THRESHOLDS.behindShare * run.totals.cost ? 1 : 0)
      said += found.length
      for (const one of found) expect(one).toMatchObject({ id: 'openMoney', level: 'hint', play: 'startLess' })
    }
    expect(said).toBeGreaterThan(0)
    expect(said).toBeLessThan(3)
  })
})

/* ------------------------------------------------------------------ pure (12) */

// What the folder may import is its row in `src/layering.test.ts`.
describe('the folder is pure', () => {
  it('is five files, and none has a formatter of its own', () => {
    const folder = new URL('.', import.meta.url)
    const sources = readdirSync(folder).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    expect(sources.sort()).toEqual(['findings.ts', 'index.ts', 'sentences.ts', 'thresholds.ts', 'types.ts'])
    for (const name of sources) {
      const text = readFileSync(new URL(name, folder), 'utf8')
      // Every figure is said by the words module: no formatter of its own.
      expect(text, name).not.toMatch(/toFixed|toLocaleString|Intl\./)
    }
  })
})
