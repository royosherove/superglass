import { describe, expect, it } from 'vitest'
import { readRun } from '../../../../factory/engine/reader'
import { simulate } from '../../../../factory/engine/simulate'
import { batchWithInbox, doorway, lineWithReviewer, ticketToPr, toldTicketSteps } from '../../../../factory/engine/testcases'
import type { CaseSpec } from '../../../../factory/engine/testcases'
import { factoryDoc, scenario } from '../../../../factory/engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../../../../factory/engine/testkit'
import { readFactory } from '../../../../factory/engine/graph'
import type { FactoryGraph, StationNow } from '../../../../factory/engine/types'
import { findingsOf } from '../../../../factory/findings'
import { logOf, LOOKS, sayWork, traceOf, visitsAt, workOf, workRowId } from '../../../../factory/observe'
import type { ShapeVisit, Trace, TraceRow } from '../../../../factory/observe'
import { formatClock, formatCount, formatMoney, formatSpan, formatTokens, outcomeWords } from '../../../../factory/words'
import type { ArchDocument, FactoryRun, RunTotals, StationTotals, TimeSplit } from '../../../../model/types'
import type { Reading } from '../reading'
import {
  barParts,
  clockBeside,
  clockToSecond,
  compareLines,
  connectorName,
  expectations,
  lapsOf,
  lapsWords,
  lineFailed,
  linesInView,
  logTitle,
  logToSecond,
  logWords,
  measureWords,
  moneyWords,
  nameFirst,
  nodeOnStage,
  nowWords,
  outcomeParts,
  overTimeWords,
  rowFacts,
  rowHeading,
  peopleIn,
  peopleOf,
  peopleWords,
  rowKind,
  runSummary,
  shapeFacts,
  shapeName,
  spansDays,
  sparkSlices,
  stationOnStage,
  summaryOf,
  TIME_PARTS,
  timeWhole,
  timeWords,
  tokenWords,
  tookWords,
  visitKinds,
  visitOfLine,
  visitsWords,
  workSummary,
} from './facts'
import type { Fact } from './facts'
import { MEASURES } from '../../../../factory/engine/measures'

/**
 * The words of the Observe tab, on records the engine makes (docs/design/ai-factory-spec.md, 15.3): each test
 * runs a small factory, or a fixture of src/factory/engine/testcases.ts, and reads the rows the trace really has.
 * What only puts figures into words (two runs' totals, a shape's meters, the chart) is given the figures.
 */

const MIN = 60
const HOUR = 3600
const DAY = 86_400

/** A small delivery line: work starts at Chat message, CI pipeline can fail and nothing takes a failed build on. */
function line(): { doc: ArchDocument; graph: FactoryGraph } {
  const doc = factoryDoc(
    [
      { id: 'chat', label: 'Chat message', role: 'source', by: 'system', makes: 'request' },
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 2, takes: 600, cost: 0.2, tokens: 16000 },
      { id: 'gateway', label: 'LLM gateway', by: 'system', takes: 0.05 },
      { id: 'model', label: 'Bedrock', by: 'system', workers: 8, takes: 6, cost: 0.03, tokens: 4000 },
      { id: 'memory', label: 'Long-term memory', by: 'system', takes: 0.3 },
      { id: 'source', label: 'Source control', by: 'system', makes: 'pull-request' },
      { id: 'ci', label: 'CI pipeline', by: 'code', workers: 4, takes: 540, outcomes: { passed: 0.8, failed: 0.2 } },
      { id: 'tests', label: 'Unit tests', by: 'code', workers: 2, takes: 300 },
      { id: 'evals', label: 'Evals', by: 'code', workers: 2, takes: 200 },
      { id: 'production', label: 'Production', by: 'system' },
      { id: 'notes', label: 'Notes', role: 'none' },
    ],
    [
      { id: 'e1', from: 'chat', to: 'agent' },
      { id: 'e2', from: 'agent', to: 'gateway', role: 'call', carries: 'model-call' },
      { id: 'e3', from: 'gateway', to: 'model', role: 'call', carries: 'model-call' },
      { id: 'e4', from: 'agent', to: 'memory', role: 'call', carries: 'context' },
      { id: 'e5', from: 'agent', to: 'source' },
      { id: 'e6', from: 'source', to: 'ci' },
      { id: 'e7', from: 'ci', to: 'tests', on: 'passed' },
      { id: 'e8', from: 'ci', to: 'evals', on: 'passed' },
      { id: 'e9', from: 'tests', to: 'production' },
    ],
  )
  return { doc, graph: readFactory(doc) }
}

/** The totals of a run in which nothing happened but one failure: what the tests of two runs' totals fill in. */
const NO_TOTALS: RunTotals = {
  started: 1,
  done: 0,
  failed: 1,
  dropped: 0,
  open: 0,
  leadTime: null,
  time: { working: 0, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 },
  escaped: 0,
  cost: 0,
  tokens: 0,
  costPerDone: null,
  peopleTime: 0,
  touches: 0,
  laps: 0,
  bottleneck: null,
}

/**
 * A record of the engine, read: a fixture of src/factory/engine/testcases.ts, or a small factory of this file,
 * under a scenario. `detail`: worked out in light detail, as the store falls back to for a run too big (5.3).
 */
function engineRun(spec: CaseSpec, input: Parameters<typeof scenario>[0] = {}, detail: 'full' | 'light' = 'full'): Reading {
  const doc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
  const graph = readFactory(doc)
  const run = simulate(graph, scenario(input), { detail })
  const reader = readRun(run, graph)
  const cases = reader.cases()
  return { doc, run, graph, reader, cases, work: workOf(run, graph, doc), say: { doc, run, graph, workName: (caseId) => cases.find((one) => one.case === caseId)?.name ?? '' } }
}

/** The same, with the trace of each piece of work, in the order of entering. */
function reads(spec: CaseSpec, input: Parameters<typeof scenario>[0] = {}): Reading & { traces: Trace[] } {
  const read = engineRun(spec, input)
  return { ...read, traces: read.cases.map((one) => traceOf(read.run, read.graph, read.reader, one.case)) }
}

/** The rows of a trace at one shape, in the order of the trace. */
function rowsAt(trace: Trace, station: string): TraceRow[] {
  return [...trace.rows.values()].filter((one) => one.station === station)
}

/** The delivery line with CI pipeline failing every time: one piece of work ends there, failed. */
function failing(): Reading & { trace: Trace } {
  const { doc } = line()
  const ci = doc.nodes.ci
  ci.factory = { ...ci.factory, outcomes: { failed: 1 } }
  const graph = readFactory(doc)
  const run = simulate(graph, scenario())
  const reader = readRun(run, graph)
  const cases = reader.cases()
  const read: Reading = { doc, run, graph, reader, cases, work: workOf(run, graph, doc), say: { doc, run, graph, workName: (caseId) => cases.find((one) => one.case === caseId)?.name ?? '' } }
  return { ...read, trace: traceOf(run, graph, reader, cases[0].case) }
}

/** A pipeline that sends what passed both ways at once: to tests that hand on to production, and to evals that hand on to nothing. */
const split = (): CaseSpec => ({
  shapes: [
    { id: 'src', label: 'Source control', role: 'source', by: 'system', makes: 'pull-request' },
    { id: 'ci', label: 'CI pipeline', by: 'code', workers: 4, takes: 540, varies: 0, outcomes: { passed: 1 }, sends: 'all' },
    { id: 'tests', label: 'Unit tests', by: 'code', workers: 2, takes: 300, varies: 0 },
    { id: 'evals', label: 'Evals', by: 'code', workers: 2, takes: 200, varies: 0 },
    { id: 'production', label: 'Production', by: 'system' },
  ],
  connectors: [
    { id: 'e6', from: 'src', to: 'ci' },
    { id: 'e7', from: 'ci', to: 'tests', on: 'passed' },
    { id: 'e8', from: 'ci', to: 'evals', on: 'passed' },
    { id: 'e9', from: 'tests', to: 'production' },
  ],
})

/** One agent that asks a person through an inbox and lets go of its place while it waits for the answer. */
const asking = (): CaseSpec => ({
  shapes: [
    { id: 'src', label: 'Requests', role: 'source', by: 'system', makes: 'request' },
    { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 180, varies: 0 },
    { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' },
    { id: 'approver', label: 'Approver', by: 'person', workers: 1, takes: 600, varies: 0, outcomes: { approved: 1 } },
    { id: 'sent', label: 'Sent', by: 'system' },
  ],
  connectors: [
    { id: 'e1', from: 'src', to: 'agent' },
    { id: 'ask', from: 'agent', to: 'inbox', role: 'call', carries: 'approval', parks: true },
    { id: 'serve', from: 'inbox', to: 'approver' },
    { id: 'e2', from: 'agent', to: 'sent' },
  ],
})

/** An agent that calls a model eight times through a gateway, reads a store and writes it. */
const calling = (): CaseSpec => ({
  shapes: [
    { id: 'chat', label: 'Chat message', role: 'source', by: 'system', makes: 'request' },
    { id: 'agent', label: 'Coding agent', by: 'agent', workers: 2, takes: 600, varies: 0, cost: 0.2, tokens: 16000 },
    { id: 'gateway', label: 'LLM gateway', by: 'system', takes: 0.05, varies: 0 },
    { id: 'model', label: 'Bedrock', by: 'system', workers: 8, takes: 6, varies: 0, cost: 0.03, tokens: 4000 },
    { id: 'memory', label: 'Long-term memory', by: 'system', takes: 0.3, varies: 0 },
    { id: 'done', label: 'Production', by: 'system' },
  ],
  connectors: [
    { id: 'e1', from: 'chat', to: 'agent' },
    { id: 'e2', from: 'agent', to: 'gateway', role: 'call', times: 8, carries: 'model-call' },
    { id: 'e3', from: 'gateway', to: 'model', role: 'call', carries: 'model-call' },
    { id: 'e4', from: 'agent', to: 'memory', role: 'call', carries: 'context' },
    { id: 'e4w', from: 'agent', to: 'memory', role: 'call', carries: 'memory' },
    { id: 'e5', from: 'agent', to: 'done' },
  ],
})

/** An agent that reads a store, writes it, and hands on to a check that fails every time. */
const withStore = (): CaseSpec => ({
  shapes: [
    { id: 'src', label: 'Requests', role: 'source', by: 'system', makes: 'request' },
    { id: 'agent', label: 'Agent', by: 'agent', takes: 300, varies: 0 },
    { id: 'memory', label: 'Memory', by: 'system', takes: 0.25, varies: 0 },
    { id: 'check', label: 'Check', by: 'code', takes: 120, varies: 0, outcomes: { failed: 1 } },
  ],
  connectors: [
    { id: 'c1', from: 'src', to: 'agent' },
    { id: 'c2', from: 'agent', to: 'memory', role: 'call', carries: 'context' },
    { id: 'c3', from: 'agent', to: 'memory', role: 'call', carries: 'memory' },
    { id: 'c4', from: 'agent', to: 'check' },
  ],
})

function value(facts: readonly Fact[], name: string): string | undefined {
  return facts.find((fact) => fact.name === name)?.value
}

describe('the facts of a picked row (3.5 b)', () => {
  it('a visit that failed where nothing takes the failure on', () => {
    const read = failing()
    const failed = rowsAt(read.trace, 'ci').find((one) => one.type === 'visit')
    if (!failed) throw new Error('no visit to CI pipeline')
    expect(rowFacts(failed, read.trace, read)).toEqual([
      { name: 'Took', value: '9 min: working 9 min' },
      { name: 'Ended', value: 'failed' },
      { name: 'Worked by', value: 'code, 1 of 4 busy' },
      { name: 'Cost', value: 'none' },
      { name: 'Tokens', value: 'none' },
      { name: 'Came by', value: 'the connector from Source control' },
      { name: 'Went on', value: 'nowhere: nothing leaves CI pipeline for failed' },
    ])
    expect(rowKind(failed)).toBe('Visit')
    const name = read.cases[0].name
    expect(rowHeading(failed, read.trace, read)).toEqual({
      title: 'CI pipeline',
      name: failed.name,
      work: `${name}, lap 1`,
      began: `${formatClock(read.run, failed.start)}, 10 min in`,
    })
    expect(failed.name).not.toBe('')
    // The piece of work's own row is its Summary: how it ended, and nothing of where it went on.
    const root = read.trace.rows.get(workRowId(read.cases[0].case))
    if (!root) throw new Error('no row of the piece of work')
    expect(rowKind(root)).toBe('Summary')
    expect(value(rowFacts(root, read.trace, read), 'Ended')).toBe('failed')
    expect(value(rowFacts(root, read.trace, read), 'Went on')).toBeUndefined()
  })

  it('says where a visit went on by the names of the shapes at the ends of the connectors', () => {
    // CI pipeline sends what passed both ways at once: to Unit tests, which hands on, and to Evals, which does not.
    const read = reads(split())
    const [trace] = read.traces
    const name = read.cases[0].name
    const ci = rowsAt(trace, 'ci')[0]
    const tests = rowsAt(trace, 'tests')[0]
    const evals = rowsAt(trace, 'evals')[0]
    const production = rowsAt(trace, 'production')[0]
    // Both connectors are taken on "passed": said once, after where they lead (11.2: "to File and notify, on approved").
    expect(value(rowFacts(ci, trace, read), 'Went on')).toBe('to Unit tests and Evals, on passed')
    expect(value(rowFacts(tests, trace, read), 'Went on')).toBe('to Production')
    expect(value(rowFacts(tests, trace, read), 'Came by')).toBe('the connector from CI pipeline')
    expect([rowHeading(tests, trace, read).work, rowHeading(evals, trace, read).work].sort()).toEqual([`${name}, lap 1, part 1 of 2`, `${name}, lap 1, part 2 of 2`])
    // Evals has no connector leaving it: the part that went there ends there, and the tab says so.
    expect(value(rowFacts(evals, trace, read), 'Went on')).toBe('nowhere: the work ended here')
    // Where the work was done: no time at Production, and it went nowhere from there.
    expect(value(rowFacts(production, trace, read), 'Took')).toBe('no time')
    expect(value(rowFacts(production, trace, read), 'Went on')).toBe('nowhere: the work ended here')
  })

  it('a visit under way has not ended: "so far", and it went nowhere yet', () => {
    // Two days of "a line with a reviewer": the reviewer falls behind, so the record ends with work at the reviewer.
    const read = reads(lineWithReviewer(), { load: 'stream', clock: { lasts: 2 * DAY } })
    const open = read.cases.filter((one) => one.ended === null)
    expect(open.length).toBeGreaterThan(1)
    let waiting = 0
    for (const one of open) {
      const trace = read.traces[read.cases.indexOf(one)]
      const last = rowsAt(trace, 'reviewer').at(-1)
      if (!last) continue
      const facts = rowFacts(last, trace, read)
      expect(value(facts, 'Took')).toMatch(/^(no time|.+ so far: (working .+|in line .+|working .+, in line .+))$/)
      expect(value(facts, 'Ended')).toBe('not yet: the run stopped first')
      expect(value(facts, 'Went on')).toBe('nowhere yet: the run stopped while it was here')
      if (last.worked === 0 && last.waited > 0) {
        waiting++
        expect(value(facts, 'Took')).toBe(`${formatSpan(last.end - last.start)} so far: in line ${formatSpan(last.waited)}`)
      }
    }
    expect(waiting).toBeGreaterThan(0)
    // A visit of the same run that ended long before the record did says no "so far".
    const done = read.cases.find((one) => one.ended !== null)
    if (!done) throw new Error('nothing was done')
    const trace = read.traces[read.cases.indexOf(done)]
    const reviewed = rowsAt(trace, 'reviewer')[0]
    expect(tookWords(reviewed, read.run)).not.toContain('so far')
    expect(value(rowFacts(reviewed, trace, read), 'Ended')).toBe('approved')
    expect(value(rowFacts(reviewed, trace, read), 'Worked by')).toBe('a person, 1 of 1 busy')
    expect(value(rowFacts(reviewed, trace, read), 'Went on')).toBe('to Merged, on approved')
  })

  it('splits the time into working, in line and held, and says what it was held for', () => {
    // Two requests at once and one agent, which asks a person and frees its place while it waits for the answer.
    const read = reads(asking(), { starts: [{ at: { node: 'src' }, when: 0, count: 2 }] })
    const second = rowsAt(read.traces[1], 'agent').find((one) => !one.call)
    if (!second) throw new Error('no visit to the agent')
    expect(second.waited).toBeGreaterThan(0)
    expect(second.held).toBeGreaterThan(0)
    expect(second.worked).toBeGreaterThan(0)
    expect(tookWords(second, read.run)).toBe(
      `${formatSpan(second.end - second.start)}: working ${formatSpan(second.worked)}, in line ${formatSpan(second.waited)}, held for an answer ${formatSpan(second.held)}`,
    )
    const parts = barParts(second)
    expect(parts[0].kind).toBe('wait')
    expect(parts[0].from).toBe(0)
    expect(parts.map((part) => part.kind)).toContain('hold')
    const last = parts[parts.length - 1]
    expect(last.from + last.width).toBeCloseTo(1, 6)
    for (const part of parts) expect(part.width).toBeGreaterThan(0)
    expect(value(rowFacts(second, read.traces[1], read), 'Worked by')).toBe('an agent, 1 of 1 busy')
    // A row of no length has no bar: the tab draws a mark for it.
    const entered = rowsAt(read.traces[1], 'src')[0]
    expect(entered.end - entered.start).toBe(0)
    expect(barParts(entered)).toEqual([])
  })

  it('counts the calls under a row by what they carry, a call through a gateway once, and adds up what is under it', () => {
    const read = reads(calling())
    const [trace] = read.traces
    const name = read.cases[0].name
    const agent = rowsAt(trace, 'agent').find((one) => !one.call)
    if (!agent) throw new Error('no visit to the agent')
    const facts = rowFacts(agent, trace, read)
    expect(value(facts, 'Calls')).toBe('8 model calls, 1 context read, 1 memory write')
    expect(value(facts, 'Cost')).toBe('$0.20, $0.44 with the rows under it')
    expect(value(facts, 'Tokens')).toBe('16k, 48k with the rows under it')

    // The fold itself: what its calls came to, and that they came from the agent.
    const viaGateway = rowsAt(trace, 'gateway').find((one) => one.type === 'fold')
    if (!viaGateway) throw new Error('the eight calls are not folded')
    const fold = rowFacts(viaGateway, trace, read)
    expect(rowKind(viaGateway)).toBe('Calls')
    expect(value(fold, 'Took')).toBe(`${formatSpan(viaGateway.waited + viaGateway.held + viaGateway.worked)} in all: working ${formatSpan(viaGateway.worked)}`)
    expect(value(fold, 'Ended')).toBe('8 done')
    expect(value(fold, 'Cost')).toBe('none of its own, $0.24 with the rows under it')
    expect(value(fold, 'Came by')).toBe('a call from Coding agent')
    expect(value(fold, 'Went on')).toBeUndefined()
    expect(rowHeading(viaGateway, trace, read).work).toBe(`${name}, 8 calls`)

    // One call: a read of the store.
    const read1 = rowsAt(trace, 'memory').find((one) => one.kind === 'context')
    if (!read1) throw new Error('no read of the store')
    expect(rowKind(read1)).toBe('Call')
    expect(value(rowFacts(read1, trace, read), 'Took')).toBe('0.3 s: working 0.3 s')
    expect(value(rowFacts(read1, trace, read), 'Calls')).toBeUndefined()
  })

  it('says the lap of a visit that came back, the told step, and that the factory records it', () => {
    // The told ticket: CI goes red once, the agent fixes it, a person approves. The agent's calls carry a trace.
    const spec = ticketToPr()
    spec.shapes.push({ id: 'traces', label: 'Traces', by: 'system' })
    spec.connectors.push({ id: 'record', from: 'agent', to: 'traces', role: 'call', carries: 'trace' })
    const read = reads(spec, { steps: toldTicketSteps })
    const [trace] = read.traces
    const name = read.cases[0].name
    const visits = rowsAt(trace, 'agent').filter((one) => !one.call && one.type === 'visit')
    expect(visits.map((one) => one.lap)).toEqual([1, 2])
    const [first, again] = visits
    const facts = rowFacts(again, trace, read)
    expect(value(facts, 'Lap')).toBe('2: this work came back here')
    expect(value(facts, 'Step')).toBe('8: CI is red: the failure goes back to the agent.')
    expect(value(facts, 'Recorded')).toBe("in the factory's own traces")
    expect(rowHeading(again, trace, read).work).toBe(`${name}, lap 2`)
    expect(value(rowFacts(first, trace, read), 'Lap')).toBeUndefined()
    expect(value(rowFacts(first, trace, read), 'Step')).toBe('1: A ticket is assigned to the agent.')
    // A visit no step tells, at a shape nothing records.
    const untold = reads(ticketToPr())
    const merge = rowsAt(untold.traces[0], 'merge')[0]
    expect(value(rowFacts(merge, untold.traces[0], untold), 'Step')).toBeUndefined()
    expect(value(rowFacts(merge, untold.traces[0], untold), 'Recorded')).toBeUndefined()
  })

  it('says when a row began on the clock and from when its piece of work entered', () => {
    // Four steps in a row that take 35 s, then up to 34 min 59 s, then up to 5 h 39 min.
    const read = reads({
      shapes: [
        { id: 'src', label: 'Requests', role: 'source', by: 'system' },
        { id: 'a', label: 'First', by: 'code', takes: 35, varies: 0 },
        { id: 'b', label: 'Second', by: 'code', takes: 34 * MIN + 24, varies: 0 },
        { id: 'c', label: 'Third', by: 'code', takes: 5 * HOUR + 4 * MIN + 1, varies: 0 },
        { id: 'd', label: 'Fourth', by: 'code', takes: 60, varies: 0 },
      ],
      connectors: [
        { id: 'e1', from: 'src', to: 'a' },
        { id: 'e2', from: 'a', to: 'b' },
        { id: 'e3', from: 'b', to: 'c' },
        { id: 'e4', from: 'c', to: 'd' },
      ],
    })
    const [trace] = read.traces
    const began = (station: string): string => rowHeading(rowsAt(trace, station)[0], trace, read).began
    expect(began('a')).toBe('Mon 09:00, at the start')
    expect(began('b')).toBe('Mon 09:00, 35 s in')
    expect(began('c')).toBe('Mon 09:34, 34 min in')
    expect(began('d')).toBe('Mon 14:39, 5.7 h in')
  })

  it('names a unit in use for what it is: neither a visit nor a call', () => {
    // An agent that works for 21 minutes on a computer that costs $0.50 an hour.
    const read = reads({
      shapes: [
        { id: 'src', label: 'Requests', role: 'source', by: 'system' },
        { id: 'agent', label: 'Coding agent', by: 'agent', takes: 21 * MIN, varies: 0 },
        { id: 'computers', label: 'Cloud computers', by: 'system', workers: 10, costPerHour: 0.5 },
      ],
      connectors: [
        { id: 'e1', from: 'src', to: 'agent' },
        { id: 'e2', from: 'agent', to: 'computers', role: 'uses' },
      ],
    })
    const [trace] = read.traces
    const unit = [...trace.rows.values()].find((one) => one.type === 'uses')
    if (!unit) throw new Error('no unit in use')
    expect(unit.station).toBe('computers')
    expect(rowKind(unit)).toBe('In use')
    const facts = rowFacts(unit, trace, read)
    expect(value(facts, 'Took')).toBe('21 min')
    expect(value(facts, 'Ended')).toBeUndefined()
    expect(value(facts, 'Cost')).toBe(formatMoney(0.5 * (21 / 60)))
    expect(value(facts, 'Came by')).toBeUndefined()
  })

  it('a visit that only stood in line, and ended, is over: no "so far", and it went on by its connector', () => {
    // Two requests at once reach an inbox one person serves: the second stands there while the first is read.
    const spec: CaseSpec = {
      shapes: [
        { id: 'src', label: 'Requests', role: 'source', by: 'system' },
        { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' },
        { id: 'approver', label: 'Approver', by: 'person', workers: 1, takes: 34 * MIN, varies: 0 },
        { id: 'sent', label: 'Sent', by: 'system' },
      ],
      connectors: [
        { id: 'e1', from: 'src', to: 'inbox' },
        { id: 'e2', from: 'inbox', to: 'approver' },
        { id: 'e3', from: 'approver', to: 'sent' },
      ],
    }
    const two = [{ at: { node: 'src' }, when: 0, count: 2 }]
    const read = reads(spec, { starts: two })
    const waited = rowsAt(read.traces[1], 'inbox')[0]
    // The record goes on for half an hour after the visit: its wait left no outcome in the record, and the trace
    // says that it is over (a wait that is over is done).
    expect(waited.outcome).toBe('done')
    expect(waited.end).toBeLessThan(read.run.ended)
    const facts = rowFacts(waited, read.traces[1], read)
    expect(value(facts, 'Took')).toBe('34 min: in line 34 min')
    expect(value(facts, 'Ended')).toBe('done')
    expect(value(facts, 'Went on')).toBe('to Approver')
    expect(tookWords(waited, read.run)).not.toContain('so far')

    // The same wait in a record that stops while the work stands there: it is still under way.
    const cut = reads(spec, { starts: two, load: 'stream', clock: { lasts: 20 * MIN } })
    const still = rowsAt(cut.traces[1], 'inbox')[0]
    const open = rowFacts(still, cut.traces[1], cut)
    expect(value(open, 'Took')).toBe('20 min so far: in line 20 min')
    expect(value(open, 'Ended')).toBe('not yet: the run stopped first')
    expect(value(open, 'Went on')).toBe('nowhere yet: the run stopped while it was here')
  })

  it('a visit that was held for the rest of a batch, and became part of it, says so', () => {
    // Mails are sent on three at a time, and one arrives every hour: the second waits an hour for the third.
    const read = reads(
      {
        shapes: [
          { id: 'src', label: 'Mailbox', role: 'source', by: 'system', makes: 'event' },
          { id: 'batch', label: 'Batch', by: 'code', gathers: 3, takes: 60, varies: 0 },
          { id: 'sent', label: 'Sent', by: 'system' },
        ],
        connectors: [
          { id: 'e1', from: 'src', to: 'batch' },
          { id: 'e2', from: 'batch', to: 'sent' },
        ],
      },
      {
        starts: [
          { at: { node: 'src' }, when: 0 },
          { at: { node: 'src' }, when: HOUR },
          { at: { node: 'src' }, when: 2 * HOUR },
        ],
      },
    )
    // The second mail became part of the first, which carries the batch on.
    expect(read.run.items.map((one) => one.fate)).toEqual(['done', 'merged', 'merged'])
    const held = rowsAt(read.traces[1], 'batch')[0]
    const facts = rowFacts(held, read.traces[1], read)
    expect(value(facts, 'Took')).toBe('1 h: held for the rest of a batch 1 h')
    expect(value(facts, 'Ended')).toBe('joined the others')
    expect(value(facts, 'Went on')).toBe('on as part of other work: it was joined with it here')
    // The trace says so itself: such a visit has no outcome of its own.
    expect(held.joined).toBe(true)
    expect(held.outcome).toBeUndefined()
    // The third arrives and is joined at once: no time and no span of its own, and it was joined all the same.
    const last = rowsAt(read.traces[2], 'batch')[0]
    expect(last.end - last.start).toBe(0)
    expect(last.joined).toBe(true)
    expect(value(rowFacts(last, read.traces[2], read), 'Took')).toBe('no time')
    expect(value(rowFacts(last, read.traces[2], read), 'Ended')).toBe('joined the others')
    expect(value(rowFacts(last, read.traces[2], read), 'Went on')).toBe('on as part of other work: it was joined with it here')
    // The first one waited for both, was worked on with them for a minute, and went on.
    const carried = rowsAt(read.traces[0], 'batch')[0]
    expect(value(rowFacts(carried, read.traces[0], read), 'Took')).toBe('2 h: working 1 min, held for the rest of a batch 2 h')
    expect(value(rowFacts(carried, read.traces[0], read), 'Ended')).toBe('done')
    expect(value(rowFacts(carried, read.traces[0], read), 'Went on')).toBe('to Sent')
  })
})

describe('the head of a shape\'s log', () => {
  it('counts the visits through the words module, also the ones "Failed only" keeps', () => {
    expect(logTitle(48, 48, false)).toBe('Log, 48 visits')
    expect(logTitle(1, 1, false)).toBe('Log, 1 visit')
    expect(logTitle(0, 48, true)).toBe('Log, 0 of 48 visits')
    expect(logTitle(1234, 5678, true)).toBe('Log, 1,234 of 5,678 visits')
    expect(logTitle(5678, 5678, false)).toBe('Log, 5,678 visits')
  })
})

describe('the small chart of a shape, in words', () => {
  it('says the most that worked and waited as whole counts, through the words module', () => {
    expect(overTimeWords({ working: 2.4, waiting: 9.2 })).toBe('about 2 working and about 9 in line at the most')
    expect(overTimeWords({ working: 1234.2, waiting: 0.2 })).toBe('about 1,234 working and less than 1 in line at the most')
    // Hardly anything waited: the line is left out. Less than one worked on average: said so, never "about 0".
    expect(overTimeWords({ working: 0.3, waiting: 0.01 })).toBe('less than 1 working at the most')
    // The chart's own figures, from a run of the engine.
    const read = engineRun(lineWithReviewer(), { load: 'stream', clock: { lasts: 2 * DAY } })
    const spark = sparkSlices(read.reader.series('working', 'reviewer', 40), read.reader.series('waiting', 'reviewer', 40))
    if (!spark) throw new Error('nothing was ever at the reviewer')
    expect(overTimeWords(spark.most)).toMatch(/^(about [\d,]+|less than 1) working and about [\d,]+ in line at the most$/)
  })
})

describe('money, tokens and names', () => {
  it('never says $0.00', () => {
    expect(moneyWords(0)).toBe('none')
    expect(moneyWords(0.000001)).toBe('none')
    expect(moneyWords(2.04)).toBe('$2.04')
    expect(tokenWords(0)).toBe('none')
    expect(tokenWords(144000)).toBe('144k')
    expect(tokenWords(4_100_000)).toBe('4.1M')
  })

  it('names a shape by its label, and a connector by the names of its ends', () => {
    const { graph } = line()
    expect(shapeName(graph, 'ci')).toBe('CI pipeline')
    expect(shapeName(graph, 'gone')).toBe('a shape that is no longer in the drawing')
    expect(connectorName(graph, 'source', 'ci')).toBe('Source control to CI pipeline')
  })

  it('knows which shapes are in the diagram on the stage', () => {
    expect(stationOnStage('', 'n7')).toBe('n7')
    expect(stationOnStage('n1/n2', 'n7')).toBe('n1/n2/n7')
    expect(nodeOnStage('n7', '')).toBe('n7')
    expect(nodeOnStage('n1/n7', '')).toBeNull()
    expect(nodeOnStage('n1/n7', 'n1')).toBe('n7')
    expect(nodeOnStage('n7', 'n1')).toBeNull()
  })

  it('takes the name of a piece of work apart from the sentence that begins with it, and leaves every other sentence whole', () => {
    // As `sayRun` says a run of one piece of work: the name with a capital first, then ": ".
    expect(nameFirst('Support agent 563fa330: done at Support agent after 42.5 s.', 'support agent 563fa330')).toEqual({ name: 'Support agent 563fa330', rest: ': done at Support agent after 42.5 s.' })
    expect(nameFirst('Acme, March close: done after 2.1 days.', ' Acme, March close ')).toEqual({ name: 'Acme, March close', rest: ': done after 2.1 days.' })
    // A name that ends with a mark of its own keeps it, and what is said of it begins a sentence.
    expect(nameFirst('Where are we? Done at Lead agent after 11 min.', 'Where are we?')).toEqual({ name: 'Where are we?', rest: ' Done at Lead agent after 11 min.' })
    // Markup in a name is text like any other: it is found as it is written.
    expect(nameFirst('<img src=x>: failed at CI after 4 s.', '<img src=x>')).toEqual({ name: '<img src=x>', rest: ': failed at CI after 4 s.' })
    // A sentence of many pieces of work begins with no name, though a piece of work may be called "9".
    expect(nameFirst('90 pieces of work in 8 h: 42 done.', '9')).toBeNull()
    expect(nameFirst('1 piece of work, done in 40 min.', 'Task 1')).toBeNull()
    expect(nameFirst('No work entered in 1 h.', undefined)).toBeNull()
    expect(nameFirst('A piece of work: done at once.', '  ')).toBeNull()
  })
})

describe('the run (3.5 a)', () => {
  const totals = (input: Partial<RunTotals>): RunTotals => ({ ...NO_TOTALS, ...input })

  it('sets two runs side by side, one line for each measure both have, each said by its unit', () => {
    const here = totals({ started: 48, done: 19, failed: 22, open: 7, leadTime: { typical: 42 * MIN, slow: 72 * MIN }, cost: 54.87, costPerDone: 2.89, tokens: 4_100_000, laps: 25 })
    const there = totals({ started: 48, done: 18, failed: 22, open: 8, leadTime: { typical: 45 * MIN, slow: 80 * MIN }, cost: 56.1, costPerDone: 3.12, tokens: 4_300_000, laps: 25 })
    const lines = compareLines(here, there)
    const byName = new Map(lines.map((one) => [one.name, one]))
    expect(byName.get('Done')).toMatchObject({ here: '19', there: '18', better: true })
    expect(byName.get('Lead time')).toMatchObject({ here: '42 min', there: '45 min', better: true })
    expect(byName.get('Cost')).toMatchObject({ here: '$54.87', there: '$56.10', better: true })
    expect(byName.get('Tokens')).toMatchObject({ here: '4.1M', there: '4.3M' })
    expect(byName.get('Rework')).toMatchObject({ here: '25', there: '25', better: null })
    // What belongs to one shape (the longest line, how busy) is no total of a run.
    expect(byName.has('Longest line')).toBe(false)
    expect(byName.has('How busy')).toBe(false)
  })

  it('leaves out a measure one of the two runs cannot say', () => {
    const nothingDone = totals({ done: 0, leadTime: null, costPerDone: null })
    const names = compareLines(totals({ done: 3, leadTime: { typical: 60, slow: 90 }, costPerDone: 1 }), nothingDone).map((one) => one.name)
    expect(names).toContain('Done')
    expect(names).not.toContain('Lead time')
    expect(names).not.toContain('Cost for each one done')
  })

  it('says a value by its unit', () => {
    expect(measureWords(MEASURES.leadTime, 2520)).toBe('42 min')
    expect(measureWords(MEASURES.cost, 0)).toBe('–')
    expect(measureWords(MEASURES.busy, 0.243)).toBe('24%')
    expect(measureWords(MEASURES.done, 1250)).toBe('1,250')
  })

  it('counts the expectations that are met and says the others in words', () => {
    // No expectation: nothing to say.
    const plain = failing()
    expect(expectations(plain.run, plain.graph)).toBeNull()
    // The line whose CI pipeline fails every time, held to three expectations: nothing is done, so no lead time.
    const { doc } = line()
    doc.nodes.ci.factory = { ...doc.nodes.ci.factory, outcomes: { failed: 1 } }
    const graph = readFactory(doc)
    const run = simulate(
      graph,
      scenario({
        expects: [
          { measure: 'cost', at: { node: 'agent' }, is: 'under', value: 0.1, say: 'an agent costs next to nothing' },
          { measure: 'failed', is: 'under', value: 5 },
          { measure: 'leadTime', is: 'under', value: 3600 },
        ],
      }),
    )
    expect(run.checks?.map((one) => one.passed)).toEqual([false, true, null])
    expect(run.checks?.[0].value).toBeGreaterThan(0.1)
    // What the shared findings say of the run: the expectation that is not met is theirs to say (10.5), and the
    // line is their sentence. The one the run could not answer they say nothing of: it is said here.
    const shared = findingsOf(run, graph, readRun(run, graph))
    const notMet = shared.filter((finding) => finding.code === 'notMet')
    expect(notMet).toHaveLength(1)
    expect(notMet[0].say).toBe(`Expected: an agent costs next to nothing. Cost at Coding agent was ${formatMoney(run.checks?.[0].value ?? 0)}, over $0.10.`)
    expect(expectations(run, graph, shared)).toEqual({
      met: 1,
      of: 3,
      unmet: [notMet[0].say, 'Not met: Lead time could not be measured in this run.'],
    })
    // Without them (a record the shared module has not read) each is said here, in the same words but for how it begins.
    expect(expectations(run, graph)).toEqual({
      met: 1,
      of: 3,
      unmet: [`Not met: An agent costs next to nothing. Cost at Coding agent was ${formatMoney(run.checks?.[0].value ?? 0)}, over $0.10.`, 'Not met: Lead time could not be measured in this run.'],
    })
  })

  it('judges no expectation of a run that ended too big: it says once why, and no count', () => {
    const { doc } = line()
    const graph = readFactory(doc)
    const expects = scenario({ expects: [{ measure: 'failed', is: 'under', value: 5 }, { measure: 'leadTime', is: 'under', value: 3600 }] })
    const run = simulate(graph, expects, { limits: { items: 1 } })
    expect(run.stopped).toBe('tooBig')
    expect(expectations(run, graph)).toEqual({ notChecked: 'Not checked: this run stopped at its limit of 400,000 pieces of work and calls.' })
  })
})

describe('a selected shape (3.5 c)', () => {
  const totals: StationTotals = { arrived: 39, finished: 37, outcomes: { failed: 7, passed: 30 }, waited: 63, longestWait: 59, longestLine: 1, worked: 23000, busy: 0.243, cost: 0, tokens: 0, waitedClosed: 0, held: 0, caught: 0 }

  it('says the visits and how they ended, the good ones first and those still open last', () => {
    const visit = (outcome: string, end: number | null = 600): ShapeVisit => ({ case: 0, item: 0, lap: 1, call: false, start: 0, end, waited: 0, worked: 600, outcome, row: 'v0:ci:1' })
    const visits = [...Array.from({ length: 7 }, () => visit('failed')), ...Array.from({ length: 30 }, () => visit('passed')), visit('open', null), visit('open', null)]
    const parts = outcomeParts(visits)
    expect(parts.map((part) => [part.outcome, part.count, part.tone])).toEqual([
      ['passed', 30, 'good'],
      ['failed', 7, 'bad'],
      ['open', 2, 'open'],
    ])
    expect(parts.reduce((sum, part) => sum + part.share, 0)).toBeCloseTo(1, 9)
    expect(visitsWords(visits.length, parts, null, false)).toBe('39: 30 passed, 7 failed, 2 open')
    expect(outcomeParts([])).toEqual([])
    // Work that became part of other work there is said so, in no outcome's colour.
    expect(outcomeParts([visit('joined'), visit('done')]).map((part) => [part.words, part.tone])).toEqual([
      ['done', 'good'],
      ['joined', 'plain'],
    ])
  })

  it('says the meters as the design draws them', () => {
    expect(shapeFacts(totals, { typical: 10 * MIN, slow: 20 * MIN }, 4)).toEqual([
      { name: 'Took', value: '10 min typical, 20 min slow' },
      // 63 s as words.ts says it: a time is said one way on the whole screen.
      { name: 'In line', value: '1.1 min in all, 59 s at the longest, up to 1 waiting' },
      { name: 'Busy', value: '24% of its 4' },
      { name: 'Cost', value: 'none' },
      { name: 'Tokens', value: 'none' },
    ])
    // Visits of no length (work that only enters, or is handed straight on) took no time: never "0".
    expect(shapeFacts(totals, { typical: 0, slow: 0 }, 4)[0]).toEqual({ name: 'Took', value: 'no time' })
    expect(shapeFacts(totals, { typical: 0, slow: 8.8 * MIN }, 4)[0]).toEqual({ name: 'Took', value: 'no time typical, 8.8 min slow' })
    expect(shapeFacts({ ...totals, waited: 0, longestWait: 0, longestLine: 2 }, null, 4)[0]).toEqual({ name: 'In line', value: 'up to 2 waiting, for no time' })
    // No limit on how many at once: nothing to be busy against. Nothing waited: said, not left out.
    const quiet = shapeFacts({ ...totals, waited: 0, longestWait: 0, longestLine: 0, busy: null, cost: 0.6, tokens: 9000 }, null, 0)
    expect(quiet).toEqual([
      { name: 'In line', value: 'nothing waited here' },
      { name: 'Cost', value: '$0.60' },
      { name: 'Tokens', value: '9k' },
    ])
  })

  it('says what is there at the playhead', () => {
    // One piece of work on the line whose CI pipeline fails: the picture of CI pipeline while it works, and after.
    const read = failing()
    const ci = rowsAt(read.trace, 'ci')[0]
    const nowAt = (time: number): StationNow => {
      const now = read.reader.frameAt({ at: 'time', time, glide: 0 }, { scope: '' }).stations.get('ci')
      if (!now) throw new Error('the picture has no CI pipeline')
      return now
    }
    expect(nowWords(nowAt(ci.start + 60), read.run, ci.start + 60)).toBe('1 working, none in line. Nothing has ended here yet.')
    expect(nowWords(nowAt(ci.end + 60), read.run, ci.end + 60)).toBe(`None working, none in line. Last: failed, ${formatClock(read.run, ci.end).slice(4)}.`)
    // The last one ended the day before: its weekday is said.
    expect(nowWords(nowAt(ci.end + 60), read.run, ci.end + DAY)).toBe(`None working, none in line. Last: failed, ${formatClock(read.run, ci.end)}.`)
    expect(clockBeside(read.run, HOUR, 2 * HOUR)).toBe('10:00')

    // A reviewer who keeps office hours, at four in the morning of the second day: closed, with work in line.
    const stream = engineRun(lineWithReviewer(), { load: 'stream', clock: { lasts: 2 * DAY } })
    const night = 19 * HOUR
    const closed = stream.reader.frameAt({ at: 'time', time: night, glide: 0 }, { scope: '' }).stations.get('reviewer')
    if (!closed) throw new Error('the picture has no reviewer')
    expect(closed.state).toBe('closed')
    expect(closed.waiting).toBeGreaterThan(1)
    expect(closed.last).not.toBeNull()
    expect(nowWords(closed, stream.run, night)).toBe(
      `None working, ${formatCount(closed.waiting)} in line. Closed. Last: approved, ${formatClock(stream.run, closed.last?.time ?? 0)}.`,
    )
  })

  it('writes a line of the log from the line the pure half gives: when, which piece of work, how long, how it ended', () => {
    // One piece of work: a read and a write at the store, then a check that fails.
    const read = engineRun(withStore())
    const name = read.cases[0].name
    const visits = visitsAt(read.run, read.graph, 'memory')
    const lines = logOf(read.run, read.reader, 'memory', read.graph)
    expect(lines).toHaveLength(2)
    // The latest first, each the line of one visit: the write, then the read. A store's visits are told apart to the second.
    expect(lines.map((line, at) => visitOfLine(line, at, visits))).toEqual([visits[1], visits[0]])
    expect(logToSecond(visits)).toBe(true)
    const said = lines.map((line, at) => logWords(line, visitOfLine(line, at, visits), read, false, true))
    expect(said.map((one) => one.ended)).toEqual(['written', 'read'])
    for (const [at, one] of said.entries()) {
      expect(one.work).toBe(name)
      expect(one.when).toBe(clockToSecond(read.run, lines[at].time).slice(4))
      expect(one.took).toBe(formatSpan(lines[at].took))
      expect(one.tone).toBe('good')
    }
    expect(said[0].when).not.toBe(said[1].when)
    // Without its visit a line still says how it ended, in the outcome's own word; never to the second with a weekday.
    expect(logWords(lines[0], undefined, read, false)).toMatchObject({ ended: 'done', when: formatClock(read.run, lines[0].time).slice(4) })
    expect(logWords(lines[0], visits[1], read, true, true).when).toBe(formatClock(read.run, lines[0].time))
    expect(visitKinds(visits, read.run, read.doc)).toBe('1 context read, 1 memory write')
    expect(visitsWords(visits.length, outcomeParts(visits), visitKinds(visits, read.run, read.doc), true)).toBe('2: 1 context read, 1 memory write')

    // The check: its one visit failed, and "failed only" keeps it. A log of visits that take minutes is said to the minute.
    const checked = logOf(read.run, read.reader, 'check', read.graph)
    const at = visitsAt(read.run, read.graph, 'check')
    expect(checked).toHaveLength(1)
    expect(logWords(checked[0], at[0], read, false)).toEqual({ when: formatClock(read.run, checked[0].time).slice(4), work: name, took: '2 min', ended: 'failed', tone: 'bad' })
    expect(lineFailed(checked[0])).toBe(true)
    expect(lines.some(lineFailed)).toBe(false)
    expect(logToSecond(at)).toBe(false)
    expect(visitKinds(at, read.run, read.doc)).toBeNull()
    expect(clockToSecond(read.run, 35.9)).toBe('Mon 09:00:35')
    expect(clockToSecond(read.run, DAY + HOUR + 61)).toBe('Tue 10:01:01')
  })

  it('a visit that is still under way says how long so far, and whether the work is worked on or stands in line', () => {
    // Two days of "a line with a reviewer": the reviewer falls behind, so the record ends with work at the reviewer.
    const read = engineRun(lineWithReviewer(), { load: 'stream', clock: { lasts: 2 * DAY } })
    const visits = visitsAt(read.run, read.graph, 'reviewer')
    const lines = logOf(read.run, read.reader, 'reviewer', read.graph)
    expect(lines).toHaveLength(visits.length)
    const names = new Map(read.cases.map((one) => [one.case, one.name]))
    const open: string[] = []
    for (const [at, line] of lines.entries()) {
      const visit = visitOfLine(line, at, visits)
      // One line a visit, the latest first.
      expect(visit).toBe(visits[visits.length - 1 - at])
      const said = logWords(line, visit, read, true)
      expect(said.when).toBe(formatClock(read.run, line.time))
      expect(said.work).toBe(names.get(line.case))
      if (line.working) {
        expect(said.took).toBe(`${line.took > 0 ? formatSpan(line.took) : 'no time'} so far`)
        expect(said.tone).toBe('open')
        expect(said.ended).toBe(visit && visit.worked > 0 ? 'working' : 'in line')
        expect(lineFailed(line)).toBe(false)
        open.push(said.ended)
      } else {
        expect(said.took).toBe(line.took > 0 ? formatSpan(line.took) : 'no time')
        expect(said.ended).toBe(outcomeWords(line.outcome))
      }
    }
    // One reviewer: one piece of work at most is worked on when the record ends, and the others stand in line.
    expect(open.filter((ended) => ended === 'in line').length).toBeGreaterThan(1)
    expect(open.filter((ended) => ended === 'working').length).toBeLessThanOrEqual(1)
  })

  it('keeps only the lines in view of a log however long it is', () => {
    // 5,000 visits, the page scrolled 30,000 px into them, 600 px of it in view.
    const view = linesInView(5000, 24, 30_000, 600)
    expect(view.first).toBe(1250 - 8)
    expect(view.end).toBe(1275 + 8)
    expect(view.end - view.first).toBeLessThan(50)
    // Above the page, and below it.
    expect(linesInView(2000, 24, -400, 600)).toEqual({ first: 0, end: 17 })
    expect(linesInView(2000, 24, 1_000_000, 600)).toEqual({ first: 2000, end: 2000 })
    expect(linesInView(0, 24, 0, 600)).toEqual({ first: 0, end: 0 })
    expect(linesInView(3, 24, 0, 600)).toEqual({ first: 0, end: 3 })
  })

  it('scales the two bands of a shape over the run to one small chart', () => {
    expect(sparkSlices([0, 0], [0, 0])).toBeNull()
    const spark = sparkSlices([1, 2, 0], [0, 2, 0])
    expect(spark?.slices).toEqual([
      { working: 0.25, waiting: 0 },
      { working: 0.5, waiting: 0.5 },
      { working: 0, waiting: 0 },
    ])
    expect(spark?.most).toEqual({ working: 2, waiting: 2 })
  })

  it('knows a run that goes over midnight', () => {
    const lasting = (lasts: number): FactoryRun => engineRun(lineWithReviewer(), { load: 'stream', clock: { lasts } }).run
    // From nine in the morning: eight hours end the same day, sixteen the next, and so do eight days.
    expect(spansDays(lasting(8 * HOUR))).toBe(false)
    expect(spansDays(lasting(16 * HOUR))).toBe(true)
    expect(spansDays(lasting(8 * DAY))).toBe(true)
  })
})

describe('on a real run', () => {
  it('a visit on the way says the connector it went on by, and the calls under it', () => {
    const read = failing()
    const agent = rowsAt(read.trace, 'agent').find((one) => !one.call)
    if (!agent) throw new Error('no visit to the agent')
    const facts = rowFacts(agent, read.trace, read)
    expect(value(facts, 'Came by')).toBe('the connector from Chat message')
    expect(value(facts, 'Went on')).toBe('to Source control')
    expect(value(facts, 'Calls')).toBe('1 model call, 1 context read')
    expect(value(facts, 'Worked by')).toBe('an agent, 1 of 2 busy')
    // What the visit cost with the model call under it.
    expect(value(facts, 'Cost')).toBe('$0.20, $0.23 with the rows under it')
  })

  /** A reading of a real run of a factory given as shapes and connectors. */
  function running(shapes: ShapeSpec[], connectors: ConnectorSpec[], inner: Parameters<typeof factoryDoc>[2] = {}, starts = 1): Reading & { traces: Trace[] } {
    const doc = factoryDoc(shapes, connectors, inner)
    const graph = readFactory(doc)
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: starts }] }))
    const reader = readRun(run, graph)
    const work = workOf(run, graph, doc)
    const read: Reading = { doc, run, graph, reader, cases: reader.cases(), work, say: { doc, run, graph, workName: (caseId) => work.find((one) => one.case === caseId)?.name ?? '' } }
    return { ...read, traces: work.map((one) => traceOf(run, graph, reader, one.case)) }
  }

  it('a visit that failed inside a shape says that the work went nowhere from there, and why', () => {
    const read = running(
      [
        { id: 'src', label: 'Chat message', role: 'source', by: 'system' },
        { id: 'door', label: 'CI pipeline', by: 'code', inside: 'in' },
        { id: 'ok', label: 'Production', by: 'system' },
      ],
      [
        { id: 'e1', from: 'src', to: 'door' },
        { id: 'yes', from: 'door', to: 'ok', on: 'passed' },
      ],
      {
        in: {
          shapes: [
            { id: 'start', label: 'Start', role: 'source', by: 'system' },
            { id: 'build', label: 'Build', by: 'code', takes: 40 },
            { id: 'test', label: 'Integration tests', by: 'code', takes: 20, outcomes: { failed: 1 } },
          ],
          connectors: [
            { id: 'i1', from: 'start', to: 'build' },
            { id: 'i2', from: 'build', to: 'test' },
          ],
        },
      },
    )
    const rows = [...read.traces[0].rows.values()]
    const door = rows.find((one) => one.type === 'inside')
    const failed = rows.find((one) => one.station === 'door/test')
    expect(door?.outcome).toBe('failed')
    expect(failed?.outcome).toBe('failed')
    if (!door || !failed) return
    expect(value(rowFacts(door, read.traces[0], read), 'Went on')).toBe('nowhere: nothing leaves CI pipeline for failed')
    expect(value(rowFacts(failed, read.traces[0], read), 'Went on')).toBe('out of CI pipeline, failed, then nowhere: nothing leaves CI pipeline for failed')
    // A visit inside that the work went on from says the connector, as on any diagram.
    const build = rows.find((one) => one.station === 'door/build')
    expect(build && value(rowFacts(build, read.traces[0], read), 'Went on')).toBe('to Integration tests')
  })

  it('an ask that stood in an inbox is one call, and its wait there is over when a person takes it', () => {
    // Two asks at once and one approver: the second stands in the inbox while the first is answered.
    const read = running(
      [
        { id: 'src', label: 'Mailbox', role: 'source', by: 'system' },
        { id: 'agent', label: 'Mail agent', by: 'agent', takes: 20, varies: 0 },
        { id: 'inbox', label: 'Inbox', role: 'wait' },
        { id: 'approver', label: 'Approver', by: 'person', workers: 1, takes: 100, varies: 0, outcomes: { approved: 1 } },
        { id: 'send', label: 'Mail tool', by: 'system' },
      ],
      [
        { id: 'e1', from: 'src', to: 'agent' },
        { id: 'ask', from: 'agent', to: 'inbox', role: 'call', carries: 'approval' },
        { id: 'pick', from: 'inbox', to: 'approver' },
        { id: 'e2', from: 'agent', to: 'send', on: 'approved' },
      ],
      {},
      2,
    )
    expect(read.traces).toHaveLength(2)
    const waited = read.traces
      .flatMap((trace) => [...trace.rows.values()].map((one) => ({ one, trace })))
      .find(({ one }) => one.station === 'inbox' && one.end - one.start > 1)
    expect(waited).toBeDefined()
    if (!waited) return
    // It ended long before the record did, and it says the answer it got ("Inbox approved").
    expect(waited.one.outcome).toBe('approved')
    expect(waited.one.end).toBeLessThan(read.run.ended)
    const facts = rowFacts(waited.one, waited.trace, read)
    expect(value(facts, 'Took')).toMatch(/^[\d.]+ (s|min): in line [\d.]+ (s|min)$/)
    expect(value(facts, 'Ended')).toBe('approved')
    for (const trace of read.traces) {
      const agent = [...trace.rows.values()].find((one) => one.station === 'agent' && !one.call)
      expect(agent && value(rowFacts(agent, trace, read), 'Calls')).toBe('1 approval request')
    }
  })

  it('a line of the log is a visit the trace has a row for', () => {
    const read = failing()
    const visits = visitsAt(read.run, read.graph, 'memory')
    expect(visits).toHaveLength(1)
    expect(read.trace.rows.has(visits[0].row)).toBe(true)
    const lines = logOf(read.run, read.reader, 'memory', read.graph)
    expect(lines).toHaveLength(1)
    expect(logWords(lines[0], visitOfLine(lines[0], 0, visits), read, false)).toMatchObject({ work: read.cases[0].name, ended: 'read' })
    expect(visitKinds(visits, read.run, read.doc)).toBe('1 context read')
  })
})

describe('the Summary (11.4)', () => {
  const TWO_DAYS = { load: 'stream' as const, clock: { lasts: 2 * DAY } }

  it('says where the time went in the words of the split, in its order, and leaves out what is nothing', () => {
    // The specification's own line.
    const time: TimeSplit = { working: 53 * MIN, withPeople: 39 * MIN, forPeople: 9.9 * HOUR, closed: 21 * HOUR, inLine: 5 * MIN, forMachines: 0, held: 0 }
    expect(timeWords(time)).toBe('working 53 min, with people 39 min, waiting for people 9.9 h, people away 21 h, in line 5 min')
    expect(timeWhole(time)).toBeCloseTo(53 * MIN + 39 * MIN + 9.9 * HOUR + 21 * HOUR + 5 * MIN, 6)
    const none: TimeSplit = { working: 0, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 }
    expect(timeWords({ ...none, forMachines: 2 * MIN, held: HOUR })).toBe('waiting for a machine 2 min, held on purpose 1 h')
    expect(timeWords(none)).toBe('')
    expect(timeWhole(none)).toBe(0)
    // Every part of the split has its words, once.
    expect(TIME_PARTS.map(([part]) => part).sort()).toEqual(Object.keys(none).sort())
  })

  it('says who touched the work: how many people, how many times, for how long', () => {
    expect(peopleWords(0, 0)).toBe('nobody touched this work')
    expect(peopleWords(0, 0, 3)).toBe('nobody touched this work')
    expect(peopleWords(44, 16 * HOUR, 1)).toBe('1 person, 44 times, 16 h')
    expect(peopleWords(1, 20 * MIN, 1)).toBe('1 person, once, 20 min')
    // Never more people than times; no time is said when it is nothing; "people" when it is not known how many.
    expect(peopleWords(2, 0, 5)).toBe('2 people, twice')
    expect(peopleWords(3, HOUR)).toBe('people, 3 times, 1 h')
    // One time is one person, whether or not it is known who.
    expect(peopleWords(1, 0)).toBe('1 person, once')
    expect(peopleWords(1, 0, 0)).toBe('1 person, once')
  })

  it('all work: the lead time, where the time went with the average it adds up to, money and people', () => {
    const read = engineRun(lineWithReviewer(), TWO_DAYS)
    const totals = read.reader.totals()
    const lines = summaryOf(read, null)
    expect(lines?.of).toBe('all')
    expect(lines?.say).toBeNull()
    expect(lines?.notes).toEqual([])
    const facts = lines?.facts ?? []
    expect(totals.leadTime).not.toBeNull()
    expect(value(facts, 'Lead time')).toBe(`${formatSpan(totals.leadTime?.typical ?? 0)} typical, ${formatSpan(totals.leadTime?.slow ?? 0)} slow`)
    const went = timeWords(totals.time)
    expect(value(facts, 'Time went to')).toBe(`${went}: ${formatSpan(timeWhole(totals.time))} on average for each one done`)
    // A reviewer who keeps office hours: time with a person, time waiting for one, and time while nobody was there.
    expect(went).toMatch(/^working .+, with people .+, waiting for people .+, people away /)
    expect(went).not.toContain('waiting for a machine')
    // The parts add up to the average lead time of the work that was done.
    const done = read.cases.filter((one) => one.fate === 'done')
    const mean = done.reduce((sum, one) => sum + ((one.ended ?? 0) - one.born), 0) / done.length
    expect(timeWhole(totals.time)).toBeCloseTo(mean, 3)
    expect(value(facts, 'Money')).toBe(
      `${formatMoney(totals.cost)} in all, ${formatMoney(totals.costPerDone ?? 0)} for each one done, ${formatTokens(totals.tokens, { short: true })} tokens`,
    )
    expect(totals.touches).toBeGreaterThan(2)
    expect(peopleIn(read.graph, read.reader)).toBe(1)
    expect(value(facts, 'People')).toBe(`1 person, ${formatCount(totals.touches)} times, ${formatSpan(totals.peopleTime)}`)
    expect(value(facts, 'Escaped')).toBe(totals.escaped > 0 ? `${formatCount(totals.escaped)} flawed pieces of work ended as done` : undefined)
  })

  it('says what escaped, when any did, and that nothing was done when nothing was', () => {
    const read = engineRun(lineWithReviewer(), TWO_DAYS)
    // The run's own totals, with one figure set: whether this record has flawed work is the engine's rules to say.
    const totals = read.reader.totals()
    expect(value(runSummary({ ...totals, escaped: 9 }).facts, 'Escaped')).toBe('9 flawed pieces of work ended as done')
    expect(value(runSummary({ ...totals, escaped: 1 }).facts, 'Escaped')).toBe('1 flawed piece of work ended as done')
    expect(value(runSummary({ ...totals, escaped: 0 }).facts, 'Escaped')).toBeUndefined()
    expect(value(runSummary({ ...totals, touches: 0, peopleTime: 0 }, 1).facts, 'People')).toBe('nobody touched this work')
    // A check that fails every time: nothing was done, so there is no lead time to say and no time that went anywhere.
    const failed = engineRun(withStore())
    const none = summaryOf(failed, null)
    expect(failed.reader.totals().done).toBe(0)
    expect(value(none?.facts ?? [], 'Lead time')).toBe('none: nothing was done in this run')
    expect(value(none?.facts ?? [], 'Time went to')).toBeUndefined()
    expect(value(none?.facts ?? [], 'People')).toBe('nobody touched this work')
  })

  it('one piece of work: begins with its story, then its own lines; the parts of its time add up to its lead time', () => {
    const read = engineRun(lineWithReviewer(), TWO_DAYS)
    const done = read.cases.filter((one) => one.fate === 'done')
    expect(done.length).toBeGreaterThan(2)
    for (const one of [done[0], done[Math.floor(done.length / 2)], done[done.length - 1]]) {
      const trace = traceOf(read.run, read.graph, read.reader, one.case)
      const lines = summaryOf(read, one.case, trace)
      expect(lines?.of).toBe('one')
      expect(lines?.say).toBe(sayWork(one, read.say))
      expect(lines?.say).toMatch(/^Entered /)
      const facts = lines?.facts ?? []
      const took = (one.ended ?? 0) - one.born
      expect(value(facts, 'Lead time')).toBe(formatSpan(took))
      expect(timeWhole(one.time)).toBeCloseTo(took, 6)
      expect(value(facts, 'Time went to')).toBe(timeWords(one.time))
      expect(value(facts, 'Money')).toBe(`${formatMoney(one.cost)}, ${formatTokens(one.tokens, { short: true })} tokens`)
      expect(value(facts, 'Calls')).toBe('3 model calls')
      // The one reviewer read it once.
      expect(one.touches).toBe(1)
      expect(peopleOf(trace, read.run)).toBe(1)
      expect(value(facts, 'People')).toBe(`1 person, once, ${formatSpan(one.time.withPeople)}`)
      expect(value(facts, 'Laps')).toBeUndefined()
      expect(lines?.notes).toEqual([])
    }
    // Still in the factory when the record ends: its lead time is so far, to the end of the record.
    const open = read.cases.find((one) => one.fate === 'open')
    expect(open).toBeDefined()
    if (!open) return
    const lines = summaryOf(read, open.case, traceOf(read.run, read.graph, read.reader, open.case))
    expect(value(lines?.facts ?? [], 'Lead time')).toBe(`${formatSpan(read.run.ended - open.born)} so far`)
    // Without its trace the calls are not counted; one time a person was needed is one person all the same.
    const bare = summaryOf(read, done[0].case)
    expect(value(bare?.facts ?? [], 'People')).toBe(`1 person, once, ${formatSpan(done[0].time.withPeople)}`)
    expect(value(bare?.facts ?? [], 'Calls')).toBeUndefined()
  })

  it('says of one piece of work that it was flawed and ended as done, and how often it came back', () => {
    const read = engineRun(lineWithReviewer(), TWO_DAYS)
    const one = read.cases.find((c) => c.fate === 'done')
    expect(one).toBeDefined()
    if (!one) return
    // The engine's own summary, with one field set: whether this record has flawed work is the engine's rules to say.
    expect(workSummary({ ...one, flawed: true }, 'Its story.', read.run.ended).notes).toEqual(['Flawed, and it ended as done.'])
    expect(workSummary({ ...one, flawed: true, fate: 'failed' }, 'Its story.', read.run.ended).notes).toEqual([])
    expect(workSummary({ ...one, flawed: false }, 'Its story.', read.run.ended).notes).toEqual([])
    expect(value(workSummary({ ...one, laps: 2 }, 'Its story.', read.run.ended).facts, 'Laps')).toBe('came back twice')
    expect(workSummary(one, '', read.run.ended).say).toBeNull()
  })

  it('one piece of work also says who worked on it, who was paid and where it came back: the first wave\'s lines, which stay', () => {
    // Two days of the ticket line: some pull requests go round several times before they are merged.
    const read = engineRun(ticketToPr(), TWO_DAYS)
    const most = [...read.cases].sort((a, b) => b.laps - a.laps)[0]
    expect(most.laps).toBeGreaterThan(2)
    const trace = traceOf(read.run, read.graph, read.reader, most.case)
    const facts = summaryOf(read, most.case, trace)?.facts ?? []
    // 11.4's lines in their order, each of the first wave's beside what it belongs to.
    expect(facts.map((fact) => fact.name)).toEqual(['Lead time', 'Time went to', 'Worked by', 'Money', 'Paid to', 'Calls', 'People', 'Laps'])
    // Who worked on it, each with their time, and who was paid: what the look Everything works out for it.
    const look = LOOKS.all.table({ doc: read.doc, run: read.run, graph: read.graph, reader: read.reader, work: read.work, trace, until: read.run.ended })
    expect(value(facts, 'Worked by')).toBe(value(look?.facts ?? [], 'Worked by'))
    expect(value(facts, 'Worked by')).toMatch(/^agents .+, code .+, people .+, systems .+$/)
    expect(value(facts, 'Paid to')).toBe(value(look?.facts ?? [], 'Money'))
    const paid = value(facts, 'Paid to') ?? ''
    expect(paid).toMatch(/^agents \$[\d.]+, models \$[\d.]+, machines \$[\d.]+$/)
    // The parts add up to the sum the line "Money" says.
    const sum = [...paid.matchAll(/\$([\d.]+)/g)].reduce((total, [, dollars]) => total + Number(dollars), 0)
    expect(value(facts, 'Money')).toBe(`${formatMoney(sum)}, ${formatTokens(most.tokens, { short: true })} tokens`)
    // Where it came back, shape by shape, those it came back to most first: the shapes' laps add up to the engine's count.
    const laps = lapsOf(trace, read.graph)
    expect(laps.length).toBeGreaterThan(1)
    expect(laps.reduce((total, one) => total + one.times, 0)).toBe(most.laps)
    expect(laps.map((one) => one.times)).toEqual([...laps.map((one) => one.times)].sort((a, b) => b - a))
    expect(value(facts, 'Laps')).toBe(lapsWords(most.laps, laps))
    expect(value(facts, 'Laps')).toMatch(new RegExp(`^came back ${most.laps} times: (\\d+ times|twice|once) to .+, (\\d+ times|twice|once) to .+$`))
    // Without its trace the Summary has 11.4's lines alone, and the count alone.
    const plain = summaryOf(read, most.case)?.facts ?? []
    expect(plain.map((fact) => fact.name)).toEqual(['Lead time', 'Time went to', 'Money', 'People', 'Laps'])
    expect(value(plain, 'Laps')).toBe(`came back ${most.laps} times`)
    // A piece of work that never came back says nothing of laps, and one on which nothing was spent has no split.
    const straight = read.cases.find((one) => one.laps === 0 && one.fate === 'done')
    if (!straight) throw new Error('every pull request came back')
    expect(value(summaryOf(read, straight.case, traceOf(read.run, read.graph, read.reader, straight.case))?.facts ?? [], 'Laps')).toBeUndefined()
    expect(value(workSummary({ ...straight, cost: 0 }, 'Its story.', read.run.ended, { paidTo: 'nothing was spent' }).facts, 'Paid to')).toBeUndefined()
  })

  it('a visit that was sent back says where it went on, and on which outcome, by the outcome\'s name', () => {
    // Two days of the ticket line: a reviewer sends some pull requests back to the agent with changes.
    const read = engineRun(ticketToPr(), TWO_DAYS)
    let seen = 0
    for (const one of read.cases) {
      const trace = traceOf(read.run, read.graph, read.reader, one.case)
      for (const row of trace.rows.values()) {
        if (row.station !== 'reviewer' || row.call || row.outcome !== 'changed') continue
        seen++
        const facts = rowFacts(row, trace, read)
        // By itself the outcome is said as what it means; after "on" it stands as the name the connector asks for.
        expect(value(facts, 'Ended')).toBe('sent back with changes')
        expect(value(facts, 'Went on')).toBe(`to ${shapeName(read.graph, 'agent')}, on changed`)
      }
    }
    expect(seen).toBeGreaterThan(0)
  })

  it('says how often work came back, and to which shapes where their laps add up to the count', () => {
    expect(lapsWords(4, [{ name: 'Explain exceptions', times: 2 }, { name: 'Reviewer approves', times: 2 }])).toBe('came back 4 times: twice to Explain exceptions, twice to Reviewer approves')
    expect(lapsWords(1, [{ name: 'CI pipeline', times: 1 }])).toBe('came back once to CI pipeline')
    expect(lapsWords(1234, [{ name: 'CI pipeline', times: 1234 }])).toBe('came back 1,234 times to CI pipeline')
    // The shapes' laps do not add up to the engine's count (a lap inside a shape): the count alone.
    expect(lapsWords(3, [{ name: 'CI pipeline', times: 1 }])).toBe('came back 3 times')
    expect(lapsWords(2)).toBe('came back twice')
  })

  it('in a run worked out in light detail the line "People" does not say what the record cannot know', () => {
    // An agent asks a person through an inbox: a call. In light detail a call is no item of its own (5.3), so
    // the person who answered is not in the record.
    const full = engineRun(batchWithInbox(), TWO_DAYS)
    const light = engineRun(batchWithInbox(), TWO_DAYS, 'light')
    expect(light.run.detail).toBe('light')
    expect(full.reader.totals().touches).toBeGreaterThan(0)
    expect(light.reader.totals().touches).toBe(0)
    expect(value(summaryOf(full, null)?.facts ?? [], 'People')).toMatch(/^1 person, \d+ times, /)
    expect(value(summaryOf(light, null)?.facts ?? [], 'People')).toBe('not counted in this run')
    const one = light.cases[0]
    expect(value(summaryOf(light, one.case, traceOf(light.run, light.graph, light.reader, one.case))?.facts ?? [], 'People')).toBe('not counted in this run')
    expect(value(summaryOf(light, one.case)?.facts ?? [], 'People')).toBe('not counted in this run')
    // A person who works on the line itself is in a light record too: counted, and the line says who is not.
    const line = engineRun(lineWithReviewer(), TWO_DAYS, 'light')
    expect(line.run.detail).toBe('light')
    expect(value(summaryOf(line, null)?.facts ?? [], 'People')).toMatch(/^1 person, \d+ times, .+; people asked by a call are not counted$/)
    expect(value(summaryOf(engineRun(lineWithReviewer(), TWO_DAYS), null)?.facts ?? [], 'People')).toMatch(/^1 person, \d+ times, [^;]+$/)
  })

  it('counts the people of a run by the shapes people work at, each for as many as work there at once', () => {
    const spec = batchWithInbox()
    expect(peopleIn(engineRun(spec, TWO_DAYS).graph, engineRun(spec, TWO_DAYS).reader)).toBe(1)
    const two = batchWithInbox()
    const reviewer = two.shapes.find((shape) => shape.id === 'reviewer')
    if (reviewer) reviewer.workers = 2
    const read = engineRun(two, TWO_DAYS)
    expect(peopleIn(read.graph, read.reader)).toBe(2)
    expect(value(summaryOf(read, null)?.facts ?? [], 'People')).toMatch(/^2 people, \d+ times, /)
    // A mail the filter dropped never reached the reviewer: nobody touched it.
    const dropped = read.cases.find((one) => one.fate === 'dropped')
    expect(dropped).toBeDefined()
    if (!dropped) return
    const trace = traceOf(read.run, read.graph, read.reader, dropped.case)
    expect(peopleOf(trace, read.run)).toBe(0)
    expect(value(summaryOf(read, dropped.case, trace)?.facts ?? [], 'People')).toBe('nobody touched this work')
  })

  it('a person who only sends the work is one of the people it went to, and one it still waits for is not', () => {
    // A partner asks, an agent answers: the request enters at a person, in no time, and no other person sees it.
    const asked = engineRun({
      shapes: [
        { id: 'partner', label: 'Partner', role: 'source', by: 'person', makes: 'request' },
        { id: 'agent', label: 'Lead agent', by: 'agent', takes: 600, varies: 0 },
      ],
      connectors: [{ id: 'e1', from: 'partner', to: 'agent' }],
    })
    const [one] = asked.cases
    expect(one.touches).toBe(1)
    expect(one.time.withPeople).toBe(0)
    const trace = traceOf(asked.run, asked.graph, asked.reader, one.case)
    expect(peopleOf(trace, asked.run)).toBe(1)
    expect(value(summaryOf(asked, one.case, trace)?.facts ?? [], 'People')).toBe('1 person, once')
    // Two days of "a line with a reviewer": work that still stands in line for the reviewer when the record ends went to nobody yet.
    const read = engineRun(lineWithReviewer(), TWO_DAYS)
    const waiting = read.cases.find((c) => c.fate === 'open' && c.touches === 0 && c.at === 'reviewer')
    if (!waiting) throw new Error('no work stands in line for the reviewer')
    const open = traceOf(read.run, read.graph, read.reader, waiting.case)
    expect(peopleOf(open, read.run)).toBe(0)
    expect(value(summaryOf(read, waiting.case, open)?.facts ?? [], 'People')).toBe('nobody touched this work')
  })

  it('has nothing to sum up when no work entered the run', () => {
    const read = engineRun({ shapes: [{ id: 'notes', label: 'Notes', role: 'none' }], connectors: [] })
    expect(read.reader.totals().started).toBe(0)
    expect(summaryOf(read, null)).toBeNull()
    // A piece of work the run does not have: the Summary is of all work.
    const day = engineRun(doorway(), TWO_DAYS)
    expect(summaryOf(day, 123456)?.of).toBe('all')
  })

  it('on a run with flawed work: what escaped, what a shape caught, and the piece of work that ended as done all the same', () => {
    // An agent whose every change looks right and is wrong (4.5). First nobody checks; then a reviewer catches every one.
    const flawed = (reviewer: boolean): CaseSpec => ({
      shapes: [
        { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 600, varies: 0 },
        { id: 'agent', label: 'Coding agent', by: 'agent', workers: 4, takes: 300, varies: 0, flaws: 1 },
        ...(reviewer ? [{ id: 'reviewer', label: 'Reviewer', by: 'person' as const, workers: 2, takes: 120, varies: 0, catches: 1, outcomes: { approved: 1, rejected: 0 } }] : []),
        { id: 'merged', label: 'Merged', by: 'system' },
      ],
      connectors: [
        { id: 'e1', from: 'src', to: 'agent' },
        ...(reviewer
          ? [
              { id: 'e2', from: 'agent', to: 'reviewer' },
              { id: 'e3', from: 'reviewer', to: 'merged', on: 'approved' },
            ]
          : [{ id: 'e2', from: 'agent', to: 'merged' }]),
      ],
    })
    const hours = { load: 'stream' as const, clock: { lasts: 2 * HOUR } }
    const unchecked = engineRun(flawed(false), hours)
    const escaped = unchecked.cases.filter((one) => one.fate === 'done' && one.flawed)
    expect(escaped.length).toBeGreaterThan(2)
    expect(unchecked.reader.totals().escaped).toBe(escaped.length)
    expect(value(summaryOf(unchecked, null)?.facts ?? [], 'Escaped')).toBe(`${formatCount(escaped.length)} flawed pieces of work ended as done`)
    const [one] = escaped
    expect(summaryOf(unchecked, one.case, traceOf(unchecked.run, unchecked.graph, unchecked.reader, one.case))?.notes).toEqual(['Flawed, and it ended as done.'])
    // Work that is still open, or was not flawed, says nothing of it.
    for (const other of unchecked.cases.filter((c) => !(c.fate === 'done' && c.flawed))) expect(summaryOf(unchecked, other.case)?.notes).toEqual([])
    expect(shapeFacts(unchecked.reader.station('agent'), null, 4).some((fact) => fact.name === 'Caught')).toBe(false)

    // With the reviewer nothing escapes: every flawed piece of work is caught there, and the shape says how many.
    const checked = engineRun(flawed(true), hours)
    const caught = checked.reader.station('reviewer').caught
    expect(caught).toBeGreaterThan(2)
    expect(checked.reader.totals().escaped).toBe(0)
    expect(value(summaryOf(checked, null)?.facts ?? [], 'Escaped')).toBeUndefined()
    expect(shapeFacts(checked.reader.station('reviewer'), null, 2).at(-1)).toEqual({ name: 'Caught', value: `${formatCount(caught)} flawed pieces of work` })
    const stopped = checked.cases.find((c) => c.fate === 'failed')
    if (!stopped) throw new Error('nothing was caught')
    expect(summaryOf(checked, stopped.case, traceOf(checked.run, checked.graph, checked.reader, stopped.case))?.notes).toEqual([])
  })

  it('a shape says what was caught there only when something was', () => {
    const read = engineRun(lineWithReviewer(), TWO_DAYS)
    const totals = read.reader.station('reviewer')
    expect(shapeFacts({ ...totals, caught: 0 }, null, 1).some((fact) => fact.name === 'Caught')).toBe(false)
    expect(shapeFacts({ ...totals, caught: 3 }, null, 1).at(-1)).toEqual({ name: 'Caught', value: '3 flawed pieces of work' })
    expect(shapeFacts({ ...totals, caught: 1 }, null, 1).at(-1)).toEqual({ name: 'Caught', value: '1 flawed piece of work' })
  })
})
