import { describe, expect, it } from 'vitest'
import type { FactoryRun, RunSpan } from '../../model/types'
import { budgetAt, hoursAt, lenderOf, officeOpenAt, opensAt, shiftsOf, workersAt } from './measures'
import { readRun } from './reader'
import { simulate } from './simulate'
import {
  afterCrash,
  askKeepsPlace,
  askLetsGo,
  batchWithInbox,
  budgetSpent,
  closedByChange,
  doorway,
  heldByTimer,
  lanes,
  lineWithReviewer,
  machineStarts,
  neverComes,
  outsideHours,
  splitAndJoin,
  twoFullInARow,
  WAIT_CASES,
  waitForBatch,
  waitForMachine,
  waitForParts,
  waitingPlace,
  waitInLine,
} from './testcases'
import type { CaseSpec, WaitCase } from './testcases'
import { casesOf, DAY, factory, HOUR, recordFaults, scenario, spansOf, story } from './testkit'
import type { Station } from './types'

/*
 * The four fixtures every view tests on (docs/design/ai-factory-spec.md, 14.1, item 7, and 15.3): each can be
 * read, runs as one piece of work and as a week, and does what its comment says. What a week comes to is
 * compared, not pinned: its numbers are the engine's to pin, in pinned.test.ts.
 */

const graphOf = (spec: CaseSpec) => factory(spec.shapes, spec.connectors, spec.inner)
const week = () => scenario({ load: 'stream', clock: { lasts: 5 * DAY } })

const FIXTURES: Array<[string, () => CaseSpec]> = [
  ['a line with a reviewer', lineWithReviewer],
  ['a batch with a call into an inbox', batchWithInbox],
  ['a split and a join', splitAndJoin],
  ['a doorway', doorway],
]

describe('the fixtures the views test on', () => {
  it.each(FIXTURES)('%s: nothing in it would not run, one piece of work is done, and a week leaves a sound record', (_name, make) => {
    const graph = graphOf(make())
    expect(graph.problems.filter((problem) => problem.level === 'error')).toEqual([])
    expect(graph.entries).toHaveLength(1)
    const one = simulate(graph, scenario())
    expect(one).toMatchObject({ stopped: 'finished', totals: { started: 1, done: 1 } })
    expect(recordFaults(one, graph)).toEqual([])
    const all = simulate(graph, week())
    expect(all.stopped).toBe('timeUp')
    expect(all.totals.done).toBeGreaterThan(50)
    expect(recordFaults(all, graph)).toEqual([])
  })

  it('a line with a reviewer: the reviewer falls behind, and nothing before the reviewer is short of anything', () => {
    const graph = graphOf(lineWithReviewer())
    expect(graph.problems).toEqual([])
    const run = simulate(graph, week())
    expect(run.totals.bottleneck).toBe('reviewer')
    expect(run.totals.open).toBeGreaterThan(run.totals.done)
    // Next to the reviewer's line, what waits for the agent and for the model is nothing.
    expect(run.stations.agent.waited).toBeLessThan(run.stations.reviewer.waited / 1000)
    expect(run.stations.model.waited).toBeLessThan(run.stations.reviewer.waited / 1000)
  })

  it('a batch with a call into an inbox: the filter drops some, and an answer of "rejected" has no way on', () => {
    const graph = graphOf(batchWithInbox())
    const run = simulate(graph, week())
    expect(run.totals.dropped).toBeGreaterThan(0)
    expect(run.totals.failed).toBeGreaterThan(0)
    expect(run.totals.failed).toBeLessThan(run.totals.done)
    expect(run.stations.reviewer.outcomes.rejected).toBeGreaterThan(0)
  })

  it('a split and a join: the three lanes, under the name the views cite', () => {
    expect(splitAndJoin()).toEqual(lanes())
    const graph = graphOf(splitAndJoin())
    const run = simulate(graph, week())
    // A copy for each lane, and one piece of work on from the join.
    expect(run.stations.correctness.arrived).toBe(run.totals.started)
    expect(run.stations.security.arrived).toBe(run.totals.started)
    expect(run.stations.tests.arrived).toBe(run.totals.started)
    expect(run.stations.router.finished).toBeLessThanOrEqual(run.totals.started)
  })

  it('a doorway: two shapes share one diagram inside, each with its own copy, and what fails inside goes to a person', () => {
    const graph = graphOf(doorway())
    expect(graph.stations.get('first')?.inner).toEqual({ entries: ['first/start'] })
    expect(graph.stations.get('second')?.inner).toEqual({ entries: ['second/start'] })
    const one = simulate(graph, scenario())
    expect(story(one)).toBe(
      'work src 0 > move d1 0 > work first 0-60 passed > work first/start 0 > move first/i1 0 > work first/build 0-40 done > move first/i2 40 > work first/test 40-60 passed > move d2 60 > work second 60-120 passed > work second/start 60 > move second/i1 60 > work second/build 60-100 done > move second/i2 100 > work second/test 100-120 passed > move d3 120 > work ok 120 done',
    )
    expect(one.totals).toMatchObject({ cost: 4, leadTime: { typical: 120, slow: 120 } })
    const all = simulate(graph, week())
    expect(all.stations.bad.arrived).toBeGreaterThan(0)
    expect(all.stations.ok.arrived).toBeGreaterThan(all.stations.bad.arrived)
    expect(all.totals.failed).toBe(0)
  })
})

/*
 * The fixtures of "What work waits for" (the chapter's T10, seat 1, item 1; T2.3): one for each reason work can
 * stand still. Held here: each runs, leaves a sound record that does not move with the seed, and at its moment
 * the record has exactly what the fixture says stands still; then, reason by reason, the facts a reader of the
 * record starts from (who has the places, which shape lends, which hours are kept, what the budget is).
 */

const waitGraph = (spec: WaitCase) => factory(spec.shapes, spec.connectors, spec.inner)
const waitRun = (spec: WaitCase, graph = waitGraph(spec)): FactoryRun => simulate(graph, scenario(spec.scenario))

/** Every span of the record that is under way at a moment and is not a hop, as a fixture's `still` lists them. */
function underWay(run: FactoryRun, time: number): WaitCase['still'] {
  const last = new Map<number, number>()
  run.spans.forEach((span, i) => {
    if (span.via === undefined) last.set(span.item, i)
  })
  const counts = new Map<string, WaitCase['still'][number]>()
  run.spans.forEach((span, i) => {
    if (span.kind === 'move') return
    // The last span of an item that has not ended is still under way, whatever its end says.
    const end = span.via === undefined && run.items[span.item].ended === null && last.get(span.item) === i ? Infinity : span.end
    if (!(span.start <= time && time < end)) return
    const key = `${span.at} ${span.kind} ${span.reason ?? ''} ${span.via === undefined ? '' : 'unit'}`
    const row = counts.get(key)
    if (row) counts.set(key, { ...row, count: row.count + 1 })
    else counts.set(key, { at: span.at, kind: span.kind, ...(span.reason ? { reason: span.reason } : {}), ...(span.via === undefined ? {} : { unit: true as const }), count: 1 })
  })
  return [...counts.values()]
}

const inOrder = (rows: WaitCase['still']) => [...rows].sort((a, b) => JSON.stringify([a.at, a.kind, a.reason, a.unit]).localeCompare(JSON.stringify([b.at, b.kind, b.reason, b.unit])))
/** The spans of one kind and reason that are under way at a moment, in the record's order. */
const openAt = (run: FactoryRun, time: number, at: string, kind: RunSpan['kind'], reason?: RunSpan['reason']): RunSpan[] =>
  run.spans.filter((span) => span.at === at && span.kind === kind && span.reason === reason && span.via === undefined && span.start <= time && time < span.end)

describe('the fixtures of what work waits for, a reason each', () => {
  const CASES = Object.entries(WAIT_CASES)

  it('are fifteen, in the order of the table of T2.3: a fixture for each of its rows, two for the machine and for the ask, and two full shapes in a row', () => {
    expect(CASES.map(([name, make]) => `${name}: ${make().reason}`)).toEqual([
      'waitInLine: In line, every place taken',
      'outsideHours: In line, the shape outside its hours',
      'closedByChange: In line, the shape closed by a change',
      'waitingPlace: In a waiting place, for whoever serves it',
      'waitForMachine: Held for a machine',
      'machineStarts: Held for a machine that is starting while none is free',
      'askLetsGo: Held for an answer (the call lets go)',
      'askKeepsPlace: "Working" with its ask out and its place kept',
      'waitForParts: Held for the other parts',
      'waitForBatch: Held for the rest of a batch',
      'heldByTimer: Held by a timer',
      'afterCrash: After a crash',
      'budgetSpent: The budget is spent',
      'neverComes: Something that never comes (the run stalled)',
      'twoFullInARow: In line, every place taken, at two shapes in a row',
    ])
  })

  it.each(CASES)('%s: nothing in it would not run, the record is sound, and it is the same whatever the seed', (name, make) => {
    const spec = make()
    const graph = waitGraph(spec)
    expect(graph.problems).toEqual([])
    expect(graph.entries).toHaveLength(1)
    const run = waitRun(spec, graph)
    expect(recordFaults(run, graph)).toEqual([])
    // Twelve list a few pieces of work and finish; one is a stream of two hours; one stalls, which is its reason.
    expect(run.stopped).toBe(name === 'twoFullInARow' ? 'timeUp' : name === 'neverComes' ? 'stalled' : 'finished')
    expect(spec.scenario.load === 'stream').toBe(name === 'twoFullInARow')
    expect(simulate(graph, scenario(spec.scenario), { seed: 99 }).spans).toEqual(run.spans)
    // A fresh object every time: a test may change what it was handed.
    expect(make()).toEqual(spec)
    expect(make()).not.toBe(spec)
  })

  it.each(CASES)('%s: at its moment the record has exactly what the fixture says stands still, and its shapes are in the drawing', (_name, make) => {
    const spec = make()
    const graph = waitGraph(spec)
    const run = waitRun(spec, graph)
    // A moment inside the run; where the run stalls, the moment it ends at.
    expect(spec.time).toBeGreaterThan(0)
    if (run.stopped === 'stalled') expect(spec.time).toBe(run.ended)
    else expect(spec.time).toBeLessThan(run.ended)
    expect(inOrder(underWay(run, spec.time))).toEqual(inOrder(spec.still))
    for (const id of [...spec.waits, ...spec.holdsUp]) expect(graph.stations.has(id), id).toBe(true)
    expect(spec.holdsUp.length).toBeGreaterThan(0)
    // Nothing is said to wait for itself: a shape is at one end of a chain or at the other.
    expect(spec.waits.filter((id) => spec.holdsUp.includes(id))).toEqual([])
  })

  it('a line: one has the desk’s one place and two stand in line, and the desk is full', () => {
    const spec = waitInLine()
    const graph = waitGraph(spec)
    const run = waitRun(spec, graph)
    expect(graph.stations.get('desk')?.workers).toBe(1)
    expect(readRun(run, graph).frameAt({ at: 'time', time: spec.time, glide: 0 }).stations.get('desk')).toMatchObject({ state: 'full', waiting: 2, working: 1 })
    expect(openAt(run, spec.time, 'desk', 'wait').map((span) => [span.case, span.start, span.end])).toEqual([
      [1, 0, 100],
      [2, 0, 200],
    ])
  })

  it('outside its hours: two stand in line at the clerk’s own door, in plain waits, until Monday 09:00', () => {
    const spec = outsideHours()
    const graph = waitGraph(spec)
    const run = waitRun(spec, graph)
    const clerk = graph.stations.get('clerk') as Station
    expect(hoursAt(clerk, shiftsOf(clerk, run), spec.time)).toBe('office')
    expect(officeOpenAt(run, graph.office, spec.time)).toBe(false)
    expect(readRun(run, graph).frameAt({ at: 'time', time: spec.time, glide: 0 }).stations.get('clerk')).toMatchObject({ state: 'closed', waiting: 2, working: 0 })
    // Two are done on Friday, by 17:00; the two others wait from Friday 16:00 to Monday 09:00 and 09:30.
    expect(openAt(run, spec.time, 'clerk', 'wait').map((span) => [span.case, span.start, span.end])).toEqual([
      [2, 0, 65 * HOUR],
      [3, 0, 65 * HOUR + 1800],
    ])
    expect(opensAt(clerk, run, graph, spec.time)).toBe(65 * HOUR)
    expect(run.spans.filter((span) => span.kind === 'hold')).toEqual([])
    // Most of that waiting fell outside the clerk's hours, and the totals say so.
    expect(run.stations.clerk.waitedClosed).toBe(2 * 64 * HOUR)
  })

  it('something that never comes: the join holds a part of each for the part that stands at a shape closed for good, and the run stalls there', () => {
    const spec = neverComes()
    const graph = waitGraph(spec)
    const run = waitRun(spec, graph)
    const audit = graph.stations.get('audit') as Station
    expect(run).toMatchObject({ stopped: 'stalled', ended: 60, totals: { started: 3, done: 0, open: 3 } })
    // Closed by the scenario for the whole run: no hour says when it opens, at the end of the record or a month on.
    expect(audit.hours).toBe('always')
    expect(hoursAt(audit, shiftsOf(audit, run), spec.time)).toBe('closed')
    expect([0, spec.time, 30 * DAY].map((time) => opensAt(audit, run, graph, time))).toEqual([null, null, null])
    // What is still open: the part of each that came through Tests, held at the join since 60 s, and the part in line at Audit since 0.
    const open = run.spans.filter((span) => span.kind !== 'move' && run.items[span.item].ended === null)
    expect(open.filter((span) => span.at === 'join').map((span) => [span.kind, span.reason, span.start])).toEqual([
      ['hold', 'parts', 60],
      ['hold', 'parts', 60],
      ['hold', 'parts', 60],
    ])
    expect(open.filter((span) => span.at === 'audit').map((span) => [span.kind, span.start])).toEqual([
      ['wait', 0],
      ['wait', 0],
      ['wait', 0],
    ])
    expect(run.items.every((item) => item.ended === null && item.fate === 'open')).toBe(true)
  })

  it('a waiting place and a person’s hours: two wait in the inbox for a reviewer who is closed until Monday 09:00, and is the only one who serves it', () => {
    const spec = waitingPlace()
    const graph = waitGraph(spec)
    const run = waitRun(spec, graph)
    const reviewer = graph.stations.get('reviewer') as Station
    expect(graph.stations.get('inbox')).toMatchObject({ role: 'wait', flows: ['serve'] })
    expect(graph.links.get('serve')?.to).toBe('reviewer')
    // Saturday noon: outside office hours.
    expect(hoursAt(reviewer, shiftsOf(reviewer, run), spec.time)).toBe('office')
    expect(officeOpenAt(run, graph.office, spec.time)).toBe(false)
    expect(readRun(run, graph).frameAt({ at: 'time', time: spec.time, glide: 0 }).stations.get('reviewer')?.state).toBe('closed')
    // Monday 09:00 is 65 hours after Friday 16:00: the reviewer takes the first of the two then, and the second ten minutes later.
    expect(opensAt(reviewer, run, graph, spec.time)).toBe(65 * HOUR)
    expect(openAt(run, spec.time, 'inbox', 'wait').map((span) => span.end)).toEqual([65 * HOUR, 65 * HOUR + 600])
    expect(spansOf(run, { at: 'reviewer', kind: 'work' }).map((span) => span.start).filter((start) => start > spec.time)).toEqual([65 * HOUR, 65 * HOUR + 600])
  })

  it('a waiting place, cut short: the record ends on Saturday with the two still in the inbox, and the hour the reviewer opens lies past its end', () => {
    const spec = waitingPlace()
    const graph = waitGraph(spec)
    const run = simulate(graph, scenario({ ...spec.scenario, clock: { ...spec.scenario.clock, lasts: DAY } }))
    expect(run).toMatchObject({ stopped: 'timeUp', ended: DAY, totals: { started: 8, done: 6, open: 2 } })
    expect(inOrder(underWay(run, spec.time))).toEqual(inOrder(spec.still))
    expect(opensAt(graph.stations.get('reviewer') as Station, run, graph, spec.time)).toBe(65 * HOUR)
    expect(65 * HOUR).toBeGreaterThan(run.ended)
  })

  it('a machine: the two that are held have a place of the agent each, the computer lends, and its one unit is in use', () => {
    const spec = waitForMachine()
    const graph = waitGraph(spec)
    const run = waitRun(spec, graph)
    const computer = graph.stations.get('computer') as Station
    const lender = lenderOf(run, graph)
    const holds = openAt(run, spec.time, 'agent', 'hold', 'machine')
    expect(holds.map((span) => lender(span.id))).toEqual(['computer', 'computer'])
    // H > L − V (the chapter's T2.1): two are held, the computer has one unit and it is in use: every unit is out.
    const units = workersAt(computer, shiftsOf(computer, run), spec.time)
    const inUse = run.spans.filter((span) => span.via !== undefined && span.at === 'computer' && span.start <= spec.time && spec.time < span.end)
    expect([holds.length, units, inUse.length]).toEqual([2, 1, 1])
    expect(inUse[0]).toMatchObject({ via: 'u', case: 0, start: 0, end: 100 })
    // The agent is not full: it works on three at once and all three have a place.
    expect(readRun(run, graph).frameAt({ at: 'time', time: spec.time, glide: 0 }).stations.get('agent')).toMatchObject({ waiting: 0, working: 1, held: 2 })
  })

  it('a machine that is starting: three are held, no unit is in use and none is free; the hold that ends first is the one whose computer starts', () => {
    const spec = machineStarts()
    const graph = waitGraph(spec)
    const run = waitRun(spec, graph)
    const computer = graph.stations.get('computer') as Station
    const lender = lenderOf(run, graph)
    const unitsInUse = (time: number) => run.spans.filter((span) => span.via !== undefined && span.at === 'computer' && span.start <= time && time < span.end).length
    const held = (time: number) => openAt(run, time, 'agent', 'hold', 'machine')
    expect(computer).toMatchObject({ workers: 1, takes: 40 })
    // The three holds, each to the moment its own computer has started: 40 s after it came free.
    expect(run.spans.filter((span) => span.reason === 'machine').map((span) => [span.case, span.start, span.end, lender(span.id)])).toEqual([
      [0, 0, 40, 'computer'],
      [1, 0, 180, 'computer'],
      [2, 0, 320, 'computer'],
    ])
    expect(run.spans.filter((span) => span.via !== undefined).map((span) => [span.case, span.start, span.end])).toEqual([
      [0, 40, 140],
      [1, 180, 280],
      [2, 320, 420],
    ])
    // At 20 s: H = 3, L = 1, V = 0. Every unit is out (H > L − V) though none is seen in use; L − V = 1 of the held only waits for its start.
    expect([held(20).length, workersAt(computer, shiftsOf(computer, run), 20), unitsInUse(20)]).toEqual([3, 1, 0])
    expect(held(20).reduce((first, span) => (span.end < first.end ? span : first)).case).toBe(0)
    // At 160 s the second's computer is starting and the third waits for it; at 300 s the third's is starting and nobody else waits.
    expect([held(160).length, unitsInUse(160)]).toEqual([2, 0])
    expect([held(300).length, unitsInUse(300)]).toEqual([1, 0])
    // In between a unit is in use, and those held wait for it.
    expect([held(100).length, unitsInUse(100)]).toEqual([2, 1])
  })

  it('an ask that keeps its place: the record says the asker works, its ask stands in the inbox, and the next task stands in line behind it', () => {
    const spec = askKeepsPlace()
    const graph = waitGraph(spec)
    const run = waitRun(spec, graph)
    const person = graph.stations.get('person') as Station
    expect(graph.links.get('ask')).toMatchObject({ role: 'call', parks: false, from: 'lead', to: 'inbox' })
    // The asker: one span of work from its start to the answer, 64 hours and more, of which it worked a minute.
    const asker = openAt(run, spec.time, 'lead', 'work')
    expect(asker.map((span) => [span.case, span.start])).toEqual([[0, 0]])
    expect(asker[0].end).toBeGreaterThan(64 * HOUR)
    // Its ask: a call of that piece of work, made half-way through the visit, standing in the inbox.
    const ask = openAt(run, spec.time, 'inbox', 'wait')
    expect(ask).toHaveLength(1)
    expect(run.items[ask[0].item]).toMatchObject({ call: true, parent: asker[0].item, case: 0, born: 30 })
    expect(ask[0]).toMatchObject({ start: 30, end: 64 * HOUR })
    // The one who answers is closed until Monday 09:00, 64 hours after Friday 17:00.
    expect(opensAt(person, run, graph, spec.time)).toBe(64 * HOUR)
    // The lead agent's one place is kept meanwhile: the second task stands in line for all of that time.
    expect(openAt(run, spec.time, 'lead', 'wait').map((span) => [span.case, span.start, span.end])).toEqual([[1, 0, asker[0].end]])
    expect(readRun(run, graph).frameAt({ at: 'time', time: spec.time, glide: 0 }).stations.get('lead')?.state).toBe('full')
  })

  it('an ask that lets go: both tasks are held for an answer, both asks stand in the inbox, and the lead agent’s place is free', () => {
    const spec = askLetsGo()
    const graph = waitGraph(spec)
    const run = waitRun(spec, graph)
    expect(graph.links.get('ask')?.parks).toBe(true)
    expect({ ...spec, connectors: [], reason: '', still: [] }).toEqual({ ...askKeepsPlace(), connectors: [], reason: '', still: [] })
    const holds = openAt(run, spec.time, 'lead', 'hold', 'answer')
    expect(holds.map((span) => span.case)).toEqual([0, 1])
    const asks = openAt(run, spec.time, 'inbox', 'wait')
    expect(asks.map((span) => run.items[span.item].parent)).toEqual(holds.map((span) => span.item))
    expect(asks.every((span) => run.items[span.item].call)).toBe(true)
    expect(readRun(run, graph).frameAt({ at: 'time', time: spec.time, glide: 0 }).stations.get('lead')).toMatchObject({ working: 0, waiting: 0, held: 2 })
    expect(opensAt(graph.stations.get('person') as Station, run, graph, spec.time)).toBe(64 * HOUR)
  })

  it('parts: the join holds two parts of each pull request; the third of the first is at work at Security review, the third of the second in line there', () => {
    const spec = waitForParts()
    const graph = waitGraph(spec)
    const run = waitRun(spec, graph)
    expect(graph.stations.get('join')?.joins).toBe(true)
    // The two pull requests are the pieces of work 0 and 3: each goes down one lane itself and sends a copy down each of the two others.
    expect(casesOf(run).map((item) => item.case)).toEqual([0, 3])
    const parts = openAt(run, spec.time, 'join', 'hold', 'parts')
    // Two parts of each: from Tests at 60 s and from Correctness at 90 s, held until the third comes.
    expect(parts.map((span) => [span.case, span.start, span.end])).toEqual([
      [0, 60, 600],
      [3, 60, 1200],
      [0, 90, 600],
      [3, 90, 1200],
    ])
    // The third part of each is a copy on its way through Security review: at work for the first, in line for the second.
    const atWork = openAt(run, spec.time, 'security', 'work')
    const inLine = openAt(run, spec.time, 'security', 'wait')
    expect(atWork.map((span) => [span.case, span.start, span.end])).toEqual([[0, 0, 600]])
    expect(inLine.map((span) => [span.case, span.start, span.end])).toEqual([[3, 0, 600]])
    expect([run.items[atWork[0].item].parent, run.items[inLine[0].item].parent]).toEqual([0, 3])
    expect(run.totals).toMatchObject({ started: 2, done: 2 })
  })

  it('a batch: three of four are held until the fourth comes at 600 s, and go on as one', () => {
    const spec = waitForBatch()
    const graph = waitGraph(spec)
    const run = waitRun(spec, graph)
    expect(graph.stations.get('pack')?.gathers).toBe(4)
    expect(openAt(run, spec.time, 'pack', 'hold', 'batch').map((span) => [span.start, span.end])).toEqual([
      [0, 600],
      [0, 600],
      [0, 600],
    ])
    // The fourth is held for no time and leaves no span; the four pass on as one and all count as done.
    expect(run.spans.filter((span) => span.reason === 'batch')).toHaveLength(3)
    expect(run.items.filter((item) => item.fate === 'merged')).toHaveLength(3)
    expect(run.totals).toMatchObject({ started: 4, done: 4 })
  })

  it('closed by a change: two stand in line at a gate the scenario closes from 100 s to 1,000 s, and it opens at 1,000 s', () => {
    const spec = closedByChange()
    const graph = waitGraph(spec)
    const run = waitRun(spec, graph)
    const gate = graph.stations.get('gate') as Station
    const shifts = shiftsOf(gate, run)
    expect(gate.hours).toBe('always')
    expect([50, 100, 500, 999, 1000].map((time) => hoursAt(gate, shifts, time))).toEqual(['always', 'closed', 'closed', 'closed', 'always'])
    expect(readRun(run, graph).frameAt({ at: 'time', time: spec.time, glide: 0 }).stations.get('gate')).toMatchObject({ state: 'closed', waiting: 2 })
    expect(opensAt(gate, run, graph, spec.time)).toBe(1000)
    expect(spansOf(run, { at: 'gate', kind: 'work' }).map((span) => span.start)).toEqual([0, 1000, 1060])
    // The record has plain waits there: the engine writes no hold for hours.
    expect(run.spans.filter((span) => span.kind === 'hold')).toEqual([])
  })

  it('a budget: nothing is held; the agent in the zone is stopped, the shapes outside it are not, and two pieces of work have ended over budget by then', () => {
    const spec = budgetSpent()
    const graph = waitGraph(spec)
    const run = waitRun(spec, graph)
    const purse = graph.stations.get('purse') as Station
    expect(graph.zones.get('tenant')).toEqual(['purse', 'agent'])
    expect(budgetAt(purse, shiftsOf(purse, run), spec.time)).toBe(5)
    expect(run.marks.map((mark) => [mark.time, mark.kind, mark.at])).toEqual([
      [200, 'budget', 'purse'],
      [200, 'budget', 'purse'],
      [300, 'budget', 'purse'],
    ])
    expect(run.marks[2].say).toBe('Acme tenant has spent its whole budget of $5: no more work starts there.')
    const frame = readRun(run, graph).frameAt({ at: 'time', time: spec.time, glide: 0 })
    expect(['src', 'agent', 'out'].map((id) => frame.stations.get(id)?.state)).toEqual(['idle', 'stopped', 'idle'])
    const over = casesOf(run).filter((item) => item.outcome === 'overBudget')
    expect(over.map((item) => [item.born, item.ended, item.fate])).toEqual([
      [400, 400, 'failed'],
      [400, 400, 'failed'],
      [600, 600, 'failed'],
    ])
    expect(over.filter((item) => (item.ended as number) <= spec.time)).toHaveLength(2)
    expect(run.spans.filter((span) => span.kind === 'hold')).toEqual([])
    expect(run.totals).toMatchObject({ started: 6, done: 3, failed: 3, cost: 6 })
  })

  it('a timer: both files are held on purpose until 600 s, and nothing serves the waiting place late', () => {
    const spec = heldByTimer()
    const graph = waitGraph(spec)
    const run = waitRun(spec, graph)
    expect(graph.stations.get('pause')).toMatchObject({ role: 'wait', takes: 600 })
    expect(openAt(run, spec.time, 'pause', 'hold', 'timer').map((span) => [span.start, span.end])).toEqual([
      [0, 600],
      [0, 600],
    ])
    expect(run.spans.filter((span) => span.kind === 'wait')).toEqual([])
    expect(run.stations.pause).toMatchObject({ held: 1200, waited: 0 })
  })

  it('a crash: the job is held for its minute, from 100 s to 160 s, and carries on', () => {
    const spec = afterCrash()
    const graph = waitGraph(spec)
    const run = waitRun(spec, graph)
    expect(story(run)).toBe('work src 0 > move a 0 > work runner 0-100 > hold runner 100-160 crash > work runner 160-260 done > move b 260 > work out 260 done')
    expect(run.marks).toEqual([{ time: 100, kind: 'crash', say: 'Runner crashed and carried on after a minute.', at: 'runner', item: 0 }])
  })

  it('two full shapes in a row: the longer line stands in front of the first, and what gets done is set by the second', () => {
    const spec = twoFullInARow()
    const graph = waitGraph(spec)
    const run = waitRun(spec, graph)
    expect(run.totals).toMatchObject({ started: 121, done: 47, open: 74, bottleneck: 'first' })
    expect(run.stations.first).toMatchObject({ arrived: 121, finished: 72, longestLine: 49, busy: 1 })
    expect(run.stations.second).toMatchObject({ arrived: 72, finished: 47, longestLine: 24 })
    expect(run.stations.second.busy).toBeGreaterThan(0.98)
    // Everything the first finishes goes on to the second, and everything that is done comes out of the second.
    expect(run.stations.second.arrived).toBe(run.stations.first.finished)
    expect(run.stations.out.arrived).toBe(run.totals.done)
    // Both lines grow to the end of the run.
    const reader = readRun(run, graph)
    const lines = (id: string) => [1800, 3600, 5400, 7199].map((time) => reader.frameAt({ at: 'time', time, glide: 0 }).stations.get(id)?.waiting ?? 0)
    for (const id of ['first', 'second']) {
      const seen = lines(id)
      expect(seen, id).toEqual([...seen].sort((a, b) => a - b))
      expect(seen[3], id).toBeGreaterThan(seen[0])
    }
    expect(lines('first')[3]).toBeGreaterThan(lines('second')[3])
    const frame = reader.frameAt({ at: 'time', time: spec.time, glide: 0 })
    expect(['first', 'second'].map((id) => frame.stations.get(id)?.state)).toEqual(['full', 'full'])
  })
})
