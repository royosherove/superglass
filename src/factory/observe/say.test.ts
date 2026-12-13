import { describe, expect, it } from 'vitest'
import type { ArchDocument, FactoryRun, RunItem, RunSpan, RunTotals } from '../../model/types'
import { readFactory, readRun, simulate, startSimulation } from '../engine'
import type { CaseSummary, FactoryGraph } from '../engine'
import { busyLine, emails, emailsKept, lanes, ticketToPr, toldSplit, toldSplitSteps, toldTicketSteps } from '../engine/testcases'
import { DAY, factoryDoc, HOUR, scenario } from '../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import { MAKER_SHAPES } from '../../testing/makerPacks'
import { NAMED_AGENTS } from '../../testing/namedAgents'
import { NAMED_SERVICES } from '../../testing/namedServices'
import { formatClock, formatCount, formatSpan, outcomeWords } from '../words'
import { WAIT_WORDS } from '../waits'
import { cells, HELD, sayRow, sayRun, sayShape, sayWork } from './say'
import type { SayContext } from './say'
import { visitsAt } from './shape'
import { findRow, listRows, traceOf } from './trace'
import type { Trace, TraceRow } from './trace'
import { workOf } from './work'
import type { WorkRow } from './work'

/*
 * Every sentence of the Observe view (docs/design/ai-factory-observe.md, 6.4 "What sayRow says", 3.5 a and c):
 * first on rows written by hand, one for each line of the design's table, with the design's own examples as
 * the expected text (where words.ts says a figure another way, "0.25 s" for "249 ms", the figure is words.ts's
 * and the sentence the design's); then on real runs.
 *
 * The rows and the record written by hand stay, beside the rule that tests run on records the engine makes
 * (docs/design/ai-factory-spec.md, 15.3): they hold the designs' own example sentences to the letter ("CI
 * pipeline worked on pull request 27 for 9 min: failed."), with figures no run of the engine is promised to
 * have, and rows the engine does not make (a call nobody is known to have made, a shape the drawing has lost,
 * a visit with every kind of hold at once). Every line of the specification's table (11.5) is also said of a
 * real row of the engine's fixtures, from that row's own figures, in index.test.ts.
 */

/* ------------------------------------------------- a drawing and a record, by hand */

const SHAPES: ShapeSpec[] = [
  { id: 'chat', role: 'source', by: 'person', makes: 'request', label: 'Chat message' },
  { id: 'chief', by: 'agent', workers: 1, label: 'Chief of staff' },
  { id: 'loop', by: 'agent', label: 'Agent loop' },
  { id: 'gateway', by: 'system', label: 'LLM gateway' },
  { id: 'bedrock', by: 'system', label: 'Bedrock' },
  { id: 'memory', by: 'system', label: 'Long-term memory' },
  { id: 'coding', by: 'agent', workers: 6, label: 'Coding agent' },
  { id: 'computer', by: 'system', workers: 10, label: 'Cloud computer' },
  { id: 'mail', by: 'agent', label: 'Mail agent' },
  { id: 'ci', by: 'code', workers: 4, label: 'CI pipeline' },
  { id: 'reviewer', by: 'person', workers: 2, hours: 'office', label: 'Reviewer' },
  { id: 'production', by: 'system', label: 'Production' },
]

const CONNECTORS: ConnectorSpec[] = [
  { id: 'e1', from: 'chat', to: 'chief' },
  { id: 'e2', from: 'chief', to: 'coding' },
  { id: 'l_gw', from: 'loop', to: 'gateway', role: 'call', carries: 'model-call' },
  { id: 'gw_bed', from: 'gateway', to: 'bedrock', role: 'call', carries: 'model-call' },
  { id: 'l_read', from: 'loop', to: 'memory', role: 'call', carries: 'context' },
  { id: 'l_write', from: 'loop', to: 'memory', role: 'call', carries: 'memory' },
  { id: 'c_gw', from: 'coding', to: 'gateway', role: 'call', carries: 'model-call', times: 8 },
  { id: 'c_comp', from: 'coding', to: 'computer', role: 'uses' },
  { id: 'e3', from: 'coding', to: 'ci' },
  { id: 'e4', from: 'ci', to: 'reviewer', on: 'passed' },
  { id: 'e5', from: 'reviewer', to: 'production', on: 'approved' },
]

const NO_TOTALS: RunTotals = {
  started: 0,
  done: 0,
  failed: 0,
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

function record(items: RunItem[], spans: RunSpan[], more: Partial<FactoryRun> = {}): FactoryRun {
  return {
    format: 'superglass-run',
    version: 1,
    id: 'r',
    source: 'simulated',
    scenario: scenario(),
    seed: 1,
    asDrawn: false,
    basis: '',
    engine: 2,
    part: 'load',
    names: {},
    ended: 0,
    stopped: 'finished',
    items,
    spans,
    marks: [],
    totals: NO_TOTALS,
    stations: {},
    checks: [],
    ...more,
  }
}

const item = (id: number, more: Partial<RunItem> = {}): RunItem => ({
  id,
  case: id,
  parent: null,
  call: false,
  kinds: [[id * 60, 'request']],
  born: id * 60,
  ended: id * 60 + 3600,
  fate: 'done',
  into: null,
  outcome: 'done',
  count: 1,
  cost: 0,
  tokens: 0,
  ...more,
})

/** Twenty-seven pieces of work, so that the last is "27"; then the calls the sentences are about. */
const ITEMS: RunItem[] = [
  ...Array.from({ length: 27 }, (_unused, id) => item(id)),
  item(27, { case: 0, parent: 0, call: true, kinds: [[10, 'model-call']], born: 10, ended: 18 }),
  item(28, { case: 0, parent: 27, call: true, kinds: [[10, 'model-call']], born: 10, ended: 18 }),
  item(29, { case: 0, parent: 0, call: true, kinds: [[20, 'context']], born: 20, ended: 20.25 }),
  item(30, { case: 0, parent: 0, call: true, kinds: [[30, 'memory']], born: 30, ended: 30.4 }),
  item(31, { case: 26, parent: 26, call: true, kinds: [[1600, 'model-call']], born: 1600, ended: 1697.5 }),
]

const span = (id: number, of: number, kind: RunSpan['kind'], at: string, start: number, end: number, more: Partial<RunSpan> = {}): RunSpan => ({
  id,
  item: of,
  case: ITEMS[of].case,
  kind,
  at,
  start,
  end,
  ...more,
})

const SPANS: RunSpan[] = [
  span(0, 0, 'work', 'loop', 1, 100, { lap: 1, by: 'agent', outcome: 'done' }),
  span(1, 27, 'move', 'l_gw', 10, 10),
  span(2, 27, 'work', 'gateway', 10, 18, { lap: 1, outcome: 'done' }),
  span(3, 28, 'move', 'gw_bed', 10, 10),
  span(4, 28, 'work', 'bedrock', 10, 18, { lap: 1, outcome: 'done', cost: 0.03, tokens: 4000 }),
  span(5, 29, 'move', 'l_read', 20, 20),
  span(6, 29, 'work', 'memory', 20, 20.25, { lap: 1, outcome: 'done' }),
  span(7, 30, 'move', 'l_write', 30, 30),
  span(8, 30, 'work', 'memory', 30, 30.4, { lap: 1, outcome: 'done' }),
  span(9, 26, 'work', 'coding', 1560, 2520, { lap: 1, by: 'agent', outcome: 'done' }),
  span(10, 26, 'work', 'computer', 1560, 2520, { via: 'c_comp', cost: 0.13 }),
  span(11, 31, 'move', 'c_gw', 1600, 1600),
  span(12, 31, 'work', 'gateway', 1600, 1697.5, { lap: 1, outcome: 'done' }),
]

const doc: ArchDocument = factoryDoc(SHAPES, CONNECTORS)
doc.nodes.ci.concept = 'ci-pipeline'
doc.nodes.gateway.concept = 'llm-gateway'
// A store (2.7): a call into it reads it or writes to it; a call into any other shape here is a call.
doc.nodes.memory.concept = 'long-term-memory'
doc.nodes.reviewer.concept = 'reviewer'
const graph: FactoryGraph = readFactory(doc)
const run = record(ITEMS, SPANS, { ended: 30 * HOUR })
/**
 * The list of this record calls every piece of work but the first a pull request ("Pull request 27"), and has no
 * name for the first: the rows written of it below are a request, a signal or a task as each line of the table
 * needs, and a sentence then calls the work by the kind it was at that row.
 */
const ctx: SayContext = { doc, run, graph, workName: (caseId) => (caseId === 0 ? '' : `Pull request ${caseId + 1}`) }

type Segment = TraceRow['segments'][number]

/** A row written by hand: its times are those of its stretches. */
function row(input: Partial<TraceRow> & { segments?: Segment[] }): TraceRow {
  const segments = input.segments ?? []
  const sum = (kinds: Array<Segment['kind']>): number => segments.filter((segment) => kinds.includes(segment.kind)).reduce((total, segment) => total + segment.end - segment.start, 0)
  return {
    id: 'v0:x:1',
    type: 'visit',
    parent: 'c0',
    children: [],
    depth: 1,
    case: 0,
    item: 0,
    station: null,
    cameBy: null,
    lap: 1,
    call: false,
    kind: 'request',
    title: '',
    name: '',
    start: segments.length > 0 ? segments[0].start : 0,
    end: segments.length > 0 ? segments[segments.length - 1].end : 0,
    waited: sum(['wait']),
    held: sum(['hold']),
    worked: sum(['work', 'out']),
    cost: 0,
    tokens: 0,
    costAll: input.cost ?? 0,
    tokensAll: input.tokens ?? 0,
    recorded: false,
    spans: [],
    ...input,
    segments,
  }
}

const MIN = 60
const DAYS = 86_400

describe('sayRow: the table of 6.4, line by line', () => {
  const build = row({ id: 'v26:ci:1', case: 26, item: 26, station: 'ci', kind: 'pull-request', title: 'CI pipeline', segments: [{ kind: 'work', start: 1000, end: 1000 + 9 * MIN }], outcome: 'failed' })

  it('a visit that ended', () => {
    expect(sayRow(build, ctx)).toBe('CI pipeline worked on pull request 27 for 9 min: failed.')
  })

  it('a visit with a wait', () => {
    const review = row({
      id: 'v20:reviewer:1',
      case: 20,
      item: 20,
      station: 'reviewer',
      kind: 'pull-request',
      title: 'Reviewer',
      segments: [
        { kind: 'wait', start: 500, end: 500 + 2.8 * DAYS },
        { kind: 'work', start: 500 + 2.8 * DAYS, end: 500 + 2.8 * DAYS + 20 * MIN },
      ],
      outcome: 'approved',
    })
    expect(sayRow(review, ctx)).toBe('Pull request 21 stood in line at Reviewer for 2.8 days, then Reviewer worked on it for 20 min: approved.')
    // The same visit while it is still in line, and once the work has begun.
    expect(sayRow(review, ctx, 500 + 2.1 * DAYS)).toBe('Pull request 21 is in line at Reviewer: 2.1 days so far.')
    expect(sayRow(review, ctx, 500 + 2.8 * DAYS + 5 * MIN)).toBe('Reviewer is working on pull request 21: 5 min so far.')
  })

  it('a visit under way', () => {
    expect(sayRow(build, ctx, 1000 + 2 * MIN)).toBe('CI pipeline is working on pull request 27: 2 min so far.')
    // A row the record ends in the middle of is said as it stands there, with no moment given.
    const open = row({ id: 'v26:ci:1', case: 26, item: 26, station: 'ci', kind: 'pull-request', title: 'CI pipeline', segments: [{ kind: 'work', start: 1000, end: 1000 + 2 * MIN }] })
    expect(open.outcome).toBeUndefined()
    expect(sayRow(open, ctx)).toBe('CI pipeline is working on pull request 27: 2 min so far.')
    // A moment at or after its end: it ended.
    expect(sayRow(build, ctx, 1000 + 9 * MIN)).toBe('CI pipeline worked on pull request 27 for 9 min: failed.')
    expect(sayRow(build, ctx, 999)).toBe('CI pipeline has not begun yet.')
  })

  const call = row({ id: 'v28:bedrock:1', case: 0, item: 28, call: true, station: 'bedrock', cameBy: 'gw_bed', kind: 'model-call', title: 'Bedrock', depth: 4, segments: [{ kind: 'work', start: 10, end: 18 }], outcome: 'done', cost: 0.03, tokens: 4000 })

  it('a call', () => {
    expect(sayRow(call, ctx)).toBe('Agent loop called Bedrock through LLM gateway: 8 s, 4k tokens, $0.03.')
    // The gateway's own row: it cost nothing itself; the call did, with what it called in turn.
    const through = row({ id: 'v27:gateway:1', case: 0, item: 27, call: true, station: 'gateway', cameBy: 'l_gw', kind: 'model-call', title: 'LLM gateway', depth: 3, segments: [{ kind: 'work', start: 10, end: 18 }], outcome: 'done', costAll: 0.03, tokensAll: 4000 })
    expect(sayRow(through, ctx)).toBe('Agent loop called LLM gateway: 8 s, 4k tokens, $0.03.')
    expect(sayRow(call, ctx, 13)).toBe('Agent loop is calling Bedrock through LLM gateway: 3 s so far.')
    expect(sayRow({ ...call, outcome: 'failed' }, ctx)).toBe('Agent loop called Bedrock through LLM gateway: failed after 8 s, 4k tokens, $0.03.')
  })

  it('a read, a write', () => {
    const read = row({ id: 'v29:memory:1', item: 29, call: true, station: 'memory', cameBy: 'l_read', kind: 'context', title: 'Long-term memory', segments: [{ kind: 'work', start: 20, end: 20.25 }], outcome: 'done' })
    const write = row({ id: 'v30:memory:1', item: 30, call: true, station: 'memory', cameBy: 'l_write', kind: 'memory', title: 'Long-term memory', segments: [{ kind: 'work', start: 30, end: 30.4 }], outcome: 'done' })
    expect(sayRow(read, ctx)).toBe('Agent loop read Long-term memory: 0.25 s.')
    expect(sayRow(write, ctx)).toBe('Agent loop wrote to Long-term memory: 0.4 s.')
    // 2.7: a connector into a store writes when it carries a memory write, a trace or a file, and reads otherwise.
    // Where the drawing has lost the connector the row came by, by what the call carried: a file writes, a lesson reads.
    expect(sayRow({ ...write, cameBy: null, kind: 'file' }, ctx)).toBe('Agent loop wrote to Long-term memory: 0.4 s.')
    expect(sayRow({ ...write, cameBy: null, kind: 'lesson' }, ctx)).toBe('Agent loop read Long-term memory: 0.4 s.')
    // A shape that is no store is called, whatever the call carries: the lens counts no read there either.
    expect(sayRow({ ...read, station: 'gateway', title: 'LLM gateway' }, ctx)).toBe('Agent loop called LLM gateway: 0.25 s.')
    expect(sayRow(read, ctx, 20.1)).toBe('Agent loop is reading Long-term memory: 0.1 s so far.')
    expect(sayRow(write, ctx, 30.2)).toBe('Agent loop is writing to Long-term memory: 0.2 s so far.')
  })

  it('a fold', () => {
    const calls: Segment[] = Array.from({ length: 8 }, (_unused, index) => ({ kind: 'work' as const, start: 1600 + index * 100, end: 1600 + index * 100 + 97.5 }))
    const fold = row({ id: 'fv31:gateway:1', type: 'fold', case: 26, item: 31, call: true, station: 'gateway', cameBy: 'c_gw', kind: 'model-call', title: 'LLM gateway', depth: 2, segments: calls, count: 8, outcomes: { done: 8 }, costAll: 0.24, tokensAll: 32000 })
    expect(sayRow(fold, ctx)).toBe('Coding agent called LLM gateway 8 times: 13 min in all, $0.24.')
    expect(sayRow({ ...fold, count: 3, costAll: 0, outcomes: { done: 2, failed: 1 } }, ctx)).toBe('Coding agent called LLM gateway 3 times: 13 min in all, 1 failed.')
  })

  it('held', () => {
    const asked = row({
      id: 'v0:mail:1',
      station: 'mail',
      kind: 'signal',
      title: 'Mail agent',
      segments: [
        { kind: 'work', start: 0, end: 2 * MIN },
        { kind: 'hold', start: 2 * MIN, end: 2 * MIN + 2.6 * DAYS, reason: 'answer' },
        { kind: 'work', start: 2 * MIN + 2.6 * DAYS, end: 2 * MIN + 2.6 * DAYS + 57 },
      ],
      outcome: 'done',
    })
    expect(sayRow(asked, ctx, 2 * MIN + 20 * HOUR)).toBe('Signal 1 is held at Mail agent for an answer: 20 h so far.')
    expect(sayRow(asked, ctx)).toBe('Mail agent worked on signal 1 for 3 min and held it for an answer for 2.6 days: done.')
    const machine = row({ station: 'coding', kind: 'task', title: 'Coding agent', segments: [{ kind: 'hold', start: 0, end: 10, reason: 'machine' }, { kind: 'work', start: 10, end: 610 }], outcome: 'done' })
    expect(sayRow(machine, ctx)).toBe('Task 1 was held at Coding agent for a machine for 10 s, then Coding agent worked on it for 10 min: done.')
    expect(sayRow(machine, ctx, 4)).toBe('Task 1 is held at Coding agent for a machine: 4 s so far.')
  })

  it('a visit that was held, worked, asked and was held again is told in the order it went, each hold with what it was for', () => {
    // Ten seconds for a machine, two minutes of work, 2.6 days for the answer, ten seconds for a machine again, 57 seconds of work.
    const answer = 10 + 2 * MIN
    const back = answer + 2.6 * DAYS
    const visit = row({
      id: 'v0:mail:1',
      station: 'mail',
      kind: 'signal',
      title: 'Mail agent',
      segments: [
        { kind: 'hold', start: 0, end: 10, reason: 'machine' },
        { kind: 'work', start: 10, end: answer },
        { kind: 'hold', start: answer, end: back, reason: 'answer' },
        { kind: 'hold', start: back, end: back + 10, reason: 'machine' },
        { kind: 'work', start: back + 10, end: back + 67 },
      ],
      outcome: 'done',
    })
    expect(sayRow(visit, ctx)).toBe('Signal 1 was held at Mail agent for a machine for 10 s, then Mail agent worked on it for 3 min and held it for an answer for 2.6 days and for a machine for 10 s: done.')
    // The time said with a reason is the time held for that reason, never all the holds under the longest one's name.
    const short = row({ station: 'mail', kind: 'signal', title: 'Mail agent', segments: [{ kind: 'hold', start: 0, end: 10, reason: 'machine' }, { kind: 'work', start: 10, end: 40 }, { kind: 'hold', start: 40, end: 60, reason: 'answer' }, { kind: 'work', start: 60, end: 65 }], outcome: 'done' })
    expect(sayRow(short, ctx)).toBe('Signal 1 was held at Mail agent for a machine for 10 s, then Mail agent worked on it for 35 s and held it for an answer for 20 s: done.')
    // In line, held, worked on, then held for an answer.
    const all = row({ station: 'mail', kind: 'signal', title: 'Mail agent', segments: [{ kind: 'wait', start: 0, end: 60 }, { kind: 'hold', start: 60, end: 70, reason: 'machine' }, { kind: 'work', start: 70, end: 100 }, { kind: 'hold', start: 100, end: 400, reason: 'answer' }, { kind: 'work', start: 400, end: 410 }], outcome: 'approved' })
    expect(sayRow(all, ctx)).toBe('Signal 1 stood in line at Mail agent for 1 min and was held for a machine for 10 s, then Mail agent worked on it for 40 s and held it for an answer for 5 min: approved.')
    // Held twice for one thing: said once, with all of its time.
    const twice = row({ station: 'mail', kind: 'signal', title: 'Mail agent', segments: [{ kind: 'work', start: 0, end: 30 }, { kind: 'hold', start: 30, end: 60, reason: 'answer' }, { kind: 'work', start: 60, end: 90 }, { kind: 'hold', start: 90, end: 180, reason: 'answer' }, { kind: 'work', start: 180, end: 190 }], outcome: 'done' })
    expect(sayRow(twice, ctx)).toBe('Mail agent worked on signal 1 for 1.2 min and held it for an answer for 2 min: done.')
    // Held and never worked on, and a hold nobody gave a reason for.
    expect(sayRow(row({ station: 'mail', kind: 'signal', title: 'Mail agent', segments: [{ kind: 'hold', start: 0, end: 90, reason: 'budget' }], outcome: 'overBudget' }), ctx)).toBe('Signal 1 was held at Mail agent for the budget for 1.5 min: over budget.')
    expect(sayRow(row({ station: 'mail', kind: 'signal', title: 'Mail agent', segments: [{ kind: 'hold', start: 0, end: 90 }, { kind: 'work', start: 90, end: 100 }], outcome: 'done' }), ctx)).toBe('Signal 1 was held at Mail agent for 1.5 min, then Mail agent worked on it for 10 s: done.')
  })

  it('the words for why work is held are one table, which the side tab says too', () => {
    expect(HELD).toEqual({
      answer: 'for an answer',
      machine: 'for a machine',
      hours: 'for opening hours',
      parts: 'for the other parts',
      batch: 'for the rest of a batch',
      budget: 'for the budget',
      crash: 'after a crash',
      // The time a waiting place holds work on purpose (3.1): a hold, not a wait.
      timer: 'for a timer',
    })
    // They are read from the product's one table of why work waits (ai-factory-toc.md, T6), which the hover on the
    // stage and Story's caption read too: its eight rows for a hold, and not its row for a line.
    for (const reason of Object.keys(HELD) as Array<keyof typeof HELD>) expect(HELD[reason]).toBe(WAIT_WORDS[reason])
    expect(Object.keys(WAIT_WORDS).filter((reason) => !(reason in HELD))).toEqual(['line'])
    for (const [reason, words] of Object.entries(HELD)) {
      const held = row({ station: 'mail', kind: 'signal', title: 'Mail agent', segments: [{ kind: 'hold', start: 0, end: 30, reason: reason as keyof typeof HELD }], outcome: 'done' })
      expect(sayRow(held, ctx)).toBe(`Signal 1 was held at Mail agent ${words} for 30 s: done.`)
      expect(sayRow(held, ctx, 12)).toBe(`Signal 1 is held at Mail agent ${words}: 12 s so far.`)
    }
  })

  it('a unit in use', () => {
    const unit = row({ id: 'u10', type: 'uses', case: 26, item: 26, station: 'computer', cameBy: 'c_comp', kind: 'pull-request', title: 'Cloud computer', depth: 2, segments: [{ kind: 'work', start: 1560, end: 1560 + 16 * MIN }], cost: 0.13, spans: [10] })
    expect(sayRow(unit, ctx)).toBe('Coding agent had a Cloud computer for 16 min: $0.13.')
    expect(sayRow({ ...unit, cost: 0, costAll: 0 }, ctx)).toBe('Coding agent had a Cloud computer for 16 min.')
    expect(sayRow(unit, ctx, 1560 + 4 * MIN)).toBe('Coding agent has a Cloud computer: 4 min so far.')
  })

  it('a stay inside a shape', () => {
    // Eight rows directly inside, sixteen in all: the trace says how many are under it.
    const inside = Array.from({ length: 8 }, (_unused, index) => row({ id: `v0:chief/s${index}:1`, parent: 'd0:chief:1', depth: 2, children: [`v${40 + index}:chief/t:1`] }))
    const under = inside.map((_parent, index) => row({ id: `v${40 + index}:chief/t:1`, parent: `v0:chief/s${index}:1`, depth: 3, call: true }))
    const stay = row({ id: 'd0:chief:1', type: 'inside', station: 'chief', kind: 'request', title: 'Chief of staff', segments: [{ kind: 'work', start: 1, end: 1 + 2 * MIN }], outcome: 'done', children: inside.map((one) => one.id) })
    const trace: Trace = { root: 'c0', rows: new Map([stay, ...inside, ...under].map((one) => [one.id, one])) }
    const own: SayContext = { ...ctx, trace }
    expect(sayRow(stay, own)).toBe('Chief of staff had request 1 for 2 min, in 16 rows: done.')
    expect(sayRow({ ...stay, outcome: 'denied' }, own)).toBe('Chief of staff had request 1 for 2 min, in 16 rows: denied.')
    // One row under it, and none.
    const leaf = row({ id: 'v0:chief/only:1', parent: 'd0:chief:1', depth: 2 })
    expect(sayRow({ ...stay, children: [leaf.id] }, { ...ctx, trace: { root: 'c0', rows: new Map([[leaf.id, leaf]]) } })).toBe('Chief of staff had request 1 for 2 min, in 1 row: done.')
    expect(sayRow({ ...stay, children: [] }, own)).toBe('Chief of staff had request 1 for 2 min: done.')
    // Without the trace at hand a row knows only the rows directly under it (8 here, of 16): the sentence says no
    // number rather than another one, whoever asks.
    expect(sayRow(stay, ctx)).toBe('Chief of staff had request 1 for 2 min: done.')
    expect(sayRow(stay, ctx)).not.toMatch(/rows?\b/)
    expect(sayRow(stay, ctx, 31)).toBe('Chief of staff has request 1: 30 s so far.')
    expect(sayRow(stay, own, 31)).toBe('Chief of staff has request 1: 30 s so far.')
  })

  it('a step that is not on the drawing', () => {
    const step = row({ id: 'x57', type: 'offDrawing', station: null, kind: 'tool-call', title: 'web_search', name: 'web_search', segments: [{ kind: 'work', start: 100, end: 104 }] })
    expect(sayRow(step, ctx)).toBe('web_search, a tool call that is not on the drawing: 4 s.')
  })

  it('the piece of work itself', () => {
    const whole = row({ id: 'c26', type: 'work', parent: null, depth: 0, case: 26, item: 26, kind: 'pull-request', title: 'Pull request 27', start: 1560, end: 1560 + 43 * MIN, outcome: 'done', costAll: 2.04, tokensAll: 144000 })
    expect(sayRow(whole, ctx)).toBe('Pull request 27: done after 43 min, $2.04, 144k tokens.')
    expect(sayRow(whole, ctx, 1560 + 15 * MIN)).toBe('Pull request 27 is in the factory: 15 min so far.')
    expect(sayRow(whole, ctx, 0)).toBe('Pull request 27 has not entered yet.')
    // A label is said as written, and like every sentence this one begins with a capital.
    const labelled = { ...whole, title: 'tax form' }
    expect(sayRow(labelled, ctx)).toBe('Tax form: done after 43 min, $2.04, 144k tokens.')
    expect(sayRow(labelled, ctx, 1560 + 15 * MIN)).toBe('Tax form is in the factory: 15 min so far.')
    expect(sayRow(labelled, ctx, 0)).toBe('Tax form has not entered yet.')
  })
})

describe('sayRow: names, counts and nothing', () => {
  it('calls a piece of work what the list of all work calls it, lower case inside a sentence when that is a kind and a number', () => {
    const early = row({ station: 'chief', kind: 'request', title: 'Chief of staff', segments: [{ kind: 'work', start: 0, end: 120 }], outcome: 'done' })
    // The list calls it by the kind it ended as: the row of the time it was still a request says the same name,
    // so a sentence, the card and the list call one piece of work one thing.
    const listed = (name: string): SayContext => ({ ...ctx, workName: () => name })
    expect(sayRow(early, listed('Pull request 1'))).toBe('Chief of staff worked on pull request 1 for 2 min: done.')
    expect(sayRow({ ...early, segments: [{ kind: 'wait', start: 0, end: 60 }], waited: 60, worked: 0, outcome: 'timedOut' }, listed('Pull request 1'))).toBe('Pull request 1 stood in line at Chief of staff for 1 min: timed out.')
    expect(sayRow(early, listed('Approval request 1'))).toBe('Chief of staff worked on approval request 1 for 2 min: done.')
    // What a scenario's start calls its first piece of work is no kind and a number: as it was written.
    expect(sayRow(early, listed('Acme, March close'))).toBe('Chief of staff worked on Acme, March close for 2 min: done.')
    expect(sayRow(early, listed('Order 1'))).toBe('Chief of staff worked on Order 1 for 2 min: done.')
    // Where the list has no name for it: the kind it was at that row, and its number.
    for (const none of [ctx, listed(''), listed('A piece of work')]) {
      expect(sayRow(early, none)).toBe('Chief of staff worked on request 1 for 2 min: done.')
      expect(sayRow({ ...early, kind: 'pull-request' }, none)).toBe('Chief of staff worked on pull request 1 for 2 min: done.')
      expect(sayRow({ ...early, kind: 'approval' }, none)).toBe('Chief of staff worked on approval request 1 for 2 min: done.')
      // A kind nobody knows reads as a task, as everywhere.
      expect(sayRow({ ...early, kind: 'no-such-kind' }, none)).toBe('Chief of staff worked on task 1 for 2 min: done.')
    }
  })

  it('a label stays as it was written', () => {
    const labelled = record([item(0, { label: 'Tax form 1040' })], [])
    const own: SayContext = { ...ctx, run: labelled, workName: () => 'Tax form 1040' }
    const visit = row({ station: 'ci', kind: 'pull-request', title: 'CI pipeline', segments: [{ kind: 'work', start: 0, end: 540 }], outcome: 'passed' })
    expect(sayRow(visit, own)).toBe('CI pipeline worked on Tax form 1040 for 9 min: passed.')
    expect(sayRow({ ...visit, segments: [{ kind: 'wait', start: 0, end: 60 }], waited: 60, worked: 0, outcome: 'timedOut' }, own)).toBe('Tax form 1040 stood in line at CI pipeline for 1 min: timed out.')
  })

  it('a time of no length is said in words, never as a nought', () => {
    const passed = row({ station: 'reviewer', kind: 'pull-request', title: 'Reviewer', segments: [{ kind: 'wait', start: 50, end: 50 }], outcome: 'done' })
    expect(sayRow(passed, ctx)).toBe('Pull request 1 passed Reviewer at once: done.')
    expect(sayRow({ ...passed, station: 'production', title: 'Production' }, ctx)).toBe('Pull request 1 came to Production: done.')
    expect(sayRow({ ...passed, station: 'chat', title: 'Chat message', kind: 'request', outcome: undefined, spans: [0] }, ctx)).toBe('Request 1 entered at Chat message.')
    // Work that was refused at a shape did not pass it: the sentence says what went wrong there, as sayWork does.
    expect(sayRow({ ...passed, outcome: 'turnedAway' }, ctx)).toBe('Pull request 1 came to Reviewer: turned away.')
    expect(sayRow({ ...passed, outcome: 'overBudget' }, ctx)).toBe('Pull request 1 came to Reviewer: over budget.')
    expect(sayRow({ ...passed, outcome: 'gaveUp' }, ctx)).toBe('Pull request 1 came to Reviewer: gave up.')
    for (const outcome of ['failed', 'rejected', 'denied', 'timedOut']) expect(sayRow({ ...passed, outcome }, ctx)).not.toContain('passed')
    // A warning, or any other word, is how it went on.
    expect(sayRow({ ...passed, outcome: 'changed' }, ctx)).toBe(`Pull request 1 passed Reviewer at once: ${outcomeWords('changed')}.`)
    expect(outcomeWords('changed')).toBe('sent back with changes')
    expect(sayRow({ ...passed, outcome: 'kept' }, ctx)).toBe('Pull request 1 passed Reviewer at once: kept.')
    const call = row({ item: 29, call: true, station: 'memory', cameBy: 'l_read', kind: 'context', title: 'Long-term memory', segments: [], start: 20, end: 20, outcome: 'done' })
    expect(sayRow(call, ctx)).toBe('Agent loop read Long-term memory: at once.')
    expect(sayRow({ ...call, outcome: 'denied' }, ctx)).toBe('Agent loop read Long-term memory: denied at once.')
  })

  it('money and tokens that are nothing are left out', () => {
    const free = row({ item: 27, call: true, station: 'gateway', cameBy: 'l_gw', kind: 'model-call', title: 'LLM gateway', segments: [{ kind: 'work', start: 10, end: 18 }], outcome: 'done' })
    expect(sayRow(free, ctx)).toBe('Agent loop called LLM gateway: 8 s.')
    expect(sayRow({ ...free, tokensAll: 1 }, ctx)).toBe('Agent loop called LLM gateway: 8 s, 1 token.')
    expect(sayRow({ ...free, costAll: 1.5 }, ctx)).toBe('Agent loop called LLM gateway: 8 s, $1.50.')
    expect(sayRow(free, ctx)).not.toContain('$0')
  })

  it('a shape the drawing no longer has, and a call nobody is known to have made, are still said', () => {
    const gone = row({ station: 'gone', kind: 'task', title: 'A shape that is no longer in the drawing', segments: [{ kind: 'work', start: 0, end: 60 }], outcome: 'done' })
    expect(sayRow(gone, ctx)).toBe('A shape that is no longer in the drawing worked on task 1 for 1 min: done.')
    const orphan = row({ item: 999, call: true, station: 'bedrock', kind: 'model-call', title: 'Bedrock', segments: [{ kind: 'work', start: 0, end: 8 }], outcome: 'done' })
    expect(sayRow(orphan, ctx)).toBe('Bedrock was called: 8 s.')
  })
})

/* ------------------------------------------------------------------ on real runs */

interface Made {
  doc: ArchDocument
  graph: FactoryGraph
  run: FactoryRun
  work: WorkRow[]
  ctx: SayContext
}

function make(spec: { shapes: ShapeSpec[]; connectors: ConnectorSpec[] }, how: Parameters<typeof scenario>[0] = {}, inner?: Parameters<typeof factoryDoc>[2]): Made {
  const made = factoryDoc(spec.shapes, spec.connectors, inner)
  const read = readFactory(made)
  const ran = simulate(read, scenario(how))
  const work = workOf(ran, read, made)
  const names = new Map(work.map((one) => [one.case, one.name]))
  return { doc: made, graph: read, run: ran, work, ctx: { doc: made, run: ran, graph: read, workName: (caseId) => names.get(caseId) ?? '' } }
}

const day = { load: 'stream' as const, clock: { lasts: 8 * HOUR } }

/** A small factory with the design's names: a request becomes a pull request and ships, or fails at the build. */
const named = (ciFails: number): { shapes: ShapeSpec[]; connectors: ConnectorSpec[] } => ({
  shapes: [
    { id: 'chat', role: 'source', by: 'person', makes: 'request', every: 600, label: 'Chat message' },
    { id: 'coding', by: 'agent', workers: 2, takes: 30 * MIN, cost: 0.75, tokens: 60000, makes: 'pull-request', label: 'Coding agent' },
    { id: 'ci', by: 'code', workers: 4, takes: 10 * MIN, outcomes: ciFails >= 1 ? { failed: 1 } : ciFails <= 0 ? { passed: 1 } : { passed: 1 - ciFails, failed: ciFails }, label: 'CI pipeline' },
    { id: 'production', by: 'system', label: 'Production' },
  ],
  connectors: [
    { id: 'e1', from: 'chat', to: 'coding' },
    { id: 'e2', from: 'coding', to: 'ci' },
    { id: 'e3', from: 'ci', to: 'production', on: 'passed' },
  ],
})

describe('sayRun', () => {
  it('a run of one piece of work', () => {
    const { run: one, ctx: own } = make(named(0))
    expect(one.totals.started).toBe(1)
    expect(sayRun(one, own)).toBe('1 piece of work, done in 40 min. $0.75, 60k tokens.')
    const { run: red, ctx: its } = make(named(1))
    expect(sayRun(red, its)).toBe('1 piece of work, failed after 40 min. $0.75, 60k tokens.')
    const free = make({ shapes: [{ id: 'src', role: 'source', by: 'system' }, { id: 'step', by: 'code', takes: 90 }], connectors: [{ id: 'e1', from: 'src', to: 'step' }] })
    expect(sayRun(free.run, free.ctx)).toBe('1 piece of work, done in 1.5 min.')
  })

  it('a working day: how many, how they ended, what it cost and for each one done', () => {
    const totals: RunTotals = { ...NO_TOTALS, started: 48, done: 18, failed: 22, open: 8, cost: 54.87, costPerDone: 54.87 / 18, tokens: 4_100_000 }
    const written = record(ITEMS, SPANS, { ended: 8 * HOUR, totals })
    expect(sayRun(written, { ...ctx, run: written })).toBe('48 pieces of work in 8 h: 18 done, 22 failed, 8 still open. $54.87, $3.05 for each one done. 4.1M tokens.')
    const dropped = record(ITEMS, SPANS, { ended: 8 * HOUR, totals: { ...totals, done: 45, failed: 0, dropped: 101, open: 0, started: 146, cost: 0, costPerDone: 0, tokens: 0 } })
    expect(sayRun(dropped, { ...ctx, run: dropped })).toBe('146 pieces of work in 8 h: 45 done, 101 dropped.')
    const none = record(ITEMS, SPANS, { ended: 2 * HOUR, totals: { ...totals, started: 5, done: 0, failed: 3, open: 2, cost: 4, costPerDone: null, tokens: 1 } })
    expect(sayRun(none, { ...ctx, run: none })).toBe('5 pieces of work in 2 h: none done, 3 failed, 2 still open. $4. 1 token.')
    // Thousands are grouped, as in the strip's headline for the same run.
    const many = record(ITEMS, SPANS, { ended: 5 * DAYS, totals: { ...totals, started: 15_000, done: 1200, failed: 300, dropped: 2500, open: 11_000, cost: 12_000, costPerDone: 10, tokens: 2_000_000_000 } })
    expect(sayRun(many, { ...ctx, run: many })).toBe('15,000 pieces of work in 5 days: 1,200 done, 300 failed, 2,500 dropped, 11,000 still open. $12,000, $10 for each one done. 2B tokens.')
  })

  it('agrees with the totals of a real day', () => {
    const { run: real, ctx: own } = make(emails(), day)
    const { started, done, failed, dropped, open } = real.totals
    expect(started).toBeGreaterThan(1)
    expect(done).toBeGreaterThan(0)
    // How they ended, each said when there are any, in this order.
    const ended = [`${formatCount(done)} done`, failed > 0 ? `${formatCount(failed)} failed` : '', dropped > 0 ? `${formatCount(dropped)} dropped` : '', open > 0 ? `${formatCount(open)} still open` : ''].filter((part) => part !== '').join(', ')
    expect(sayRun(real, own)).toMatch(new RegExp(`^${formatCount(started)} pieces of work in 8 h: ${ended}\\. \\$[\\d.,]+, \\$[\\d.]+ for each one done\\. [\\d.]+(k|M) tokens\\.$`))
    expect(sayRun(real, own.graph)).toBe(sayRun(real, own))
  })

  it('a run nothing entered', () => {
    // A tour tells the drawing and sends nothing (the specification's 2.3): the engine's run has no work in it.
    const quiet = make({ shapes: [{ id: 'src', role: 'source', by: 'system', every: 0 }, { id: 'step', by: 'code' }], connectors: [{ id: 'e1', from: 'src', to: 'step' }] }, { steps: [{ id: 't1', hops: [], say: 'This is the line.' }] })
    expect(quiet.run.items).toHaveLength(0)
    expect(sayRun(quiet.run, quiet.ctx)).toBe(quiet.run.ended > 0 ? `No work entered in ${formatSpan(quiet.run.ended)}.` : 'No work entered.')
    expect(sayRun(quiet.run, quiet.graph)).toBe(sayRun(quiet.run, quiet.ctx))
    const empty = record([], [])
    expect(sayRun(empty, { ...ctx, run: empty })).toBe('No work entered.')
    const waited = record([], [], { ended: 8 * HOUR, stopped: 'timeUp' })
    expect(sayRun(waited, { ...ctx, run: waited })).toBe('No work entered in 8 h.')
  })

  it('a run that is still being worked out is said as far as it has got', () => {
    const spec = busyLine()
    const made = factoryDoc(spec.shapes, spec.connectors)
    const read = readFactory(made)
    const growing = startSimulation(read, scenario(day))
    growing.advance(2 * HOUR)
    // The engine has not filled the totals in yet: the sentence is worked out from the record.
    expect(growing.run.totals.started).toBe(0)
    const entered = growing.run.items.filter((one) => one.parent === null).length
    const own: SayContext = { doc: made, run: growing.run, graph: read, workName: () => '' }
    expect(sayRun(growing.run, own)).toMatch(new RegExp(`^${entered} pieces of work in 2 h: `))
    expect(sayRun(growing.run, own)).toContain('still open')
    growing.advance(Infinity)
    expect(sayRun(growing.run, own)).toBe(sayRun(simulate(read, scenario(day)), own))
  })
})

describe('sayWork', () => {
  it('where it entered and how it ended', () => {
    const { work, ctx: own } = make(named(0))
    expect(sayWork(work[0], own)).toBe('Entered Mon 09:00 as a request at Chat message. Done at Production after 40 min, as a pull request.')
    const red = make(named(1))
    expect(sayWork(red.work[0], red.ctx)).toBe('Entered Mon 09:00 as a request at Chat message. Failed at CI pipeline after 40 min, as a pull request.')
  })

  it('work that is still open, work that was dropped, and what it ended as only when it changed', () => {
    const { work, ctx: own, run: real } = make(named(0.5), { load: 'stream', clock: { lasts: 1 * HOUR, hour: 14, day: 2 } })
    const open = work.filter((one) => one.fate === 'open')
    expect(open.length).toBeGreaterThan(0)
    const last = open[open.length - 1]
    expect(sayWork(last, own)).toMatch(/^Entered Wed 14:\d\d as a request at Chat message\. Still open at Coding agent after \d+(\.\d)? (s|min)\.$/)
    expect(real.items[last.case].kinds).toHaveLength(1)

    const mails = make(emails(), day)
    const dropped = mails.work.find((one) => one.fate === 'dropped') as WorkRow
    expect(sayWork(dropped, mails.ctx)).toMatch(/^Entered Mon \d\d:\d\d as an event at mailbox\. Dropped at filter after 0\.1 s, as a signal\.$/)
  })

  it('work that ended inside a shape says which', () => {
    const { work, ctx: own } = make(
      { shapes: [{ id: 'src', role: 'source', by: 'system', makes: 'request', label: 'Chat message' }, { id: 'door', by: 'agent', workers: 1, inside: 'inner', label: 'Chief of staff' }, { id: 'out', by: 'system' }], connectors: [{ id: 'e1', from: 'src', to: 'door' }, { id: 'e2', from: 'door', to: 'out' }] },
      {},
      { inner: { shapes: [{ id: 'loop', by: 'agent', takes: 40, label: 'Agent loop' }, { id: 'guard', by: 'code', takes: 2, outcomes: { denied: 1 }, label: 'Guardrail' }], connectors: [{ id: 'ie', from: 'loop', to: 'guard' }] } },
    )
    expect(work[0].endedAt).toBe('door/guard')
    expect(sayWork(work[0], own)).toBe('Entered Mon 09:00 as a request at Chat message. Denied at Guardrail, inside Chief of staff, after 42 s.')
  })
})

describe('sayShape', () => {
  const shape = (id: string) => graph.stations.get(id)!

  it('what a shape is, from its concept and its run properties', () => {
    expect(sayShape(shape('ci'), ctx)).toBe('A CI pipeline, worked by code, 4 at once')
    expect(sayShape(shape('gateway'), ctx)).toBe('An LLM gateway, worked by a system, any number at once')
    // A concept's name is said as it is written in the catalogue.
    expect(sayShape(shape('reviewer'), ctx)).toBe('A Reviewer, worked by people, 2 at once, in office hours')
    expect(sayShape(shape('coding'), ctx)).toBe('A shape, worked by agents, 6 at once')
    expect(sayShape(shape('chief'), ctx)).toBe('A shape, worked by an agent, 1 at once')
    expect(sayShape(shape('chat'), ctx)).toBe('A shape, where work starts')
  })

  it('a source that sends by itself, a waiting place, a shape with a diagram inside, a shape that takes no part', () => {
    const made = factoryDoc(
      [
        { id: 'src', role: 'source', by: 'system', makes: 'pull-request', every: 600 },
        { id: 'inbox', role: 'wait', by: 'system', holds: 20 },
        { id: 'door', by: 'agent', workers: 3, inside: 'inner' },
        { id: 'note', role: 'none' },
        { id: 'tests', by: 'code', workers: 0 },
        { id: 'plan', by: 'agent', workers: 1, hours: 'closed' },
      ],
      [{ id: 'e1', from: 'src', to: 'inbox' }, { id: 'e2', from: 'inbox', to: 'door' }],
      { inner: { shapes: [{ id: 'i1', by: 'agent', takes: 5 }], connectors: [] } },
    )
    made.nodes.inbox.concept = 'inbox'
    made.nodes.tests.concept = 'unit-tests'
    made.nodes.plan.concept = 'planning'
    const read = readFactory(made)
    const own: SayContext = { ...ctx, doc: made, graph: read }
    const say = (id: string): string => sayShape(read.stations.get(id)!, own)
    expect(say('src')).toBe('A shape, where work starts, a pull request every 10 min')
    expect(say('inbox')).toBe('An Inbox, where work waits for what comes next, 20 at most')
    expect(say('door')).toBe('A shape, with a diagram inside, 3 at once')
    expect(say('note')).toBe('A shape, which takes no part in a run')
    // A name that is many things, or a doing, takes no article.
    expect(say('tests')).toBe('Unit tests, worked by code, any number at once')
    expect(say('plan')).toBe('Planning, worked by an agent, 1 at once, closed')
  })
})

describe('sayShape: a name with or without "a"', () => {
  const CONCEPT_IDS = ['slack', 'teams', 'github', 'bedrock', 'claude-code', 'cursor', 'jenkins', 'deepseek-harness', 'rag-db', 'ask-person', 'post-message', 'production', 'long-term-memory', 'reflection', 'source-control', 'sagemaker-endpoint', 'kiro-web', 'evals', 'secret', 'storage', 'email', 'ide', 'gateway', 'user', ...NAMED_SERVICES.map((service) => service.id), ...MAKER_SHAPES.map((shape) => shape.id), ...NAMED_AGENTS.map((agent) => agent.id)]
  const made = factoryDoc(
    CONCEPT_IDS.map((id) => ({ id, by: 'system' as const })),
    [],
  )
  for (const id of CONCEPT_IDS) made.nodes[id].concept = id
  const read = readFactory(made)
  const own: SayContext = { ...ctx, doc: made, graph: read }
  const head = (id: string): string => sayShape(read.stations.get(id)!, own).split(',')[0]

  it('a product is called by its own name', () => {
    expect(head('slack')).toBe('Slack')
    expect(head('teams')).toBe('Microsoft Teams')
    expect(head('github')).toBe('GitHub')
    expect(head('bedrock')).toBe('AWS Bedrock')
    expect(head('claude-code')).toBe('Claude Code')
    expect(head('cursor')).toBe('Cursor')
    expect(head('jenkins')).toBe('Jenkins')
    expect(sayShape(read.stations.get('github')!, own)).toBe('GitHub, worked by a system, any number at once')
    expect(sayShape(read.stations.get('slack')!, own)).toMatch(/^Slack, where work starts/)
  })

  it('a named service that has a shape of its own is called by its name: "Datadog", never "A Datadog" or "An E2B"', () => {
    for (const { id, name } of NAMED_SERVICES) expect(head(id), id).toBe(name)
  })

  it('a service of a cloud maker is called by its name: "Cloudflare Workers", never "A Cloudflare Workers" or "An R2"', () => {
    for (const { id, name } of MAKER_SHAPES) {
      expect(head(id), id).toBe(name)
      expect(head(id), id).not.toMatch(/^An? /)
    }
  })

  it('a named always-on agent is called by its name: "OpenClaw", never "An OpenClaw", "An Instinct" or "A Hermes Agent"', () => {
    for (const { id, name } of NAMED_AGENTS) expect(head(id), id).toBe(name)
  })

  it('one of a kind of thing takes "a" or "an", also when its name ends in s or begins with capitals said as a word', () => {
    expect(head('deepseek-harness')).toBe('A DeepSeek harness')
    expect(head('rag-db')).toBe('A RAG DB')
    expect(head('sagemaker-endpoint')).toBe('A SageMaker endpoint')
    expect(head('kiro-web')).toBe('A Kiro web session')
    expect(head('ide')).toBe('An IDE')
    expect(head('gateway')).toBe('An API gateway')
    expect(head('user')).toBe('A User')
  })

  it('what is done, what there is no one of, and what is many things take none', () => {
    expect(head('ask-person')).toBe('Ask a person')
    expect(head('post-message')).toBe('Post to conversation')
    expect(head('production')).toBe('Production')
    expect(head('long-term-memory')).toBe('Long-term memory')
    expect(head('reflection')).toBe('Reflection')
    expect(head('source-control')).toBe('Source control')
    expect(head('storage')).toBe('Storage')
    expect(head('email')).toBe('Email')
    expect(head('evals')).toBe('Evals')
    expect(head('secret')).toBe('Secrets')
  })

  it('no concept of the catalogue reads "A" or "An" before a name that takes none', () => {
    // Every concept the samples use, as the checker listed them: none of these forms may come back.
    for (const id of CONCEPT_IDS) expect(sayShape(read.stations.get(id)!, own)).not.toMatch(/^(A Slack|A GitHub|An AWS Bedrock|A Claude Code|A Cursor|An RAG DB|An Ask a person|DeepSeek harness)\b/)
  })

  it('an AWS service is called by its own name, as any product is', () => {
    // Every service of AWS's catalogue is a product's name: "AWS Nova", never "An AWS Nova".
    const ids = ['aws-nova', 'aws-lambda', 'aws-simple-queue-service']
    const aws = factoryDoc(
      ids.map((id) => ({ id, by: 'system' as const })),
      [],
    )
    for (const id of ids) aws.nodes[id].concept = id
    const graphOf = readFactory(aws)
    const say = (id: string): string => sayShape(graphOf.stations.get(id)!, { ...ctx, doc: aws, graph: graphOf })
    expect(say('aws-nova')).toMatch(/^AWS Nova, /)
    for (const id of ids) expect(say(id)).not.toMatch(/^An? /)
    // The catalogue's own concept that AWS shelves too is still one of a kind of thing.
    expect(head('sagemaker-endpoint')).toBe('A SageMaker endpoint')
  })

  it('a source that sends one a unit of time says "every hour", "every day"', () => {
    const sources = factoryDoc(
      [
        { id: 'hourly', role: 'source', by: 'system', makes: 'request', every: 3600 },
        { id: 'daily', role: 'source', by: 'system', makes: 'signal', every: 86_400 },
        { id: 'minutely', role: 'source', by: 'system', makes: 'event', every: 60 },
        { id: 'second', role: 'source', by: 'system', makes: 'event', every: 1 },
        { id: 'halfHour', role: 'source', by: 'system', makes: 'task', every: 1800 },
        { id: 'twoDays', role: 'source', by: 'system', makes: 'signal', every: 172_800 },
        { id: 'step', by: 'code' },
      ],
      ['hourly', 'daily', 'minutely', 'second', 'halfHour', 'twoDays'].map((id) => ({ id: `e_${id}`, from: id, to: 'step' })),
    )
    const graphOf = readFactory(sources)
    const say = (id: string): string => sayShape(graphOf.stations.get(id)!, { ...ctx, doc: sources, graph: graphOf })
    expect(say('hourly')).toBe('A shape, where work starts, a request every hour')
    expect(say('daily')).toBe('A shape, where work starts, a signal every day')
    expect(say('minutely')).toBe('A shape, where work starts, an event every minute')
    expect(say('second')).toBe('A shape, where work starts, an event every second')
    expect(say('halfHour')).toBe('A shape, where work starts, a task every 30 min')
    expect(say('twoDays')).toBe('A shape, where work starts, a signal every 2 days')
  })
})

describe('cells', () => {
  it('a time, as words.ts says it; a dash for a time there is none of', () => {
    expect(cells.took(540)).toBe('9 min')
    expect(cells.took(2.8 * DAYS)).toBe('2.8 days')
    expect(cells.took(0.249)).toBe('0.25 s')
    expect(cells.took(0)).toBe('0 s')
    expect(cells.took(null)).toBe('–')
    expect(cells.took(Number.NaN)).toBe('–')
  })

  it('money: a dash for nothing, never "$0.00"', () => {
    expect(cells.cost(2.04)).toBe('$2.04')
    expect(cells.cost(54.87)).toBe('$54.87')
    expect(cells.cost(1250)).toBe('$1,250')
    expect(cells.cost(0)).toBe('–')
    expect(cells.cost(0.000001)).toBe('–')
    expect(cells.cost(-0)).toBe('–')
    expect(cells.cost(Number.NaN)).toBe('–')
    for (const dollars of [0, 0.000001, 0.004, 0.03, 1, 2.04]) expect(cells.cost(dollars)).not.toMatch(/^\$0(\.0+)?$/)
  })

  it('tokens without the word; a dash for none', () => {
    expect(cells.tokens(144000)).toBe('144k')
    expect(cells.tokens(1500)).toBe('1.5k')
    expect(cells.tokens(4_100_000)).toBe('4.1M')
    expect(cells.tokens(1)).toBe('1')
    expect(cells.tokens(850)).toBe('850')
    expect(cells.tokens(0)).toBe('–')
    expect(cells.tokens(Number.NaN)).toBe('–')
  })
})

describe('work that becomes part of other work: a batch, the parts of a split', () => {
  /**
   * Three tasks are gathered into a release; a person approves it or rejects it. A task arrives every 50 s for
   * an hour: each arrival is listed, so that no rule about when a source sends moves them (the specification's
   * 4.3, R3: the lead is in every run, and a source that sends like a clock sends its first at 0). The first
   * task is the lead, which ends a visit with the first outcome listed (R10): its release is approved. How the
   * gate ends for the others is the luck of the run, and is read from the record.
   */
  const train = make(
    {
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task', every: 50, label: 'Tickets' },
        { id: 'batch', by: 'code', gathers: 3, takes: 20, makes: 'release', label: 'Release train' },
        { id: 'gate', by: 'person', takes: 10, outcomes: { approved: 0.5, rejected: 0.5 }, label: 'Gate' },
        { id: 'out', by: 'system', label: 'Production' },
      ],
      connectors: [
        { id: 'e1', from: 'src', to: 'batch' },
        { id: 'e2', from: 'batch', to: 'gate' },
        { id: 'e3', from: 'gate', to: 'out', on: 'approved' },
      ],
    },
    { starts: Array.from({ length: 71 }, (_unused, k) => ({ at: { node: 'src' }, when: 50 * (k + 1) })), clock: { lasts: HOUR } },
  )
  /** Every row of a piece of work in a sentence, with the names of the engine's list (`reader.cases()`). */
  const said = (made: Made, caseId: number): string[] => {
    const reader = readRun(made.run, made.graph)
    const names = new Map(reader.cases().map((one) => [one.case, one.name]))
    const trace = traceOf(made.run, made.graph, reader, caseId)
    return listRows(trace, () => true).map((one) => sayRow(one, { ...made.ctx, workName: (id) => names.get(id) ?? '', trace }))
  }

  it('a visit where work joined a batch says so, held for the others or come last', () => {
    expect(train.run.items.slice(0, 3).map((one) => [one.fate, one.into])).toEqual([['done', null], ['merged', 0], ['merged', 0]])
    // Every sentence calls the piece of work what the engine's list calls it (`reader.cases()`, 4.2: the kind it
    // ended as, and its number), also where it was still a task.
    expect(said(train, 0)).toEqual([
      'Release 1: done after 2.2 min.',
      'Release 1 entered at Tickets.',
      'Release 1 was held at Release train for the rest of a batch for 1.7 min, then Release train worked on it for 20 s: done.',
      'Gate worked on release 1 for 10 s: approved.',
      'Release 1 came to Production: done.',
    ])
    // A task that was gathered ended as the release it became part of, and is named so by that list.
    expect(said(train, 1)).toEqual(['Release 2: done after 1.3 min.', 'Release 2 entered at Tickets.', 'Release 2 was held at Release train for the rest of a batch for 50 s: joined the others.'])
    expect(said(train, 2)).toEqual(['Release 3: done after 30 s.', 'Release 3 entered at Tickets.', 'Release 3 came to Release train: joined the others.'])
    // A list that names it otherwise is followed just the same: the first wave's own list calls a gathered task a task.
    const trace = traceOf(train.run, train.graph, readRun(train.run, train.graph), 1)
    expect(train.ctx.workName(1)).toBe('Task 2')
    expect(listRows(trace, () => true).slice(1).map((one) => sayRow(one, { ...train.ctx, trace }))).toEqual(['Task 2 entered at Tickets.', 'Task 2 was held at Release train for the rest of a batch for 50 s: joined the others.'])
  })

  it('one piece of work has one Took wherever it is said: its own row, the list and its story', () => {
    const reader = readRun(train.run, train.graph)
    /** The names of the engine's list (4.2): the piece of work's own row is titled by them. */
    const cases = new Map(reader.cases().map((one) => [one.case, one]))
    const gathered = train.work.filter((one) => train.run.items[one.case].fate === 'merged')
    expect(gathered.length).toBeGreaterThan(5)
    for (const one of gathered) {
      const trace = traceOf(train.run, train.graph, reader, one.case)
      const own = sayRow(trace.rows.get(trace.root) as TraceRow, { ...train.ctx, trace })
      const story = sayWork(one, train.ctx)
      const name = cases.get(one.case)?.name
      expect(name).toBeDefined()
      if (one.fate === 'open') {
        expect(own).toBe(`${name}: still open after ${cells.took(one.took)}.`)
        continue
      }
      const how = one.fate === 'done' ? 'done' : 'rejected'
      expect(own).toBe(`${name}: ${how} after ${cells.took(one.took)}.`)
      expect(story.endsWith(`after ${cells.took(one.took)}.`)).toBe(true)
      // The engine's list says the same Took of it, and what it ended as.
      expect(sayWork(cases.get(one.case) as CaseSummary, train.ctx)).toBe(`${story.slice(0, -1)}, as a release.`)
    }
    // A release the gate rejected (which one is the luck of the run): the two tasks gathered into it say so, with
    // the time to the release's end.
    const carrier = train.run.items.find((item) => item.parent === null && item.fate === 'failed' && item.outcome === 'rejected')
    expect(carrier).toBeDefined()
    if (!carrier || carrier.ended === null) return
    const into = train.run.items.filter((item) => item.fate === 'merged' && item.into === carrier.id)
    expect(into).toHaveLength(2)
    for (const task of into) {
      const name = cases.get(task.id)?.name
      const took = carrier.ended - task.born
      const listed = train.work.find((one) => one.case === task.id) as WorkRow
      expect([listed.fate, listed.outcome, listed.took]).toEqual(['failed', 'rejected', took])
      expect(said(train, task.id)[0]).toBe(`${name}: rejected after ${formatSpan(took)}.`)
      expect(sayWork(listed, train.ctx)).toBe(`Entered ${formatClock(train.run, task.born)} as a task at Tickets. Rejected at Gate after ${formatSpan(took)}.`)
      // While the batch it joined is still on its way the piece of work is in the factory, and its own row goes
      // on to where that batch ended.
      const trace = traceOf(train.run, train.graph, reader, task.id)
      const own = trace.rows.get(trace.root) as TraceRow
      expect(own.end).toBe(carrier.ended)
      const moment = ((task.ended as number) + carrier.ended) / 2
      expect(moment).toBeGreaterThan(task.ended as number)
      expect(sayRow(own, train.ctx, moment)).toBe(`${name} is in the factory: ${formatSpan(moment - task.born)} so far.`)
      expect(sayRow(own, train.ctx, carrier.ended)).toBe(`${name}: rejected after ${formatSpan(took)}.`)
    }
  })

  it('the parts of a split that became part of another at the join joined the others; the one that went on says how they agreed', () => {
    const told = make(toldSplit(), { steps: toldSplitSteps })
    const router = said(told, 0).filter((sentence) => sentence.includes(' router'))
    expect(router).toEqual([
      'Pull request 1 was held at router for the other parts for 1 min: joined the others.',
      'Pull request 1 was held at router for the other parts for 30 s: mixed.',
      'Pull request 1 came to router: joined the others.',
    ])
    // Untold: one of the three went on and says how they agreed, the other two joined it. Which part came to the
    // join when is the engine's to say, so each row is said from its own figures.
    const three = make(lanes(), {})
    const trace = traceOf(three.run, three.graph, readRun(three.run, three.graph), 0)
    const joins = listRows(trace, () => true).filter((one) => one.station === 'router')
    expect(joins).toHaveLength(3)
    /** The part that became part of another at the join: its item was merged there. */
    const merged = (one: TraceRow): boolean => three.run.items[one.item].fate === 'merged'
    expect(joins.filter(merged)).toHaveLength(2)
    for (const one of joins) {
      const held = one.end - one.start
      const how = merged(one) ? 'joined the others' : outcomeWords(one.outcome as string)
      const expected = held > 0 ? `Pull request 1 was held at router for the other parts for ${formatSpan(held)}: ${how}.` : merged(one) ? 'Pull request 1 came to router: joined the others.' : `Pull request 1 passed router at once: ${how}.`
      expect(sayRow(one, { ...three.ctx, trace })).toBe(expected)
    }
    expect(joins.filter((one) => !merged(one)).map((one) => one.outcome)).toEqual(['approved'])
  })

  it('says "joined" of exactly the visits that visitsAt calls joined', () => {
    for (const made of [train, make(toldSplit(), { steps: toldSplitSteps }), make(lanes(), day)]) {
      const reader = readRun(made.run, made.graph)
      const traces = new Map<number, Trace>()
      let joined = 0
      for (const station of made.graph.stations.keys()) {
        for (const visit of visitsAt(made.run, made.graph, station)) {
          let trace = traces.get(visit.case)
          if (!trace) traces.set(visit.case, (trace = traceOf(made.run, made.graph, reader, visit.case, { fold: false })))
          const shown = findRow(trace, visit.row)
          if (!shown) continue
          const sentence = sayRow(shown, { ...made.ctx, trace })
          expect(sentence.endsWith(': joined the others.')).toBe(visit.outcome === 'joined')
          if (visit.outcome === 'joined') joined++
        }
      }
      expect(joined).toBeGreaterThan(1)
    }
  })
})

describe('a visit that asked and waited, on a real run', () => {
  it('an agent that is held for a machine, works, parks its ask and works again is told in that order', () => {
    const spec = emailsKept()
    const ask = spec.connectors.find((one) => one.id === 'm6') as ConnectorSpec
    ask.parks = true
    const agent = spec.shapes.find((one) => one.id === 'agent') as ShapeSpec
    agent.label = 'Mail agent'
    // One mail on a Friday evening: the approver is back on Monday morning.
    const mail = make(spec, { clock: { day: 4, hour: 18 } })
    const trace = traceOf(mail.run, mail.graph, readRun(mail.run, mail.graph), 0)
    const visit = [...trace.rows.values()].find((one) => one.station === 'agent' && !one.call) as TraceRow
    expect(visit.segments.filter((segment) => segment.end > segment.start).map((segment) => `${segment.kind}${segment.reason ? ` ${segment.reason}` : ''}`).filter((kind, index, all) => kind !== all[index - 1])[0]).toBe('hold machine')
    const sentence = sayRow(visit, { ...mail.ctx, trace })
    expect(sentence).toMatch(/^Signal 1 was held at Mail agent for a machine for 10 s, then Mail agent worked on it for [\d.]+ min and held it for an answer for 2\.6 days( and for a machine for 10 s)?: done\.$/)
    // The ten seconds for a machine are not said as time held for an answer, and the answer is not said first.
    expect(sentence.indexOf('for a machine')).toBeLessThan(sentence.indexOf('worked on it'))
    expect(sentence.indexOf('worked on it')).toBeLessThan(sentence.indexOf('for an answer'))
    expect(sayRow(visit, { ...mail.ctx, trace }, visit.start + 20 * HOUR)).toBe('Signal 1 is held at Mail agent for an answer: 20 h so far.')
  })
})

describe('every row of a real trace has its sentence', () => {
  const runs: Array<[string, Made, number[]]> = [
    ['one ticket, told step by step', make(ticketToPr(), { steps: toldTicketSteps }), [0]],
    ['one ticket, finding its own way', make(ticketToPr()), [0]],
  ]
  const busy = make(busyLine(), day)
  runs.push(['a working day of a busy line', busy, busy.work.filter((one) => one.fate !== 'done').slice(0, 4).map((one) => one.case).concat(busy.work.slice(0, 2).map((one) => one.case))])
  const mails = make(emails(), day)
  runs.push(['a day of emails', mails, mails.work.filter((one) => one.fate === 'done').slice(0, 3).map((one) => one.case)])

  it.each(runs)('%s: a sentence for every row, as it ended and part-way, in the words of the design', (_name, made, cases) => {
    const reader = readRun(made.run, made.graph)
    let said = 0
    for (const caseId of cases) {
      for (const fold of [true, false]) {
        const trace = traceOf(made.run, made.graph, reader, caseId, { fold })
        for (const one of trace.rows.values()) {
          const texts = [sayRow(one, { ...made.ctx, trace }), sayRow(one, made.ctx, (one.start + one.end) / 2), sayRow(one, made.ctx, one.start - 1)]
          for (const text of texts) {
            expect(text).toMatch(/^[A-Z].*\.$/)
            expect(text).not.toMatch(/undefined|NaN|null|\$0(?![.\d])|  |station|\blink\b|queue/)
            said++
          }
        }
      }
      const whole = made.work.find((one) => one.case === caseId) as WorkRow
      expect(sayWork(whole, made.ctx)).toMatch(/^Entered (Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d\d:\d\d as an? [a-z ]+ at \w+\. [A-Z].*\.$/)
    }
    expect(said).toBeGreaterThan(20)
  })

  it('a row the run stopped in the middle of is said as it stands', () => {
    const open = busy.work.find((one) => one.fate === 'open' && one.endedAt === 'reviewer') as WorkRow
    const trace = traceOf(busy.run, busy.graph, readRun(busy.run, busy.graph), open.case)
    const rows = [...trace.rows.values()]
    const last = rows.filter((one) => one.station === 'reviewer' && one.item === open.case).pop() as TraceRow
    expect(sayRow(last, busy.ctx)).toMatch(/^(Pull request \d+ is in line at reviewer|Reviewer is working on pull request \d+): .* so far\.$/)
    expect(sayRow(trace.rows.get(trace.root) as TraceRow, busy.ctx)).toMatch(/^Pull request \d+: still open after /)
  })
})

describe('sayRow is quick enough for every row in view', () => {
  it('says every row of the longest trace of a working week, with and without a moment', () => {
    const week = make(busyLine(), { load: 'stream', clock: { lasts: 5 * DAY } })
    const longest = week.work.reduce((most, one) => (one.calls > most.calls ? one : most), week.work[0])
    const trace = traceOf(week.run, week.graph, readRun(week.run, week.graph), longest.case, { fold: false })
    const rows = [...trace.rows.values()]
    const own: SayContext = { ...week.ctx, trace }
    const middle = (longest.born + week.run.ended) / 2
    const all = (): number => rows.reduce((letters, one) => letters + sayRow(one, own).length + sayRow(one, own, middle).length, 0)
    all() // once to warm up, and to read what is remembered for the run
    const times: number[] = []
    for (let i = 0; i < 7; i++) {
      const started = performance.now()
      all()
      times.push(performance.now() - started)
    }
    times.sort((a, b) => a - b)
    console.info(`sayRow, the longest trace of a working week of busyLine: ${rows.length} rows, each said twice: ${times[3].toFixed(2)} ms (median of 7), ${((times[3] * 1000) / (2 * rows.length)).toFixed(1)} µs a sentence`)
    expect(rows.length).toBeGreaterThan(50)
    // A loose bound: many others share this machine. The dock says the rows in view, a few dozen.
    expect(times[0]).toBeLessThan(200)
  })
})

describe('a unit and a call that come out of a shape inside (the doors: `EdgeEnd.inside`)', () => {
  /** A closed shape Swarm with Plan and Step inside; Swarm uses the computers and calls the gateway. `said`: both come out of Step, inside. */
  const doors = (said: boolean): Made => {
    const made = factoryDoc(
      [
        { id: 'src', role: 'source', by: 'system' },
        { id: 'w', inside: 'in', label: 'Swarm' },
        { id: 'computers', by: 'system', workers: 2, takes: 10, costPerHour: 36, label: 'Cloud computers' },
        { id: 'gateway', by: 'system', takes: 3, label: 'LLM gateway' },
        { id: 'end' },
      ],
      [
        { id: 'e1', from: 'src', to: 'w' },
        { id: 'u1', from: 'w', to: 'computers', role: 'uses' },
        { id: 'c1', from: 'w', to: 'gateway', role: 'call', carries: 'model-call' },
        { id: 'e2', from: 'w', to: 'end' },
      ],
      { in: { shapes: [{ id: 'plan', takes: 5, label: 'Plan' }, { id: 'agent', by: 'agent', takes: 60, label: 'Step' }], connectors: [{ id: 'i1', from: 'plan', to: 'agent' }] } },
    )
    if (said) {
      made.edges.u1.source.inside = 'agent'
      made.edges.c1.source.inside = 'agent'
    }
    const read = readFactory(made)
    const ran = simulate(read, scenario())
    return { doc: made, graph: read, run: ran, work: workOf(ran, read, made), ctx: { doc: made, run: ran, graph: read, workName: () => '' } }
  }
  /** The sentences of the rows of the first piece of work's trace that are of one shape. */
  const saidOf = (made: Made, title: string): string[] => {
    const trace = traceOf(made.run, made.graph, readRun(made.run, made.graph), 0, { fold: true })
    return listRows(trace, () => true)
      .filter((row) => row.title === title)
      .map((row) => sayRow(row, { ...made.ctx, trace }))
  }

  it('names the shape inside as the one that had the machine, and as the caller: the shape it is inside is no shape the call went through', () => {
    const made = doors(true)
    // The premise: the record has both at the shape inside.
    expect(made.graph.links.get('u1')?.fromInside).toBe('w/agent')
    expect(made.graph.links.get('c1')?.fromInside).toBe('w/agent')
    const unit = saidOf(made, 'Cloud computers')
    expect(unit.length).toBe(1)
    expect(unit[0]).toMatch(/^Step had a Cloud computer for .+: \$\d/)
    const call = saidOf(made, 'LLM gateway')
    expect(call).toEqual(['Step called LLM gateway: 3 s.'])
  })

  it('says both of the outer shape where no connector says a shape inside, as before', () => {
    const made = doors(false)
    expect(saidOf(made, 'Cloud computers')[0]).toMatch(/^Swarm had a Cloud computer for /)
    for (const call of saidOf(made, 'LLM gateway')) expect(call).not.toContain(' through ')
  })
})
