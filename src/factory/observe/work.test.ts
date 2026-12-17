import { describe, expect, it } from 'vitest'
import type { ArchDocument, FactoryRun, TimeSplit } from '../../model/types'
import { readFactory, readRun, simulate, startSimulation } from '../engine'
import type { FactoryGraph } from '../engine'
import { caseTimes, isLineSpan } from '../engine/measures'
import { batchWithInbox, busyLine, doorway, emails, lanes, lineWithReviewer, splitAndJoin, ticketToPr, toldSplit, toldSplitSteps, toldTicketSteps } from '../engine/testcases'
import type { CaseSpec } from '../engine/testcases'
import { DAY, factoryDoc, HOUR, scenario } from '../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import { workName } from '../words'
import { nameOfWork, workNumber, workOf } from './work'
import type { WorkRow } from './work'
import { itByTheClock } from '../../testing/time'

/* The pieces of work of a run, on real runs of the engine's own cases (docs/design/ai-factory-observe.md, 6.4). */

interface Made {
  doc: ArchDocument
  graph: FactoryGraph
  run: FactoryRun
  work: WorkRow[]
}

function make(
  spec: CaseSpec | { shapes: ShapeSpec[]; connectors: ConnectorSpec[] },
  how: Parameters<typeof scenario>[0] = {},
  inner?: Parameters<typeof factoryDoc>[2],
  opts?: Parameters<typeof simulate>[2],
): Made {
  const doc = factoryDoc(spec.shapes, spec.connectors, inner ?? ('inner' in spec ? spec.inner : undefined))
  const graph = readFactory(doc)
  const run = simulate(graph, scenario(how), opts)
  return { doc, graph, run, work: workOf(run, graph, doc) }
}

const day = (hours = 8): Parameters<typeof scenario>[0] => ({ load: 'stream', clock: { lasts: hours * HOUR } })

/** A factory where work fails: a tool that denies half its calls, and a build that fails half the time, with nothing drawn for either. */
const failing = (): { shapes: ShapeSpec[]; connectors: ConnectorSpec[] } => ({
  shapes: [
    { id: 'src', role: 'source', by: 'system', makes: 'task', every: 100 },
    { id: 'agent', by: 'agent', workers: 1, takes: 100, cost: 1, tokens: 10, makes: 'pull-request' },
    { id: 'tool', by: 'system', takes: 10, outcomes: { done: 0.5, denied: 0.5 } },
    { id: 'ci', by: 'code', workers: 1, takes: 150, outcomes: { passed: 0.5, failed: 0.5 } },
    { id: 'out', by: 'system' },
  ],
  connectors: [
    { id: 'e1', from: 'src', to: 'agent' },
    { id: 'c1', from: 'agent', to: 'tool', role: 'call', carries: 'tool-call' },
    { id: 'e2', from: 'agent', to: 'ci' },
    { id: 'e3', from: 'ci', to: 'out', on: 'passed' },
  ],
})

/**
 * An agent with one worker asks a person and lets go of its worker meanwhile. Work keeps coming, so when the
 * answer is back the worker is busy with the next piece of work and the first goes on being held: time in line.
 */
const parking = (): { shapes: ShapeSpec[]; connectors: ConnectorSpec[] } => ({
  shapes: [
    { id: 'src', role: 'source', by: 'system', makes: 'task', every: 100 },
    { id: 'agent', by: 'agent', workers: 1, takes: 200 },
    { id: 'owner', by: 'person', workers: 2, takes: 30 },
    { id: 'out', by: 'system' },
  ],
  connectors: [
    { id: 'e1', from: 'src', to: 'agent' },
    { id: 'c1', from: 'agent', to: 'owner', role: 'call', carries: 'approval', parks: true },
    { id: 'e2', from: 'agent', to: 'out' },
  ],
})

/** Three pieces of work gathered into one batch, which a person then works on. */
const gathering = (): { shapes: ShapeSpec[]; connectors: ConnectorSpec[] } => ({
  shapes: [
    { id: 'src', role: 'source', by: 'system', makes: 'task' },
    { id: 'batch', by: 'code', gathers: 3, takes: 20 },
    { id: 'out', by: 'person', takes: 10 },
  ],
  connectors: [
    { id: 'e1', from: 'src', to: 'batch' },
    { id: 'e2', from: 'batch', to: 'out' },
  ],
})

const count = (work: readonly WorkRow[], fate: WorkRow['fate']): number => work.filter((row) => row.fate === fate).length
const sum = (work: readonly WorkRow[], of: (row: WorkRow) => number): number => work.reduce((total, row) => total + of(row), 0)

/** The five parts of the engine's split in which a piece of work stood: for people, closed, in line, for machines, held. */
const standing = (time: TimeSplit | undefined): number => (time ? time.forPeople + time.closed + time.inLine + time.forMachines + time.held : NaN)
const whole = (time: TimeSplit | undefined): number => (time ? standing(time) + time.working + time.withPeople : NaN)
/** The pieces of work that ran in parts side by side (a split), and those that became part of a batch. */
const inParts = (run: FactoryRun): Set<number> => new Set(run.items.filter((item) => item.parent !== null && !item.call).map((item) => item.case))
const gathered = (run: FactoryRun): Set<number> => new Set(run.items.filter((item) => item.parent === null && item.fate === 'merged').map((item) => item.case))

describe('workOf against the totals of the run', () => {
  const runs: Array<[string, Made]> = [
    ['a working day of a busy line', make(busyLine(), day())],
    ['a day of emails, most of them dropped', make(emails(), day())],
    ['a day of pull requests split three ways and joined', make(lanes(), day())],
    ['a factory where work fails', make(failing(), day(1))],
    ['an agent that lets go of its worker while it asks, and work that keeps coming', make(parking(), day(1))],
    ['one ticket, told step by step', make(ticketToPr(), { steps: toldTicketSteps })],
    [
      'a day of requests through an agent with a diagram inside, a person at its end',
      make(
        {
          shapes: [
            { id: 'src', role: 'source', by: 'system', makes: 'request', every: 120, varies: 1 },
            { id: 'door', by: 'agent', workers: 2, inside: 'inner' },
            { id: 'out', by: 'system' },
          ],
          connectors: [
            { id: 'e1', from: 'src', to: 'door' },
            { id: 'e2', from: 'door', to: 'out' },
          ],
        },
        day(),
        {
          inner: {
            shapes: [
              { id: 'loop', by: 'agent', takes: 60, varies: 0.5, cost: 0.2, tokens: 900 },
              { id: 'mem', by: 'system', takes: 0.25 },
              { id: 'guard', by: 'code', takes: 2, outcomes: { allowed: 0.8, denied: 0.2 } },
              { id: 'owner', by: 'person', workers: 1, takes: 30, varies: 0.5 },
            ],
            connectors: [
              { id: 'ie', from: 'loop', to: 'guard' },
              { id: 'if', from: 'guard', to: 'owner', on: 'allowed' },
              { id: 'c1', from: 'loop', to: 'mem', role: 'call', carries: 'context' },
              { id: 'c2', from: 'loop', to: 'mem', role: 'call', carries: 'memory' },
            ],
          },
        },
      ),
    ],
  ]

  it.each(runs)('%s: as many rows as entered, ended as the totals say', (_name, { run, work }) => {
    const totals = run.totals
    expect(totals.started).toBeGreaterThan(0)
    expect(work.length).toBe(totals.started)
    expect(count(work, 'done')).toBe(totals.done)
    expect(count(work, 'failed')).toBe(totals.failed)
    expect(count(work, 'dropped')).toBe(totals.dropped)
    expect(count(work, 'open')).toBe(totals.open)
    expect(count(work, 'merged')).toBe(0)
  })

  it.each(runs)('%s: its money, tokens and touches add up to the run, and its time standing is the engine’s', (_name, { run, graph, work }) => {
    const totals = run.totals
    expect(sum(work, (row) => row.cost)).toBeCloseTo(totals.cost, 6)
    expect(sum(work, (row) => row.tokens)).toBe(totals.tokens)
    expect(sum(work, (row) => row.touches)).toBe(totals.touches)
    // Where the time went is the engine's to say (`caseTimes`, which `cases()` gives as `time`): a row's time
    // standing is the five standing parts of that split together, and the seven parts are how long it took.
    const times = caseTimes(run, graph)
    const parts = inParts(run)
    const batched = gathered(run)
    for (const row of work) {
      const time = times.get(row.case)
      expect(whole(time)).toBeCloseTo(row.took, 4)
      // Gathered into a batch, it stands with the batch from then on in the engine's split, and here only until then.
      if (batched.has(row.case)) expect(row.waited).toBeLessThanOrEqual(standing(time) + 1e-6)
      // Parts that stood at the same moment each count here, and once in the engine's split.
      else if (parts.has(row.case)) expect(row.waited).toBeGreaterThanOrEqual(standing(time) - 1e-6)
      else expect(row.waited).toBeCloseTo(standing(time), 4)
    }
    // The totals are the average over the work that was done (`RunTotals.time`).
    const done = work.filter((row) => row.fate === 'done')
    if (done.length > 0 && done.every((row) => !parts.has(row.case) && !batched.has(row.case))) expect(sum(done, (row) => row.waited) / done.length).toBeCloseTo(standing(totals.time), 3)
    // The lead time of the totals is the time the work that was done took: half took less.
    const took = work.filter((row) => row.fate === 'done').map((row) => row.took).sort((a, b) => a - b)
    const middle = took.length >> 1
    if (totals.leadTime) expect(took.length % 2 === 1 ? took[middle] : (took[middle - 1] + took[middle]) / 2).toBeCloseTo(totals.leadTime.typical, 6)
    else expect(took.length).toBe(0)
  })

  it.each(runs)('%s: in the order of entering, numbered from 1, each with what the record says of it', (_name, { doc, run, work }) => {
    const entered = run.items.filter((item) => item.parent === null)
    expect(work.map((row) => row.case)).toEqual(entered.map((item) => item.id))
    expect(work.map((row) => row.number)).toEqual(entered.map((_item, index) => index + 1))
    work.forEach((row, index) => {
      expect(row.born).toBe(entered[index].born)
      expect(workNumber(run, row.case)).toBe(row.number)
      // The name every view says: the runtime's own (src/factory/words.ts).
      expect(row.name).toBe(workName(doc, run, row.case))
      expect(row.calls).toBe(run.items.filter((item) => item.case === row.case && item.call).length)
      if (row.ended === null) {
        expect(row.fate).toBe('open')
        expect(row.outcome).toBe('open')
        expect(row.took).toBeCloseTo(run.ended - row.born, 6)
      } else expect(row.took).toBeCloseTo(row.ended - row.born, 6)
      // Its bar is in order, inside its time in the factory, and a stretch has a length.
      let before = row.born
      for (const segment of row.segments) {
        expect(segment.end).toBeGreaterThan(segment.start)
        expect(segment.start).toBeGreaterThanOrEqual(before - 1e-9)
        before = segment.start
        expect(segment.end).toBeLessThanOrEqual(row.born + row.took + 1e-6)
      }
    })
  })
})

describe('workOf: names, where it ended, what the looks ask', () => {
  it('names a piece of work by the kind it ended as and its number, and says where it ended', () => {
    const { run, work } = make(failing(), day(1))
    const failed = work.filter((row) => row.fate === 'failed')
    expect(failed.length).toBeGreaterThan(2)
    // Denied at the tool: the agent's visit ends denied, and nothing takes that on. It was still a task.
    const denied = failed.find((row) => row.outcome === 'denied') as WorkRow
    expect(denied.endedAt).toBe('agent')
    expect(denied.name).toBe(`Task ${denied.number}`)
    expect(denied.kind).toBe('task')
    // Failed at the build: by then it was a pull request.
    const red = failed.find((row) => row.outcome === 'failed') as WorkRow
    expect(red.endedAt).toBe('ci')
    expect(red.name).toBe(`Pull request ${red.number}`)
    const done = work.find((row) => row.fate === 'done') as WorkRow
    expect(done.endedAt).toBe('out')
    expect(done.outcome).toBe('done')
    // Still open: where it is now, and no outcome of an earlier visit passed off as its own.
    const open = work.filter((row) => row.fate === 'open')
    expect(open.length).toBeGreaterThan(0)
    for (const row of open) {
      expect(row.ended).toBeNull()
      expect(row.outcome).toBe('open')
      expect(['agent', 'ci']).toContain(row.endedAt)
      expect(run.items[row.case].ended).toBeNull()
    }
  })

  it('names work that has a label by its label, as it was written', () => {
    const spec = ticketToPr()
    const steps = toldTicketSteps.map((step) => (step.id === 's6' ? { ...step, hops: [{ edge: 'e7', label: 'fix for the login bug' }] } : step))
    const { doc, work } = make(spec, { steps })
    expect(work).toHaveLength(1)
    expect(work[0].name).toBe('fix for the login bug')
    expect(work[0].kind).toBe('pull-request')
    expect(nameOfWork(doc, 'pull-request', 27)).toBe('Pull request 27')
    expect(nameOfWork(doc, 'pull-request', 27, '  ')).toBe('Pull request 27')
    expect(nameOfWork(doc, 'no-such-kind', 3)).toBe('Task 3')
  })

  it('a piece of work gathered into a batch ends as the batch does', () => {
    const { run, work } = make(gathering(), { starts: [{ at: { node: 'src' }, when: 0 }, { at: { node: 'src' }, when: 10 }, { at: { node: 'src' }, when: 25 }] })
    expect(run.items.map((item) => item.fate)).toEqual(['done', 'merged', 'merged'])
    expect(work.map((row) => row.fate)).toEqual(['done', 'done', 'done'])
    expect(work.map((row) => row.outcome)).toEqual(['done', 'done', 'done'])
    expect(work.map((row) => row.endedAt)).toEqual(['out', 'out', 'out'])
    expect(work.map((row) => row.ended)).toEqual([55, 55, 55])
    expect(work.map((row) => row.took)).toEqual([55, 45, 30])
    expect(work.map((row) => row.name)).toEqual(['Task 1', 'Task 2', 'Task 3'])
    // Held for the rest of the batch, then worked on as part of it: each bar goes on with the batch's.
    expect(work[0].segments).toEqual([
      { kind: 'hold', start: 0, end: 25, reason: 'batch' },
      { kind: 'work', start: 25, end: 45 },
      { kind: 'work', start: 45, end: 55 },
    ])
    expect(work[1].segments).toEqual([
      { kind: 'hold', start: 10, end: 25, reason: 'batch' },
      { kind: 'work', start: 25, end: 45 },
      { kind: 'work', start: 45, end: 55 },
    ])
    expect(work[2].segments).toEqual([
      { kind: 'work', start: 25, end: 45 },
      { kind: 'work', start: 45, end: 55 },
    ])
    expect(work.map((row) => row.waited)).toEqual([25, 15, 0])
    // The person at the end is one touch, of the batch: the engine counts it once, and so do the rows.
    expect(work.map((row) => row.touches)).toEqual([1, 0, 0])
    expect(run.totals.touches).toBe(1)
  })

  it('the parts of a split are one piece of work, which ends as the part that went on from the join did', () => {
    const { run, graph, work } = make(lanes(), {})
    // Three reviewers at once: the pull request itself and two copies, which become part of it again at the join.
    expect(run.items.map((item) => [item.parent, item.fate, item.into])).toEqual([
      [null, 'done', null],
      [0, 'merged', 0],
      [0, 'merged', 0],
    ])
    expect(work).toHaveLength(1)
    expect(work[0].fate).toBe('done')
    expect(work[0].endedAt).toBe('merge')
    expect(work[0].cost).toBeCloseTo(1.2, 6) // three reviewers at $0.40
    // The two copies were held at the join for the part that took longest: time in line of the piece of work.
    const held = run.spans.filter((span) => span.kind === 'hold' && span.reason === 'parts')
    expect(held).toHaveLength(2)
    expect(work[0].has.wait).toBe(true)
    expect(work[0].waited).toBeCloseTo(held.reduce((total, span) => total + span.end - span.start, 0), 6)
    // Each copy that stood counts here; in the engine's split a moment goes to one part, and while the copies
    // were held another reviewer was still working: there it is working time.
    expect(work[0].waited).toBeGreaterThan(standing(caseTimes(run, graph).get(work[0].case)))
    // Its bar is where the pull request itself was, stretch by stretch: with one reviewer, held at the join when
    // another reviewer took longer, then at the merge. The record's own spans of that item, in order.
    const own = run.spans.filter((span) => span.item === work[0].case && span.kind !== 'move' && span.via === undefined && span.end > span.start)
    expect(own.length).toBeGreaterThanOrEqual(2)
    expect(work[0].segments.map((segment) => [segment.kind, segment.start, segment.end])).toEqual(own.map((span) => [span.kind, span.start, span.end]))
    expect(work[0].segments[0].kind).toBe('work')
    expect(work[0].segments[work[0].segments.length - 1]).toMatchObject({ kind: 'work' })
    expect(work[0].segments[work[0].segments.length - 1].end).toBeCloseTo(run.ended, 6)
  })

  it('says what the looks ask: a failure, a wait, a person, a call, memory', () => {
    const { work } = make(
      {
        shapes: [
          { id: 'src', role: 'source', by: 'system', makes: 'request' },
          { id: 'agent', by: 'agent', workers: 1, takes: 60 },
          { id: 'memory', by: 'system', takes: 1 },
          { id: 'model', by: 'system', takes: 5 },
          { id: 'inbox', role: 'wait', by: 'system' },
          { id: 'approver', by: 'person', workers: 1, takes: 30 },
          { id: 'out', by: 'system' },
        ],
        connectors: [
          { id: 'e1', from: 'src', to: 'agent' },
          { id: 'c1', from: 'agent', to: 'memory', role: 'call', carries: 'context' },
          { id: 'c2', from: 'agent', to: 'model', role: 'call', carries: 'model-call' },
          { id: 'c3', from: 'agent', to: 'inbox', role: 'call', carries: 'approval' },
          { id: 'e2', from: 'inbox', to: 'approver' },
          { id: 'e3', from: 'agent', to: 'out' },
        ],
      },
      { starts: [{ at: { node: 'src' }, when: 0 }, { at: { node: 'src' }, when: 1 }] },
    )
    expect(work).toHaveLength(2)
    expect(work[0].has).toEqual({ failure: false, wait: false, person: true, call: true, memory: true })
    expect(work[0].calls).toBe(3)
    expect(work[0].touches).toBe(1)
    // The second stood in line behind the first.
    expect(work[1].has.wait).toBe(true)
    expect(work[1].waited).toBeGreaterThan(0)

    const plain = make({ shapes: [{ id: 'src', role: 'source', by: 'system' }, { id: 'step', by: 'code', takes: 5 }], connectors: [{ id: 'e1', from: 'src', to: 'step' }] }).work
    expect(plain[0].has).toEqual({ failure: false, wait: false, person: false, call: false, memory: false })
    expect(plain[0].laps).toBe(1)
    expect(plain[0].cost).toBe(0)

    const failed = make(failing(), day(1)).work
    for (const row of failed) expect(row.has.failure).toBe(row.fate === 'failed')
  })

  it('time standing is as the engine counts it: what is left of a hold for an answer once the answer is back is in it', () => {
    const { run, graph, work } = make(parking(), day(1))
    const done = work.filter((row) => row.fate === 'done')
    expect(done.length).toBeGreaterThan(3)
    const cases = new Set(done.map((row) => row.case))
    // What the spans say by their kind alone: every wait and every hold but a hold for an answer.
    let byKind = 0
    let forAnswer = 0
    let callsOut = 0
    for (const span of run.spans) {
      if (!cases.has(span.case) || span.via !== undefined || span.kind === 'move' || span.kind === 'work') continue
      if (isLineSpan(span)) byKind += span.end - span.start
      else forAnswer += span.end - span.start
    }
    for (const item of run.items) if (cases.has(item.case) && item.call && item.ended !== null) callsOut += item.ended - item.born
    // The work was held for its answers for longer than the answers took: the rest was spent waiting for the worker.
    expect(forAnswer).toBeGreaterThan(callsOut + 60)
    expect(sum(done, (row) => row.waited)).toBeCloseTo(byKind + forAnswer - callsOut, 4)
    expect(sum(done, (row) => row.waited)).toBeGreaterThan(byKind + 60)
    // The engine's own split says the same of every one of them, and its totals are their average.
    const times = caseTimes(run, graph)
    expect(sum(done, (row) => standing(times.get(row.case)))).toBeCloseTo(sum(done, (row) => row.waited), 4)
    expect(standing(run.totals.time) * done.length).toBeCloseTo(sum(done, (row) => row.waited), 3)
    // For one piece of work: in line, working and with its call out add up to how long it took.
    const one = done.find((row) => row.segments.some((segment) => segment.kind === 'hold' && segment.reason === 'answer')) as WorkRow
    const held = one.segments.filter((segment) => segment.kind === 'hold' && segment.reason === 'answer').reduce((total, segment) => total + segment.end - segment.start, 0)
    const out = run.items.filter((item) => item.case === one.case && item.call).reduce((total, item) => total + (item.ended as number) - item.born, 0)
    const inLine = one.segments.filter((segment) => segment.kind === 'wait' || (segment.kind === 'hold' && segment.reason !== 'answer')).reduce((total, segment) => total + segment.end - segment.start, 0)
    expect(one.waited).toBeCloseTo(inLine + held - out, 6)
    expect(one.has.wait).toBe(true)
  })

  it('a failure, to the looks, is work that failed, was dropped or went round: not a visit that ended with a warning', () => {
    const { run, work } = make(toldSplit(), { steps: toldSplitSteps })
    // One reviewer objected, the work went on and was done, and it came nowhere twice.
    expect(run.spans.some((span) => span.outcome === 'objected')).toBe(true)
    expect(work).toHaveLength(1)
    expect(work[0].fate).toBe('done')
    expect(work[0].laps).toBe(1)
    expect(work[0].has.failure).toBe(false)
    const mails = make(emails(), day()).work
    expect(mails.some((row) => row.fate === 'dropped')).toBe(true)
    for (const row of mails) expect(row.has.failure).toBe(row.fate === 'dropped' || row.fate === 'failed' || row.laps > 1)
    const busy = make(busyLine(), day()).work
    expect(busy.some((row) => row.laps > 1 && row.fate === 'done')).toBe(true)
    for (const row of busy) expect(row.has.failure).toBe(row.fate === 'dropped' || row.fate === 'failed' || row.laps > 1)
  })

  it('counts the laps of work that goes round, and a lap is a failure to the looks', () => {
    const { work } = make(ticketToPr(), { steps: toldTicketSteps })
    // CI went red once: the agent, the pull request and CI were each visited twice.
    expect(work[0].laps).toBe(2)
    expect(work[0].fate).toBe('done')
    expect(work[0].has.failure).toBe(true)
    expect(work[0].endedAt).toBe('production')
    expect(work[0].has.person).toBe(true)
    expect(work[0].touches).toBe(1)
  })

  it('draws the main line: held, worked on, and worked on with a call out', () => {
    const { work } = make(
      {
        shapes: [
          { id: 'src', role: 'source', by: 'system', makes: 'task' },
          { id: 'agent', by: 'agent', workers: 1, takes: 100, cost: 1, tokens: 10 },
          { id: 'model', by: 'system', workers: 2, takes: 10, cost: 0.5, tokens: 100 },
          { id: 'pool', by: 'system', workers: 3, takes: 5, costPerHour: 3600 },
          { id: 'out', by: 'system' },
        ],
        connectors: [
          { id: 'e1', from: 'src', to: 'agent' },
          { id: 'c1', from: 'agent', to: 'model', role: 'call', times: 2, carries: 'model-call' },
          { id: 'u1', from: 'agent', to: 'pool', role: 'uses' },
          { id: 'e2', from: 'agent', to: 'out' },
        ],
      },
      {},
    )
    const third = 100 / 3
    const stretches = work[0].segments.map((segment) => [segment.kind, Math.round(segment.start * 10) / 10, Math.round(segment.end * 10) / 10, segment.reason ?? ''])
    expect(stretches).toEqual([
      ['hold', 0, 5, 'machine'],
      ['work', 5, Math.round((5 + third) * 10) / 10, ''],
      ['out', Math.round((5 + third) * 10) / 10, Math.round((15 + third) * 10) / 10, ''],
      ['work', Math.round((15 + third) * 10) / 10, Math.round((15 + 2 * third) * 10) / 10, ''],
      ['out', Math.round((15 + 2 * third) * 10) / 10, Math.round((25 + 2 * third) * 10) / 10, ''],
      ['work', Math.round((25 + 2 * third) * 10) / 10, 125, ''],
    ])
    expect(work[0].cost).toBeCloseTo(122, 6) // the agent, its two model calls and the computer it held
    expect(work[0].tokens).toBe(210)
    expect(work[0].waited).toBe(5)
    expect(work[0].calls).toBe(2)
  })

  it('tells a shape with a diagram inside by what happened inside it', () => {
    const { work } = make(
      { shapes: [{ id: 'src', role: 'source', by: 'system', makes: 'task', every: 0 }, { id: 'door', by: 'agent', workers: 1, inside: 'inner' }, { id: 'out', by: 'system' }], connectors: [{ id: 'e1', from: 'src', to: 'door' }, { id: 'e2', from: 'door', to: 'out' }] },
      { starts: [{ at: { node: 'src' }, when: 0 }, { at: { node: 'src' }, when: 10 }] },
      { inner: { shapes: [{ id: 'i1', by: 'agent', takes: 40 }, { id: 'i2', by: 'person', takes: 60 }], connectors: [{ id: 'ie', from: 'i1', to: 'i2' }] } },
    )
    expect(work.map((row) => row.fate)).toEqual(['done', 'done'])
    expect(work[0].segments).toEqual([
      { kind: 'work', start: 0, end: 40 },
      { kind: 'work', start: 40, end: 100 },
    ])
    // The second stood at the door until the first came out.
    expect(work[1].segments).toEqual([
      { kind: 'wait', start: 10, end: 100 },
      { kind: 'work', start: 100, end: 140 },
      { kind: 'work', start: 140, end: 200 },
    ])
    expect(work[1].waited).toBe(90)
    expect(work.map((row) => row.touches)).toEqual([1, 1])
  })
})

describe('workOf against reader.cases(): a strip is never drawn beside another row’s words (4.2, 11.3)', () => {
  const fixtures: Array<[string, () => CaseSpec, string]> = [
    ['a line with a reviewer', lineWithReviewer, 'tickets'],
    ['a batch with a call into an inbox', batchWithInbox, 'mails'],
    ['a split and a join', splitAndJoin, 'pr'],
    ['a doorway', doorway, 'src'],
  ]

  /** What the list says of a piece of work, as the engine gives it and as a row of `workOf` has it. */
  const said = (made: Made) => ({
    cases: readRun(made.run, made.graph)
      .cases()
      .map((one) => ({ case: one.case, number: one.number, name: one.name, born: one.born, ended: one.ended, fate: one.fate, at: one.at })),
    rows: made.work.map((row) => ({ case: row.case, number: row.number, name: row.name, born: row.born, ended: row.ended, fate: row.fate, at: row.endedAt })),
  })

  it.each(fixtures)('%s, a working day: the same pieces of work in the same order, with the same name, number, times, fate and place', (_name, fixture) => {
    const made = make(fixture(), day())
    const { cases, rows } = said(made)
    expect(rows.length).toBeGreaterThan(5)
    expect(rows).toEqual(cases)
    // And each took as long as the seven parts of its time, which the list says it took.
    const times = readRun(made.run, made.graph).cases()
    made.work.forEach((row, index) => expect(whole(times[index].time)).toBeCloseTo(row.took, 4))
  })

  it.each(fixtures)('%s, the lead alone: the one piece of work, the same', (_name, fixture) => {
    const made = make(fixture(), day(), undefined, { part: 'lead' })
    const { cases, rows } = said(made)
    expect(rows).toHaveLength(1)
    expect(rows).toEqual(cases)
  })

  it.each(fixtures)('%s, forty at once from a start with a label: the label names the first alone, as cases() has it', (_name, fixture, source) => {
    const made = make(fixture(), { starts: [{ at: { node: source }, when: 0, count: 40, label: 'Acme, March close' }] })
    const { cases, rows } = said(made)
    expect(rows).toHaveLength(40)
    expect(rows).toEqual(cases)
    expect(rows[0].name).toBe('Acme, March close')
    expect(rows.filter((row) => row.name === 'Acme, March close')).toHaveLength(1)
  })
})

describe('workOf on a run with no work, and on one that is still growing', () => {
  it('gives no rows for a run nothing entered', () => {
    // A tour: captions and nothing that moves. It has no lead and sends nothing (2.3).
    const { run, work } = make(
      { shapes: [{ id: 'src', role: 'source', by: 'system', every: 600 }, { id: 'step', by: 'code' }], connectors: [{ id: 'e1', from: 'src', to: 'step' }] },
      { steps: [{ id: 't1', hops: [], say: 'This is where the work is done.', at: { node: 'step' } }] },
    )
    expect(run.totals.started).toBe(0)
    expect(run.items).toEqual([])
    expect(work).toEqual([])
    expect(workNumber(run, 0)).toBe(0)
  })

  it('reads a record that is still being worked out, and the same record when it is whole', () => {
    const spec = busyLine()
    const doc = factoryDoc(spec.shapes, spec.connectors)
    const graph = readFactory(doc)
    const growing = startSimulation(graph, scenario(day()))
    growing.advance(2 * HOUR)
    expect(growing.done).toBe(false)
    const early = workOf(growing.run, graph, doc)
    const entered = growing.run.items.filter((item) => item.parent === null)
    expect(early.length).toBe(entered.length)
    expect(early.length).toBeGreaterThan(3)
    for (const row of early) {
      const item = growing.run.items[row.case]
      if (item.ended === null) {
        expect(row.fate).toBe('open')
        expect(row.took).toBeCloseTo(2 * HOUR - row.born, 6)
        // Its bar reaches the moment the record has got to.
        expect(row.segments[row.segments.length - 1].end).toBeCloseTo(2 * HOUR, 6)
      }
    }
    expect(workNumber(growing.run, early[early.length - 1].case)).toBe(early.length)

    growing.advance(Infinity)
    expect(growing.done).toBe(true)
    const whole = workOf(growing.run, graph, doc)
    expect(whole).toEqual(workOf(simulate(graph, scenario(day())), graph, doc))
    expect(whole.length).toBeGreaterThan(early.length)
    // The numbers of the work that had entered are the ones it had: a number is for good.
    expect(whole.slice(0, early.length).map((row) => [row.case, row.number])).toEqual(early.map((row) => [row.case, row.number]))
    expect(workNumber(growing.run, whole[whole.length - 1].case)).toBe(whole.length)
  })
})

describe('workOf is one pass', () => {
  /** A working week of a busy line: its drawing, its graph and its run. */
  const weekOfBusyLine = () => {
    const spec = busyLine()
    const doc = factoryDoc(spec.shapes, spec.connectors)
    const graph = readFactory(doc)
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 5 * DAY } }))
    return { doc, graph, run }
  }

  it('tells as many pieces of work of a working week of a busy line as the run started', () => {
    const { doc, graph, run } = weekOfBusyLine()
    expect(workOf(run, graph, doc)).toHaveLength(run.totals.started)
  })

  itByTheClock('reads a working week of a busy line quickly', () => {
    const { doc, graph, run } = weekOfBusyLine()
    workOf(run, graph, doc) // once to warm up
    const times: number[] = []
    let work: WorkRow[] = []
    for (let i = 0; i < 7; i++) {
      const started = performance.now()
      work = workOf(run, graph, doc)
      times.push(performance.now() - started)
    }
    times.sort((a, b) => a - b)
    console.info(`workOf, a working week of busyLine: ${run.items.length} items, ${run.spans.length} spans, ${work.length} pieces of work: ${times[3].toFixed(2)} ms (median of 7; fastest ${times[0].toFixed(2)} ms)`)
    // The aim is under 20 ms; the bound here is loose because many others share this machine.
    expect(times[0]).toBeLessThan(200)
  })
})
