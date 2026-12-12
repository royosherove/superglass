import { describe, expect, it } from 'vitest'
import { DEFAULT_EDGE_FACTORY, DEFAULT_NODE_FACTORY, WORK_KINDS } from '../../model/factory'
import type { FactoryRun, RunItem, RunSpan, Scenario, StationTotals, TimeSplit } from '../../model/types'
import {
  budgetAt,
  caseTimes,
  changesBudgets,
  checkRun,
  compareTotals,
  finalItem,
  indexTally,
  itemIndexer,
  measure,
  MEASURES,
  officeSeconds,
  shiftsOf,
  stationMeasure,
  stationsOf,
  summarize,
  tallyRun,
  totalMeasure,
  totalsOf,
} from './measures'
import { simulate } from './simulate'
import { batchWithInbox, busyLine, doorway, lineWithReviewer, splitAndJoin } from './testcases'
import type { CaseSpec } from './testcases'
import { DAY, factory, HOUR, scenario } from './testkit'
import type { FactoryGraph, Link, Station } from './types'

/* Records written by hand: every number below can be worked out by eye from the spans above it. */

function station(id: string, over: Partial<Station> = {}): Station {
  return { ...DEFAULT_NODE_FACTORY, id, nodeId: id, diagram: null, parent: null, label: id, flows: [], calls: [], uses: [], zone: null, ...over }
}

function link(id: string, from: string, to: string, over: Partial<Link> = {}): Link {
  return { ...DEFAULT_EDGE_FACTORY, id, edgeId: id, diagram: null, from, to, label: '', ...over }
}

/** A graph by hand. As `readFactory` has it, every shape knows the connectors that leave it, by role: a waiting place is served by the shapes its hand-offs lead to. */
function graphOf(shapes: Station[], links: Link[] = []): FactoryGraph {
  const leaving = (id: string, role: Link['role']): string[] => links.filter((one) => one.from === id && one.role === role).map((one) => one.id)
  const stations = shapes.map((shape) => ({ ...shape, flows: shape.flows.length > 0 ? shape.flows : leaving(shape.id, 'flow'), calls: shape.calls.length > 0 ? shape.calls : leaving(shape.id, 'call'), uses: shape.uses.length > 0 ? shape.uses : leaving(shape.id, 'uses') }))
  return {
    stations: new Map(stations.map((s) => [s.id, s])),
    links: new Map(links.map((l) => [l.id, l])),
    zones: new Map(),
    kinds: new Map(WORK_KINDS.map((kind) => [kind.id, kind])),
    entries: [],
    office: { from: 9, to: 17, weekends: false },
    problems: [],
    basis: 'basis-1',
  }
}

const SCENARIO: Scenario = { id: 's1', name: 'By hand', about: '', load: 'stream', starts: [], steps: [], changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 0, seed: 7 } }

class Record {
  items: RunItem[] = []
  spans: RunSpan[] = []

  item(born: number, over: Partial<RunItem> = {}): RunItem {
    const id = this.items.length
    const parent = over.parent ?? null
    const item: RunItem = { id, case: parent === null ? id : this.items[parent].case, parent, call: false, kinds: [[born, 'task']], born, ended: null, fate: 'open', into: null, outcome: 'done', count: 1, cost: 0, tokens: 0, ...over }
    this.items.push(item)
    return item
  }

  span(item: RunItem, kind: RunSpan['kind'], at: string, start: number, end: number, extra: Partial<RunSpan> = {}): void {
    this.spans.push({ id: 0, item: item.id, case: item.case, kind, at, start, end, ...extra })
  }

  end(item: RunItem, time: number, fate: RunItem['fate'] = 'done', over: Partial<RunItem> = {}): void {
    Object.assign(item, { ended: time, fate, ...over })
  }

  run(graph: FactoryGraph, over: Partial<FactoryRun> = {}): FactoryRun {
    const spans = this.spans.map((span, i) => ({ span, i })).sort((a, b) => a.span.start - b.span.start || a.i - b.i).map(({ span }, i) => ({ ...span, id: i }))
    let ended = 0
    for (const span of spans) ended = Math.max(ended, span.end)
    const run: FactoryRun = { format: 'superglass-run', version: 1, id: 'r1', source: 'simulated', scenario: SCENARIO, seed: 7, asDrawn: false, basis: 'basis-1', engine: 2, part: 'load', names: {}, ended, stopped: 'finished', items: this.items, spans, marks: [], totals: undefined as never, stations: {}, checks: [], ...over }
    const tally = tallyRun(run, graph)
    run.totals = tally.totals
    run.stations = tally.stations
    run.checks = checkRun(run, graph)
    return run
  }
}

/** Five pieces of work at one desk with one worker: two done, one failed, one dropped, one still there at the end. */
function fiveFates() {
  const graph = graphOf([station('src', { role: 'source' }), station('desk', { by: 'person', workers: 1 }), station('note', { role: 'none' })], [link('e1', 'src', 'desk')])
  const r = new Record()
  const enter = (born: number): RunItem => {
    const item = r.item(born)
    r.span(item, 'work', 'src', born, born, { lap: 1 })
    r.span(item, 'move', 'e1', born, born)
    return item
  }
  const a = enter(0)
  r.span(a, 'work', 'desk', 0, 10, { lap: 1, by: 'person', outcome: 'approved', cost: 2, tokens: 100 })
  r.end(a, 10, 'done', { outcome: 'approved' })
  const b = enter(0)
  r.span(b, 'wait', 'desk', 0, 10, { lap: 1 })
  r.span(b, 'work', 'desk', 10, 30, { lap: 1, by: 'person', outcome: 'approved', cost: 4, tokens: 200 })
  r.end(b, 30, 'done', { outcome: 'approved' })
  const c = enter(5)
  r.span(c, 'wait', 'desk', 5, 30, { lap: 1 })
  r.span(c, 'work', 'desk', 30, 35, { lap: 1, by: 'person', outcome: 'rejected', cost: 1 })
  r.end(c, 35, 'failed', { outcome: 'rejected' })
  const d = enter(20)
  r.span(d, 'wait', 'desk', 20, 35, { lap: 1 })
  r.span(d, 'work', 'desk', 35, 36, { lap: 1, by: 'person', outcome: 'dropped' })
  r.end(d, 36, 'dropped', { outcome: 'dropped' })
  const e = enter(30)
  r.span(e, 'wait', 'desk', 30, 36, { lap: 1 })
  // Still being worked on when the run stops at 40: the last span of an item that has not ended.
  r.span(e, 'work', 'desk', 36, 36, { lap: 1, by: 'person' })
  return { graph, run: r.run(graph, { ended: 40, stopped: 'timeUp' }) }
}

describe('totalsOf and stationsOf', () => {
  const { graph, run } = fiveFates()

  it('counts how the work ended, and what is still open', () => {
    expect(totalsOf(run, graph)).toEqual({
      started: 5,
      done: 2,
      failed: 1,
      dropped: 1,
      open: 1,
      // The two that were done took 10 and 30: the median is half-way between them.
      leadTime: { typical: 20, slow: 30 },
      // The average of the two that were done: 10 and 20 at the desk, and one waited 10 for the person there.
      time: { working: 0, withPeople: 15, forPeople: 5, closed: 0, inLine: 0, forMachines: 0, held: 0 },
      escaped: 0,
      cost: 7,
      tokens: 300,
      costPerDone: 3.5,
      peopleTime: 10 + 20 + 5 + 1 + 4,
      touches: 5,
      laps: 0,
      bottleneck: 'desk',
    })
  })

  it('adds up every shape that takes part, and none that does not', () => {
    const stations = stationsOf(run, graph)
    expect(Object.keys(stations)).toEqual(['src', 'desk'])
    expect(stations.desk).toEqual({
      arrived: 5,
      finished: 4,
      outcomes: { approved: 2, rejected: 1, dropped: 1 },
      waited: 10 + 25 + 15 + 6,
      longestWait: 25,
      // Never more than two at once: at 30 one leaves the line as another joins it.
      longestLine: 2,
      worked: 40,
      busy: 1,
      cost: 7,
      tokens: 300,
      waitedClosed: 0,
      held: 0,
      caught: 0,
    })
    expect(stations.src).toEqual({ arrived: 5, finished: 5, outcomes: { done: 5 }, waited: 0, longestWait: 0, longestLine: 0, worked: 0, busy: null, cost: 0, tokens: 0, waitedClosed: 0, held: 0, caught: 0 })
  })

  it('stops at a moment: what has not happened yet is not counted, what is under way is counted so far', () => {
    expect(totalsOf(run, graph, 12)).toMatchObject({ started: 3, done: 1, failed: 0, dropped: 0, open: 2, leadTime: { typical: 10, slow: 10 }, cost: 2, tokens: 100, costPerDone: 2, touches: 2, peopleTime: 12 })
    expect(stationsOf(run, graph, 12).desk).toEqual({ arrived: 3, finished: 1, outcomes: { approved: 1 }, waited: 10 + 7, longestWait: 10, longestLine: 2, worked: 12, busy: 1, cost: 2, tokens: 100, waitedClosed: 0, held: 0, caught: 0 })
    expect(totalsOf(run, graph, -1)).toMatchObject({ started: 0, done: 0, open: 0, leadTime: null, costPerDone: null, cost: 0, bottleneck: null })
    expect(totalsOf(run, graph, 40)).toEqual(run.totals)
    expect(totalsOf(run, graph, 4000)).toEqual(run.totals)
    expect(stationsOf(run, graph, 40)).toEqual(run.stations)
  })

  it('says nothing where nothing can be said', () => {
    const none = new Record()
    const item = none.item(0)
    none.span(item, 'work', 'src', 0, 0, { lap: 1 })
    none.span(item, 'move', 'e1', 0, 0)
    none.span(item, 'work', 'desk', 0, 0, { lap: 1 })
    const open = none.run(graph, { ended: 8, stopped: 'timeUp' })
    expect(open.totals).toMatchObject({ started: 1, done: 0, open: 1, leadTime: null, costPerDone: null, bottleneck: null, peopleTime: 8 })
    expect(open.stations.desk).toMatchObject({ arrived: 1, finished: 0, outcomes: {}, worked: 8, busy: 1 })
    expect(open.stations.src.busy).toBeNull()
  })

  it('takes the typical lead time as the median, and the slow one as the one 19 in 20 took less than', () => {
    const many = (count: number): FactoryRun => {
      const r = new Record()
      for (let i = 1; i <= count; i++) {
        const item = r.item(0)
        r.span(item, 'work', 'src', 0, i, { lap: 1, outcome: 'done' })
        r.end(item, i)
      }
      return r.run(graph)
    }
    expect(many(1).totals.leadTime).toEqual({ typical: 1, slow: 1 })
    expect(many(3).totals.leadTime).toEqual({ typical: 2, slow: 3 })
    expect(many(2).totals.leadTime).toEqual({ typical: 1.5, slow: 2 })
    expect(many(4).totals.leadTime).toEqual({ typical: 2.5, slow: 4 })
    expect(many(20).totals.leadTime).toEqual({ typical: 10.5, slow: 20 })
    expect(many(100).totals.leadTime).toEqual({ typical: 50.5, slow: 96 })
  })
})

describe('totals: laps, calls, merged work, units, hours', () => {
  it('counts a second visit of the same work to the same shape as a lap', () => {
    const graph = graphOf([station('src', { role: 'source' }), station('agent', { by: 'agent', workers: 1 }), station('ci', { by: 'code', workers: 4 })], [link('e1', 'src', 'agent'), link('e2', 'agent', 'ci'), link('e3', 'ci', 'agent', { on: 'failed' })])
    const r = new Record()
    const work = r.item(0)
    r.span(work, 'work', 'src', 0, 0, { lap: 1 })
    r.span(work, 'move', 'e1', 0, 0)
    r.span(work, 'work', 'agent', 0, 100, { lap: 1, by: 'agent', outcome: 'done', cost: 0.9 })
    r.span(work, 'move', 'e2', 100, 100)
    r.span(work, 'work', 'ci', 100, 160, { lap: 1, by: 'code', outcome: 'failed' })
    r.span(work, 'move', 'e3', 160, 160)
    r.span(work, 'work', 'agent', 160, 200, { lap: 2, by: 'agent', outcome: 'done', cost: 0.9 })
    r.span(work, 'move', 'e2', 200, 200)
    r.span(work, 'work', 'ci', 200, 260, { lap: 2, by: 'code', outcome: 'passed' })
    r.end(work, 260, 'done', { outcome: 'passed' })
    const run = r.run(graph)
    expect(run.totals).toMatchObject({ laps: 2, done: 1, touches: 0, peopleTime: 0, leadTime: { typical: 260, slow: 260 }, bottleneck: null })
    expect(run.totals.cost).toBeCloseTo(1.8)
    expect(run.totals.time).toEqual({ working: 260, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 })
    expect(run.stations.agent).toMatchObject({ arrived: 2, finished: 2, outcomes: { done: 2 }, worked: 140, busy: 140 / 260 })
    expect(run.stations.ci).toMatchObject({ arrived: 2, finished: 2, outcomes: { failed: 1, passed: 1 }, worked: 120, busy: 120 / (4 * 260) })
    expect(measure(run, 'failed', 'ci')).toBe(1)
    expect(measure(run, 'done', 'ci')).toBe(2)
  })

  it('counts a call a person answers as a touch, and a visit that waits for its answer as one visit', () => {
    const graph = graphOf([station('src', { role: 'source' }), station('agent', { by: 'agent', workers: 1 }), station('inbox', { role: 'wait', concept: 'inbox' }), station('boss', { by: 'person', workers: 1 })], [link('e1', 'src', 'agent'), link('c1', 'agent', 'inbox', { role: 'call', parks: true }), link('e2', 'inbox', 'boss')])
    const r = new Record()
    const work = r.item(0)
    r.span(work, 'work', 'src', 0, 0, { lap: 1 })
    r.span(work, 'move', 'e1', 0, 0)
    r.span(work, 'work', 'agent', 0, 10, { lap: 1, by: 'agent', cost: 0.5 })
    r.span(work, 'hold', 'agent', 10, 50, { lap: 1, reason: 'answer' })
    r.span(work, 'work', 'agent', 50, 60, { lap: 1, by: 'agent', outcome: 'done', cost: 0.5 })
    r.end(work, 60)
    const ask = r.item(10, { parent: 0, call: true, kinds: [[10, 'approval']] })
    r.span(ask, 'move', 'c1', 10, 10)
    r.span(ask, 'wait', 'inbox', 10, 40, { lap: 1 })
    r.span(ask, 'move', 'e2', 40, 40)
    r.span(ask, 'work', 'boss', 40, 50, { lap: 1, by: 'person', outcome: 'approved' })
    r.span(ask, 'move', 'e2', 50, 50, { back: true })
    r.span(ask, 'move', 'c1', 50, 50, { back: true })
    r.end(ask, 50, 'done', { outcome: 'approved' })
    const run = r.run(graph)
    expect(run.totals).toMatchObject({ started: 1, done: 1, touches: 1, peopleTime: 10, cost: 1, costPerDone: 1, bottleneck: 'inbox' })
    // The hold for the answer counts by what the ask does meanwhile: 30 s in the inbox for the boss who serves
    // it (a wait for a person who is there), then 10 s with the boss.
    expect(run.totals.time).toEqual({ working: 20, withPeople: 10, forPeople: 30, closed: 0, inLine: 0, forMachines: 0, held: 0 })
    expect(run.stations.agent).toMatchObject({ arrived: 1, finished: 1, outcomes: { done: 1 }, worked: 20, waited: 0, longestLine: 0 })
    expect(run.stations.inbox).toMatchObject({ arrived: 1, finished: 1, outcomes: { done: 1 }, waited: 30, longestWait: 30, longestLine: 1 })
    expect(run.stations.boss).toMatchObject({ arrived: 1, finished: 1, outcomes: { approved: 1 }, worked: 10, busy: 10 / 60 })
  })

  it('counts a merged piece of work by what became of the one it is part of, and a unit in use at the shape that lends it', () => {
    const graph = graphOf([station('src', { role: 'source' }), station('batch', { role: 'wait', gathers: 2 }), station('agent', { by: 'agent', workers: 1 }), station('pool', { workers: 2, costPerHour: 0.5 })], [link('e1', 'src', 'batch'), link('e2', 'batch', 'agent'), link('u1', 'agent', 'pool', { role: 'uses' })])
    const r = new Record()
    const first = r.item(0)
    r.span(first, 'work', 'src', 0, 0, { lap: 1 })
    r.span(first, 'move', 'e1', 0, 0)
    r.span(first, 'hold', 'batch', 0, 100, { lap: 1, reason: 'batch' })
    const second = r.item(100)
    r.span(second, 'work', 'src', 100, 100, { lap: 1 })
    r.span(second, 'move', 'e1', 100, 100)
    r.span(second, 'hold', 'batch', 100, 100, { lap: 1, reason: 'batch' })
    r.end(second, 100, 'merged', { into: 0 })
    first.count = 2
    r.span(first, 'move', 'e2', 100, 100)
    r.span(first, 'hold', 'agent', 100, 110, { lap: 1, reason: 'machine' })
    r.span(first, 'work', 'pool', 110, 3710, { via: 'u1', cost: 0.5 })
    r.span(first, 'work', 'agent', 110, 3710, { lap: 1, by: 'agent', outcome: 'failed', cost: 0.9, tokens: 60000 })
    r.end(first, 3710, 'failed', { outcome: 'failed' })
    const run = r.run(graph)
    expect(run.totals).toMatchObject({ started: 2, done: 0, failed: 2, open: 0, leadTime: null, costPerDone: null, tokens: 60000, bottleneck: 'pool' })
    expect(run.totals.cost).toBeCloseTo(1.4)
    expect(run.totals.time).toEqual({ working: 0, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 })
    // Gathering a batch is a hold on purpose, not a line; the line for a machine is seen at the machines (R7).
    expect(run.stations.batch).toMatchObject({ arrived: 2, finished: 1, waited: 0, held: 100, longestLine: 0 })
    expect(run.stations.agent).toMatchObject({ arrived: 1, finished: 1, outcomes: { failed: 1 }, waited: 0, held: 0, worked: 3600, cost: 0.9 })
    expect(run.stations.pool).toMatchObject({ arrived: 1, finished: 1, outcomes: { done: 1 }, waited: 10, longestWait: 10, longestLine: 1, worked: 3600, cost: 0.5, busy: 3600 / (2 * 3710) })
    expect(totalsOf(run, graph, 200)).toMatchObject({ started: 2, failed: 0, open: 2, cost: 0 })
    expect(stationsOf(run, graph, 200).pool).toMatchObject({ arrived: 1, finished: 0, worked: 90, cost: 0 })
  })

  it('measures how busy a shape was against the hours it was open, the scenario\'s changes counted', () => {
    const graph = graphOf([station('desk', { by: 'person', workers: 1, hours: 'office' })])
    const r = new Record()
    const work = r.item(0)
    r.span(work, 'work', 'desk', 0, 4 * 3600, { lap: 1, by: 'person', outcome: 'done' })
    r.end(work, 4 * 3600)
    // A whole day from Monday 09:00: the desk is open for eight hours of it.
    const day = r.run(graph, { ended: 24 * 3600 })
    expect(day.stations.desk.busy).toBeCloseTo(0.5)
    const two = r.run(graph, { ended: 24 * 3600, scenario: { ...SCENARIO, changes: [{ target: { node: 'desk' }, set: { workers: 2 }, from: 4 * 3600 }] } })
    expect(two.stations.desk.busy).toBeCloseTo((4 * 3600) / (4 * 3600 + 2 * 4 * 3600))
    expect(r.run(graph, { ended: 24 * 3600, asDrawn: true, scenario: two.scenario }).stations.desk.busy).toBeCloseTo(0.5)
    expect(officeSeconds(day, graph.office, 0, 7 * 86400)).toBe(5 * 8 * 3600)
    // Friday 17:00 is 104 hours in; nothing is open until Monday.
    expect(officeSeconds(day, graph.office, 104 * 3600, 168 * 3600)).toBe(0)
  })

  it('counts a visit that crashed and was tried again as one visit, and pays for both tries', () => {
    const graph = graphOf([station('src', { role: 'source' }), station('agent', { by: 'agent', workers: 1 })], [link('e1', 'src', 'agent')])
    const r = new Record()
    const again = r.item(0)
    r.span(again, 'work', 'src', 0, 0, { lap: 1 })
    r.span(again, 'move', 'e1', 0, 0)
    r.span(again, 'work', 'agent', 0, 40, { lap: 1, by: 'agent', outcome: 'crashed', cost: 0.9, tokens: 100 })
    r.span(again, 'work', 'agent', 40, 140, { lap: 1, by: 'agent', outcome: 'done', cost: 0.9, tokens: 100 })
    r.end(again, 140)
    const resumed = r.item(200)
    r.span(resumed, 'work', 'src', 200, 200, { lap: 1 })
    r.span(resumed, 'move', 'e1', 200, 200)
    r.span(resumed, 'work', 'agent', 200, 230, { lap: 1, by: 'agent' })
    r.span(resumed, 'hold', 'agent', 230, 290, { lap: 1, reason: 'crash' })
    r.span(resumed, 'work', 'agent', 290, 360, { lap: 1, by: 'agent', outcome: 'done', cost: 0.9, tokens: 100 })
    r.end(resumed, 360)
    const run = r.run(graph)
    expect(run.stations.agent).toMatchObject({ arrived: 2, finished: 2, outcomes: { done: 2 }, worked: 240, waited: 0, longestWait: 0, longestLine: 0, held: 0, tokens: 300 })
    expect(run.stations.agent.cost).toBeCloseTo(2.7)
    expect(run.totals).toMatchObject({ started: 2, done: 2, laps: 0, tokens: 300, leadTime: { typical: 150, slow: 160 } })
    // The average of the two: 140 and 100 s of work; the minute after the crash is held, and no line at the shape.
    expect(run.totals.time).toEqual({ working: 120, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 30 })
    // Half way through the first try nothing has been paid and nothing has ended.
    expect(stationsOf(run, graph, 20).agent).toMatchObject({ arrived: 1, finished: 0, outcomes: {}, worked: 20, cost: 0 })
    expect(stationsOf(run, graph, 60).agent).toMatchObject({ arrived: 1, finished: 0, worked: 60, cost: 0.9 })
  })

  it('counts work that was turned away or timed out by the outcome on its wait', () => {
    const graph = graphOf([station('src', { role: 'source' }), station('desk', { workers: 1, holds: 1 })], [link('e1', 'src', 'desk')])
    const r = new Record()
    const away = r.item(0)
    r.span(away, 'work', 'src', 0, 0, { lap: 1 })
    r.span(away, 'move', 'e1', 0, 0)
    r.span(away, 'wait', 'desk', 0, 0, { lap: 1, outcome: 'turnedAway' })
    r.end(away, 0, 'failed', { outcome: 'turnedAway' })
    const late = r.item(0)
    r.span(late, 'work', 'src', 0, 0, { lap: 1 })
    r.span(late, 'move', 'e1', 0, 0)
    r.span(late, 'wait', 'desk', 0, 60, { lap: 1, outcome: 'timedOut' })
    r.end(late, 60, 'failed', { outcome: 'timedOut' })
    const run = r.run(graph)
    expect(run.totals).toMatchObject({ started: 2, failed: 2, done: 0, bottleneck: 'desk' })
    expect(run.stations.desk).toMatchObject({ arrived: 2, finished: 2, outcomes: { turnedAway: 1, timedOut: 1 }, waited: 60, longestLine: 1, worked: 0, busy: 0 })
    expect(measure(run, 'failed', 'desk')).toBe(2)
  })
})

describe('measure, checkRun, compareTotals, summarize', () => {
  const { run } = fiveFates()

  it('names every measure in the words of the design', () => {
    expect(Object.keys(MEASURES)).toEqual(['done', 'failed', 'dropped', 'open', 'leadTime', 'leadTimeSlow', 'waiting', 'line', 'busy', 'cost', 'costPerDone', 'tokens', 'peopleTime', 'touches', 'laps', 'longestWait', 'doneShare', 'escaped'])
    for (const [id, info] of Object.entries(MEASURES)) {
      expect(info.id).toBe(id)
      expect(info.name).toMatch(/^[A-Z][a-z' ]+$/)
      expect(info.name).not.toMatch(/queue|station|link/i)
    }
    expect(MEASURES.done.better).toBe('more')
    expect(Object.values(MEASURES).filter((info) => info.better === 'more').map((info) => info.id)).toEqual(['done', 'doneShare'])
  })

  it('reads one measure of the whole run or of one shape', () => {
    expect(measure(run, 'done')).toBe(2)
    expect(measure(run, 'open')).toBe(1)
    expect(measure(run, 'leadTime')).toBe(20)
    expect(measure(run, 'leadTimeSlow')).toBe(30)
    expect(measure(run, 'waiting')).toBe(5)
    expect(measure(run, 'costPerDone')).toBe(3.5)
    expect(measure(run, 'line')).toBeNull()
    expect(measure(run, 'busy')).toBeNull()
    expect(measure(run, 'waiting', 'desk')).toBe(25)
    expect(measure(run, 'line', 'desk')).toBe(2)
    expect(measure(run, 'busy', 'desk')).toBe(1)
    expect(measure(run, 'done', 'desk')).toBe(4)
    expect(measure(run, 'failed', 'desk')).toBe(1)
    expect(measure(run, 'dropped', 'desk')).toBe(1)
    expect(measure(run, 'cost', 'desk')).toBe(7)
    expect(measure(run, 'costPerDone', 'desk')).toBe(1.75)
    expect(measure(run, 'leadTime', 'desk')).toBeNull()
    expect(measure(run, 'busy', 'src')).toBeNull()
    expect(measure(run, 'cost', 'gone')).toBeNull()
  })

  it('holds the run against what the scenario expects of it', () => {
    const expects: Scenario['expects'] = [
      { measure: 'waiting', at: { node: 'desk' }, is: 'under', value: 20, say: 'Nobody waits at the desk longer than 20 s' },
      { measure: 'done', is: 'over', value: 1 },
      { measure: 'leadTime', is: 'under', value: 30 },
      { measure: 'line', is: 'under', value: 3 },
      { measure: 'busy', at: { node: 'gone' }, is: 'under', value: 0.5 },
    ]
    const checked = checkRun({ ...run, scenario: { ...SCENARIO, expects } })
    expect(checked.map((c) => [c.check.measure, c.value, c.passed])).toEqual([
      ['waiting', 25, false],
      ['done', 2, true],
      ['leadTime', 20, true],
      ['line', null, null],
      ['busy', null, null],
    ])
    expect(checkRun(run)).toEqual([])
  })

  it('says for each measure which of two runs is better, and nothing when it cannot be said', () => {
    const worse: FactoryRun['totals'] = { ...run.totals, done: 1, cost: 9, leadTime: null, costPerDone: 9, open: 1 }
    const rows = compareTotals(run.totals, worse)
    const row = (id: string) => rows.find((r) => r.measure === id)
    expect(rows.map((r) => r.measure)).toEqual(Object.keys(MEASURES))
    expect(row('done')).toEqual({ measure: 'done', a: 2, b: 1, better: true })
    expect(row('cost')).toEqual({ measure: 'cost', a: 7, b: 9, better: true })
    expect(row('leadTime')).toEqual({ measure: 'leadTime', a: 20, b: null, better: null })
    expect(row('open')).toEqual({ measure: 'open', a: 1, b: 1, better: null })
    expect(row('line')).toEqual({ measure: 'line', a: null, b: null, better: null })
    expect(compareTotals(worse, run.totals).find((r) => r.measure === 'cost')?.better).toBe(false)
  })

  it('keeps what a run came to, not how it went', () => {
    const expects: Scenario['expects'] = [{ measure: 'leadTime', is: 'under', value: 7200 }, { measure: 'done', is: 'over', value: 1, say: 'More than one gets done' }]
    const checked = { ...run, scenario: { ...SCENARIO, expects } }
    checked.checks = checkRun(checked)
    const kept = summarize(checked, 'Two reviewers', '2026-11-23T10:00:00.000Z')
    expect(kept).toMatchObject({ name: 'Two reviewers', scenarioId: 's1', scenarioName: 'By hand', keptAt: '2026-11-23T10:00:00.000Z', seed: 7, asDrawn: false, basis: 'basis-1' })
    expect(kept.totals).toEqual(run.totals)
    expect(kept.totals).not.toBe(run.totals)
    expect(kept.stations).toEqual(run.stations)
    expect(kept.checks).toEqual([
      { say: 'Lead time under 2 h', value: 20, passed: true },
      { say: 'More than one gets done', value: 2, passed: true },
    ])
    expect(kept.id).toMatch(/^k_[a-z0-9]+$/)
    expect(summarize(checked, 'Two reviewers', '2026-11-23T10:00:00.000Z').id).toBe(kept.id)
    expect(summarize(checked, 'Two reviewers', '2026-11-23T10:00:01.000Z').id).not.toBe(kept.id)
    expect('spans' in kept).toBe(false)
  })
})

describe('totals: where the time went, and a check at a shape of an inner diagram', () => {
  it('counts each stretch of the time of the done work once: a caller is not working while a call is out', () => {
    // An agent works 100 s in all, spread round two calls to a model that take 10 s each (R8, R9): its span
    // lasts 120 s because it holds its worker while it waits. A unit of a pool is in use all the while.
    const graph = graphOf(
      [station('src', { role: 'source' }), station('agent', { by: 'agent', workers: 1 }), station('pool', { workers: 3 }), station('model', { by: 'system', workers: 1 })],
      [link('e1', 'src', 'agent'), link('u1', 'agent', 'pool', { role: 'uses' }), link('c1', 'agent', 'model', { role: 'call', times: 2 })],
    )
    const r = new Record()
    const work = r.item(0)
    r.span(work, 'work', 'src', 0, 0, { lap: 1 })
    r.span(work, 'move', 'e1', 0, 0)
    r.span(work, 'hold', 'agent', 0, 5, { lap: 1, reason: 'machine' })
    r.span(work, 'work', 'pool', 5, 125, { via: 'u1', cost: 120 })
    r.span(work, 'work', 'agent', 5, 125, { lap: 1, by: 'agent', outcome: 'done', cost: 1 })
    r.end(work, 125)
    for (const born of [40, 80]) {
      const call = r.item(born, { parent: work.id, call: true, kinds: [[born, 'model-call']] })
      r.span(call, 'move', 'c1', born, born)
      r.span(call, 'work', 'model', born, born + 10, { lap: 1, by: 'system', outcome: 'done', cost: 0.5 })
      r.span(call, 'move', 'c1', born + 10, born + 10, { back: true })
      r.end(call, born + 10)
    }
    const run = r.run(graph)
    expect(run.totals.leadTime).toEqual({ typical: 125, slow: 125 })
    // 100 s of the agent, 20 s of the model, 5 s held for a machine: the 125 s it took.
    expect(run.totals.time).toEqual({ working: 120, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 5, held: 0 })
    // What the shapes did is not touched: the agent's worker was taken for 120 s, the model worked 20 s. The
    // 5 s it was held for a unit are a line at the pool, which lends it, and none at the agent (R7).
    expect(run.stations.agent).toMatchObject({ worked: 120, waited: 0, busy: 0.96 })
    expect(run.stations.model).toMatchObject({ arrived: 2, finished: 2, worked: 20 })
    expect(run.stations.pool).toMatchObject({ arrived: 1, finished: 1, worked: 120, cost: 120, waited: 5, longestWait: 5, longestLine: 1 })
  })

  it('says how long a call waited and who answered it, when the caller does not park', () => {
    // A person asks a colleague and waits at the desk: the ask stands 30 s in line and takes the colleague 60 s.
    const graph = graphOf(
      [station('src', { role: 'source' }), station('desk', { by: 'agent', workers: 1 }), station('boss', { by: 'person', workers: 1 })],
      [link('e1', 'src', 'desk'), link('c1', 'desk', 'boss', { role: 'call' })],
    )
    const r = new Record()
    const work = r.item(0)
    r.span(work, 'work', 'src', 0, 0, { lap: 1 })
    r.span(work, 'move', 'e1', 0, 0)
    r.span(work, 'work', 'desk', 0, 200, { lap: 1, by: 'agent', outcome: 'done' })
    r.end(work, 200)
    const ask = r.item(50, { parent: work.id, call: true })
    r.span(ask, 'move', 'c1', 50, 50)
    r.span(ask, 'wait', 'boss', 50, 80, { lap: 1 })
    r.span(ask, 'work', 'boss', 80, 140, { lap: 1, by: 'person', outcome: 'approved' })
    r.span(ask, 'move', 'c1', 140, 140, { back: true })
    r.end(ask, 140, 'done', { outcome: 'approved' })
    const run = r.run(graph)
    // The 30 s in the colleague's line are a wait for a person who was there (Monday, 09:00).
    expect(run.totals.time).toEqual({ working: 110, withPeople: 60, forPeople: 30, closed: 0, inLine: 0, forMachines: 0, held: 0 })
    expect(run.totals.time.working + run.totals.time.withPeople + run.totals.time.forPeople).toBe(run.totals.leadTime?.typical)
    expect(run.totals).toMatchObject({ peopleTime: 60, touches: 1 })
    // The answer on its way back is not a visit to the desk.
    expect(run.stations.desk).toMatchObject({ arrived: 1, finished: 1 })
    expect(run.stations.boss).toMatchObject({ arrived: 1, finished: 1, outcomes: { approved: 1 } })
  })

  it('counts what is left of a hold for an answer, once the answer has come, as time in line', () => {
    // An agent parks on a question (R9). The answer comes after 100 s; its one worker is taken by then, and it
    // waits another 40 s at the front of its own line. The record has one hold for the answer, 140 s long.
    const graph = graphOf(
      [station('src', { role: 'source' }), station('agent', { by: 'agent', workers: 1 }), station('inbox', { role: 'wait' }), station('boss', { by: 'person', workers: 1 })],
      [link('e1', 'src', 'agent'), link('c1', 'agent', 'inbox', { role: 'call', parks: true }), link('e2', 'inbox', 'boss')],
    )
    const r = new Record()
    const work = r.item(0)
    r.span(work, 'work', 'src', 0, 0, { lap: 1 })
    r.span(work, 'move', 'e1', 0, 0)
    r.span(work, 'work', 'agent', 0, 60, { lap: 1, by: 'agent' })
    const ask = r.item(60, { parent: work.id, call: true })
    r.span(ask, 'move', 'c1', 60, 60)
    r.span(work, 'hold', 'agent', 60, 200, { lap: 1, reason: 'answer' })
    r.span(ask, 'wait', 'inbox', 60, 90, { lap: 1 })
    r.span(ask, 'move', 'e2', 90, 90)
    r.span(ask, 'work', 'boss', 90, 160, { lap: 1, by: 'person', outcome: 'approved' })
    r.span(ask, 'move', 'e2', 160, 160, { back: true })
    r.span(ask, 'move', 'c1', 160, 160, { back: true })
    r.end(ask, 160, 'done', { outcome: 'approved' })
    r.span(work, 'work', 'agent', 200, 240, { lap: 1, by: 'agent', outcome: 'done' })
    r.end(work, 240)
    const run = r.run(graph)
    // 100 s of the agent, 70 s of the boss; 30 s in the inbox for the boss, and 40 s in line for its own worker again.
    expect(run.totals.time).toEqual({ working: 100, withPeople: 70, forPeople: 30, closed: 0, inLine: 40, forMachines: 0, held: 0 })
    expect(run.totals.time.working + run.totals.time.withPeople + run.totals.time.forPeople + run.totals.time.inLine).toBe(run.totals.leadTime?.typical)
    // At the shape, a hold for an answer is not a line.
    expect(run.stations.agent).toMatchObject({ arrived: 1, finished: 1, waited: 0, longestLine: 0, worked: 100 })
    expect(run.stations.inbox).toMatchObject({ arrived: 1, finished: 1, waited: 30 })
    expect(run.totals.bottleneck).toBe('inbox')
  })

  it('answers an expectation at a shape of an inner diagram by the shape of that diagram, not by another of the same id', () => {
    // Two shapes open two different diagrams, and each diagram has a shape whose id is x (ids are unique within one diagram only).
    const graph = graphOf(
      [
        station('doorA', { inner: { entries: ['doorA/x'] } }),
        station('doorB', { inner: { entries: ['doorB/x'] } }),
        station('doorA/x', { nodeId: 'x', diagram: 'A', parent: 'doorA' }),
        station('doorB/x', { nodeId: 'x', diagram: 'B', parent: 'doorB', workers: 1 }),
      ],
      [link('e1', 'doorA', 'doorB')],
    )
    const r = new Record()
    for (const born of [0, 10]) {
      const work = r.item(born)
      r.span(work, 'work', 'doorA', born, born + 5, { lap: 1, outcome: 'done' })
      r.span(work, 'work', 'doorA/x', born, born + 5, { lap: 1, outcome: 'done' })
      r.span(work, 'move', 'e1', born + 5, born + 5)
      const waits = born === 0 ? 0 : 500
      r.span(work, 'work', 'doorB', born + 5, born + 505 + waits, { lap: 1, outcome: 'done' })
      if (waits > 0) r.span(work, 'wait', 'doorB/x', born + 5, born + 5 + waits, { lap: 1 })
      r.span(work, 'work', 'doorB/x', born + 5 + waits, born + 505 + waits, { lap: 1, outcome: 'done' })
      r.end(work, born + 505 + waits)
    }
    const expects: Scenario['expects'] = [
      { measure: 'waiting', at: { node: 'x', diagram: 'A' }, is: 'under', value: 5 },
      { measure: 'waiting', at: { node: 'x', diagram: 'B' }, is: 'over', value: 400 },
      { measure: 'waiting', at: { node: 'x', diagram: 'C' }, is: 'under', value: 5 },
      { measure: 'waiting', at: { node: 'x' }, is: 'under', value: 5 },
    ]
    const run = r.run(graph, { scenario: { ...SCENARIO, expects } })
    const said = (checks: FactoryRun['checks']) => checks.map((c) => [c.value, c.passed])
    // As `simulate` calls it: with the graph.
    expect(said(run.checks)).toEqual([[0, true], [500, true], [null, null], [null, null]])
    expect(said(checkRun(run, graph))).toEqual([[0, true], [500, true], [null, null], [null, null]])
    // A record alone cannot say which diagram a shape is in: every inner shape of that id answers, the worst
    // speaks. The same for the run itself and for a copy of it: nothing is remembered from its totals.
    expect(said(checkRun(run))).toEqual([[500, false], [0, false], [500, false], [null, null]])
    expect(said(checkRun({ ...run }))).toEqual([[500, false], [0, false], [500, false], [null, null]])
  })
})

describe('rework that leaves no span, office hours far out, a budget under a change', () => {
  /** A piece of work that review sends back once: a, the queue, review ("again"), a, the queue, review, out. */
  function sentBack(secondPassWaits: number) {
    const graph = graphOf(
      [station('src', { role: 'source' }), station('a', { workers: 1 }), station('queue', { role: 'wait' }), station('rev', { by: 'person', workers: 1 }), station('out')],
      [link('e0', 'src', 'a'), link('e1', 'a', 'queue'), link('e2', 'queue', 'rev'), link('e3', 'rev', 'a', { on: 'again' }), link('e4', 'rev', 'out')],
    )
    const r = new Record()
    const work = r.item(0)
    r.span(work, 'work', 'src', 0, 0, { lap: 1 })
    r.span(work, 'move', 'e0', 0, 0)
    r.span(work, 'work', 'a', 0, 10, { lap: 1, outcome: 'done' })
    r.span(work, 'move', 'e1', 10, 10)
    // The queue hands it straight on (R6): no span there.
    r.span(work, 'move', 'e2', 10, 10)
    r.span(work, 'work', 'rev', 10, 20, { lap: 1, by: 'person', outcome: 'again' })
    r.span(work, 'move', 'e3', 20, 20)
    r.span(work, 'work', 'a', 20, 30, { lap: 2, outcome: 'done' })
    r.span(work, 'move', 'e1', 30, 30)
    if (secondPassWaits > 0) r.span(work, 'wait', 'queue', 30, 30 + secondPassWaits, { lap: 2 })
    const then = 30 + secondPassWaits
    r.span(work, 'move', 'e2', then, then)
    r.span(work, 'work', 'rev', then, then + 10, { lap: 2, by: 'person', outcome: 'ok' })
    r.span(work, 'move', 'e4', then + 10, then + 10)
    r.span(work, 'work', 'out', then + 10, then + 10, { lap: 1, outcome: 'done' })
    r.end(work, then + 10)
    return { graph, run: r.run(graph) }
  }

  it('counts a second visit as rework whether or not the work happened to wait there (R12)', () => {
    const waited = sentBack(5)
    const straight = sentBack(0)
    // Three visits after the first: a, the queue and review, each a second time.
    expect(waited.run.totals.laps).toBe(3)
    expect(straight.run.totals.laps).toBe(3)
    for (const { run } of [waited, straight]) expect(run.stations.queue).toMatchObject({ arrived: 2, finished: 2, outcomes: { done: 2 } })
    // Up to a moment: at 25 only `a` has been come back to; the queue for the second time at 30.
    expect([25, 29.9, 30, 35].map((until) => totalsOf(straight.run, straight.graph, until).laps)).toEqual([1, 1, 3, 3])
    expect([25, 30, 34.9, 35].map((until) => totalsOf(waited.run, waited.graph, until).laps)).toEqual([1, 2, 2, 3])
  })

  it('counts a copy that passes a shape its work has been through before, and no first pass, as the engine counts laps', () => {
    // The work passes the queue, is split at `fork`, and the copy goes back through the queue: one visit after the first.
    const graph = graphOf(
      [station('src', { role: 'source' }), station('queue', { role: 'wait' }), station('fork'), station('end')],
      [link('e1', 'src', 'queue'), link('e2', 'queue', 'fork'), link('e3', 'fork', 'end'), link('e4', 'fork', 'queue')],
    )
    const r = new Record()
    const work = r.item(0)
    r.span(work, 'work', 'src', 0, 0, { lap: 1 })
    r.span(work, 'move', 'e1', 0, 0)
    r.span(work, 'move', 'e2', 0, 0)
    r.span(work, 'work', 'fork', 0, 10, { lap: 1, outcome: 'done' })
    r.span(work, 'move', 'e3', 10, 10)
    r.span(work, 'work', 'end', 10, 12, { lap: 1, outcome: 'done' })
    r.end(work, 12)
    const copy = r.item(10, { parent: work.id })
    r.span(copy, 'move', 'e4', 10, 10)
    r.span(copy, 'move', 'e2', 10, 10)
    r.span(copy, 'work', 'fork', 10, 20, { lap: 2, outcome: 'done' })
    r.end(copy, 20)
    // Another piece of work that only passes the queue once: no rework.
    const other = r.item(30)
    r.span(other, 'work', 'src', 30, 30, { lap: 1 })
    r.span(other, 'move', 'e1', 30, 30)
    r.span(other, 'move', 'e2', 30, 30)
    r.span(other, 'work', 'fork', 30, 40, { lap: 1, outcome: 'done' })
    r.end(other, 40)
    const run = r.run(graph)
    // The copy's second pass of the queue, and its second visit to the fork.
    expect(run.totals.laps).toBe(2)
    expect(run.stations.queue).toMatchObject({ arrived: 3, finished: 3 })
  })

  it('adds office hours up over any length of time without walking it day by day', () => {
    const { graph, run } = fiveFates()
    const week = 5 * 8 * 3600
    // The run starts on a Monday at 9: 800 days are 114 weeks and two working days.
    expect(officeSeconds(run, graph.office, 0, 800 * 86_400)).toBe(114 * week + 2 * 8 * 3600)
    // Day by day and in whole weeks agree where the one takes over from the other.
    for (const days of [372, 373, 374, 380.5, 1000.25]) {
      let byDay = 0
      for (let day = 0; day < days; day += 1) byDay += officeSeconds(run, graph.office, day * 86_400, Math.min(days, day + 1) * 86_400)
      expect(officeSeconds(run, graph.office, 0, days * 86_400)).toBeCloseTo(byDay, 3)
    }
    const began = performance.now()
    const far = officeSeconds(run, graph.office, 0, 1e15)
    expect(performance.now() - began).toBeLessThan(1000)
    expect(far / 1e15).toBeCloseTo(week / (7 * 86_400), 9)
    expect(officeSeconds(run, { from: 9, to: 17, weekends: true }, 3600, 1e15) / 1e15).toBeCloseTo(8 / 24, 9)
    expect(officeSeconds(run, graph.office, 0, Infinity)).toBe(Infinity)
  })

  it('reads a wait of any length at a desk that keeps office hours, at a cost that does not grow with it', () => {
    const graph = graphOf([station('src', { role: 'source' }), station('desk', { by: 'person', workers: 1, hours: 'office' })], [link('e1', 'src', 'desk')])
    const r = new Record()
    const work = r.item(0)
    r.span(work, 'work', 'src', 0, 0, { lap: 1 })
    r.span(work, 'move', 'e1', 0, 0)
    r.span(work, 'wait', 'desk', 0, 1e15, { lap: 1 })
    r.span(work, 'work', 'desk', 1e15, 1e15 + 100, { lap: 1, by: 'person', outcome: 'done' })
    r.end(work, 1e15 + 100)
    const began = performance.now()
    const run = r.run(graph)
    const index = indexTally(run, graph)
    expect(performance.now() - began).toBeLessThan(2000)
    // Every moment of it is waiting for the person, there or away, then 100 s with them.
    const time = run.totals.time
    expect(time).toMatchObject({ working: 0, withPeople: 100, inLine: 0, forMachines: 0, held: 0 })
    expect(time.forPeople).toBeGreaterThan(0)
    expect(time.closed).toBeGreaterThan(0)
    expect(time.forPeople + time.closed).toBe(1e15)
    expect(run.stations.desk).toMatchObject({ waited: 1e15, longestWait: 1e15, longestLine: 1 })
    expect(run.stations.desk.waitedClosed).toBe(time.closed)
    // A week in: 40 of its 168 hours inside the desk's hours.
    expect(stationsOf(run, graph, 7 * 86_400).desk).toMatchObject({ waited: 7 * 86_400, waitedClosed: (168 - 40) * 3600 })
    expect(index?.station('desk', 7 * 86_400)).toMatchObject({ waited: 7 * 86_400, waitedClosed: (168 - 40) * 3600 })
  })

  it('reads the budget a shape holds at a moment, the changes of the scenario counted for as long as each is in force', () => {
    const holder = station('a', { budget: 1000 })
    const graph = graphOf([holder])
    const changes: Scenario['changes'] = [
      { target: { node: 'a' }, set: { budget: 9 }, from: 0, until: 400 },
      { target: { node: 'a' }, set: { workers: 3 }, from: 100 },
      { target: { node: 'b' }, set: { budget: 1 } },
    ]
    const run = new Record().run(graph, { scenario: { ...SCENARIO, changes } })
    const shifts = shiftsOf(holder, run)
    expect(shifts).toHaveLength(2)
    expect([0, 399.9, 400, 1e9].map((time) => budgetAt(holder, shifts, time))).toEqual([9, 9, 1000, 1000])
    expect(changesBudgets(run)).toBe(true)
    // As drawn the changes are left out.
    const drawn = { ...run, asDrawn: true }
    expect(shiftsOf(holder, drawn)).toEqual([])
    expect(changesBudgets(drawn)).toBe(false)
    expect(budgetAt(holder, [], 100)).toBe(1000)
  })
})

describe('indexTally: the totals up to any moment, by search', () => {
  const MOMENTS = [-Infinity, -1, 0, 4.9, 5, 10, 12, 20, 29.9, 30, 34.9, 35, 36, 39, 40, 41, 4000]

  it('tells what the pass tells, at every moment of five pieces of work at one desk', () => {
    const { graph, run } = fiveFates()
    const index = indexTally(run, graph)
    expect(index).not.toBeNull()
    for (const until of MOMENTS) {
      const pass = tallyRun(run, graph, until)
      expect([until, index?.totals(until)]).toEqual([until, pass.totals])
      expect([until, index?.station('desk', until)]).toEqual([until, pass.stations.desk])
      expect([until, index?.station('src', until)]).toEqual([until, pass.stations.src])
    }
    // A shape that takes no part by the graph, and one the record does not know.
    expect(index?.station('note', 20)).toBeUndefined()
    expect(index?.station('nowhere', 20)).toBeUndefined()
  })

  it('has a shape that takes no part by the graph from the moment work comes to it, as the pass has', () => {
    const graph = graphOf([station('src', { role: 'source' }), station('note', { role: 'none', workers: 1 })], [link('e1', 'src', 'note')])
    const r = new Record()
    const work = r.item(10)
    r.span(work, 'work', 'src', 10, 10, { lap: 1 })
    r.span(work, 'move', 'e1', 10, 10)
    r.span(work, 'wait', 'note', 10, 15, { lap: 1 })
    r.span(work, 'work', 'note', 15, 20, { lap: 1, outcome: 'done', cost: 2 })
    r.end(work, 20)
    const run = r.run(graph, { ended: 30 })
    const index = indexTally(run, graph)
    for (const until of [0, 9.9, 10, 12, 15, 17, 20, 25, 30, 99]) expect([until, index?.station('note', until)]).toEqual([until, tallyRun(run, graph, until).stations.note])
    expect(index?.station('note', 9.9)).toBeUndefined()
    expect(index?.station('note', 17)).toEqual({ arrived: 1, finished: 0, outcomes: {}, waited: 5, longestWait: 5, longestLine: 1, worked: 2, busy: 2 / 17, cost: 0, tokens: 0, waitedClosed: 0, held: 0, caught: 0 })
  })

  it('counts the time of work that was done up to the moment it was done, though a copy of it goes on after', () => {
    const graph = graphOf(
      [station('src', { role: 'source' }), station('fork'), station('short'), station('long', { by: 'person' })],
      [link('e1', 'src', 'fork'), link('e2', 'fork', 'short'), link('e3', 'fork', 'long')],
    )
    const r = new Record()
    const work = r.item(0)
    r.span(work, 'work', 'src', 0, 0, { lap: 1 })
    r.span(work, 'move', 'e1', 0, 0)
    r.span(work, 'work', 'fork', 0, 10, { lap: 1, outcome: 'done' })
    r.span(work, 'move', 'e2', 10, 10)
    r.span(work, 'work', 'short', 10, 20, { lap: 1, outcome: 'done' })
    r.end(work, 20)
    const copy = r.item(10, { parent: work.id })
    r.span(copy, 'move', 'e3', 10, 10)
    r.span(copy, 'work', 'long', 10, 100, { lap: 1, by: 'person', outcome: 'done' })
    r.end(copy, 100)
    const run = r.run(graph)
    // Done at 20, and its copy works on until 100. Its 20 s: 10 at the fork, then 10 in which a person had its
    // copy while a system had the work itself, and with people counts first. What the copy does after changes nothing.
    for (const until of [20, 50, 100]) expect([until, totalsOf(run, graph, until).time]).toEqual([until, { working: 10, withPeople: 10, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 }])
    const index = indexTally(run, graph)
    for (const until of [5, 20, 50, 100, 200]) expect([until, index?.totals(until)]).toEqual([until, totalsOf(run, graph, until)])
    // The shapes are told all the same.
    for (const until of [5, 20, 50, 100, 200]) expect([until, index?.station('long', until)]).toEqual([until, tallyRun(run, graph, until).stations.long])
  })

  it('is not made of a record that is not in order of start, or whose visit tells its outcome after it is over', () => {
    const graph = graphOf([station('src', { role: 'source' }), station('desk')], [link('e1', 'src', 'desk')])
    const r = new Record()
    const work = r.item(0)
    r.span(work, 'work', 'src', 0, 0, { lap: 1 })
    r.span(work, 'move', 'e1', 0, 0)
    r.span(work, 'work', 'desk', 0, 10, { lap: 1, outcome: 'done' })
    r.end(work, 10)
    const run = r.run(graph)
    expect(indexTally(run, graph)).not.toBeNull()
    expect(indexTally({ ...run, spans: [run.spans[2], run.spans[0], run.spans[1]].map((span, i) => ({ ...span, id: i, start: 2 - i })) }, graph)).toBeNull()
    // The visit to the source is over at 0 (the hop), and its span says how it ended only at 5.
    expect(indexTally({ ...run, spans: run.spans.map((span, i) => (i === 0 ? { ...span, end: 5, outcome: 'late' } : span)) }, graph)).toBeNull()
  })
})

/* Records the engine makes (docs/design/ai-factory-spec.md, 15.3): relations that hold whatever the draws come to. */

const madeOf = (spec: CaseSpec): FactoryGraph => factory(spec.shapes, spec.connectors, spec.inner)
const aWeek = (over: Parameters<typeof scenario>[0] = {}): Scenario => scenario({ load: 'stream', ...over, clock: { lasts: 7 * DAY, ...over.clock } })
/** The seven parts, in the order in which they count when a piece of work is in several at once. */
const ORDER: Array<keyof TimeSplit> = ['withPeople', 'working', 'forMachines', 'forPeople', 'closed', 'inLine', 'held']
const sumOf = (time: TimeSplit): number => ORDER.reduce((sum, part) => sum + time[part], 0)

/** Every piece of work of a run: when it entered, and when and how it ended (a merged one by the item it became part of). */
function journeys(run: FactoryRun): Array<{ case: number; born: number; ended: number | null; fate: RunItem['fate']; flawed: boolean }> {
  const indexOf = itemIndexer(run)
  return run.items
    .filter((item) => item.parent === null)
    .map((item) => {
      const last = finalItem(run, item, indexOf)
      return { case: item.case, born: item.born, ended: last.ended, fate: last.fate, flawed: last.flawed === true }
    })
}

/**
 * What a run has for the hours of a shape, or for who works there, at a moment (R16): what is drawn, then the
 * scenario's own changes for as long as each is in force, then those of the what-if the run was made with,
 * which hold for the whole run.
 */
function hadAt<K extends 'hours' | 'by'>(run: FactoryRun, shape: Station, key: K, time: number): Station[K] {
  let value = shape[key]
  if (run.asDrawn) return value
  const tried = run.scenario.whatIfs?.find((one) => one.id === run.whatIf?.id)
  for (const change of [...(run.scenario.changes ?? []), ...(tried?.changes ?? []).map(({ target, set }) => ({ target, set, from: undefined, until: undefined }))]) {
    const set = change.set as Partial<Station>
    if ('node' in change.target && change.target.node === shape.nodeId && set[key] !== undefined && time >= (change.from ?? 0) && time < (change.until ?? Infinity)) value = set[key] as Station[K]
  }
  return value
}

/** True when a shape is outside its hours or closed at a moment of a run: from the clock, the office hours and the run's changes. */
function shutAt(run: FactoryRun, graph: FactoryGraph, id: string, time: number): boolean {
  const shape = graph.stations.get(id) as Station
  const hours = hadAt(run, shape, 'hours', time)
  if (hours !== 'office') return hours === 'closed'
  const sinceMonday = run.scenario.clock.day * 24 + run.scenario.clock.hour + time / HOUR
  const weekday = Math.floor(sinceMonday / 24) % 7
  const hour = sinceMonday % 24
  return !((graph.office.weekends || weekday < 5) && hour >= graph.office.from && hour < graph.office.to)
}

/**
 * Where the time of one piece of work went, read the slow way: between every two moments at which anything of
 * it begins or ends, or an hour strikes, what each of its items is doing in the middle, and the first of those
 * in the order. Written from 3.1 and Simulate 11.7, not from measures.ts.
 */
function slowSplit(run: FactoryRun, graph: FactoryGraph, caseId: number, from: number, to: number): TimeSplit {
  // Not a hop, not a unit in use, and not the span of a shape with a diagram inside: what happens inside says where the time goes.
  const spans = run.spans.filter((span) => span.case === caseId && span.kind !== 'move' && span.via === undefined && !(span.kind === 'work' && graph.stations.get(span.at)?.inner !== undefined))
  const callsOf = new Map<number, RunItem[]>()
  const cuts = new Set<number>([from, to])
  for (const item of run.items) {
    if (item.case !== caseId) continue
    cuts.add(item.born)
    if (item.ended !== null) cuts.add(item.ended)
    if (item.call && item.parent !== null) callsOf.set(item.parent, [...(callsOf.get(item.parent) ?? []), item])
  }
  for (const span of spans) cuts.add(span.start).add(span.end)
  for (let hour = Math.ceil(from / HOUR) * HOUR; hour < to; hour += HOUR) cuts.add(hour)
  for (const change of run.scenario.changes ?? []) cuts.add(change.from ?? 0).add(change.until ?? to)
  const moments = [...cuts].filter((time) => time >= from && time <= to).sort((a, b) => a - b)
  const split: TimeSplit = { working: 0, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 }
  for (let i = 0; i + 1 < moments.length; i++) {
    const middle = (moments[i] + moments[i + 1]) / 2
    let first = ORDER.length
    for (const span of spans) {
      if (!(span.start <= middle && middle < span.end)) continue
      const callOut = (callsOf.get(span.item) ?? []).some((call) => call.born <= middle && middle < (call.ended ?? Infinity))
      let part: keyof TimeSplit | null
      if (span.kind === 'work') part = callOut ? null : (span.by ?? graph.stations.get(span.at)?.by) === 'person' ? 'withPeople' : 'working'
      else if (span.kind === 'hold') part = span.reason === 'answer' ? (callOut ? null : 'inLine') : span.reason === 'machine' ? 'forMachines' : span.reason === 'hours' ? 'closed' : 'held'
      else {
        const shape = graph.stations.get(span.at) as Station
        const serving = shape.role === 'wait' && shape.flows.length > 0 ? shape.flows.map((flow) => (graph.links.get(flow) as Link).to) : [span.at]
        // For a person who is there (3.1): one of them is worked by a person and inside its hours.
        const personThere = (id: string): boolean => !shutAt(run, graph, id, middle) && hadAt(run, graph.stations.get(id) as Station, 'by', middle) === 'person'
        part = serving.every((id) => shutAt(run, graph, id, middle)) ? 'closed' : serving.some(personThere) ? 'forPeople' : 'inLine'
      }
      if (part !== null) first = Math.min(first, ORDER.indexOf(part))
    }
    if (first < ORDER.length) split[ORDER[first]] += moments[i + 1] - moments[i]
  }
  return split
}

/** Holds the split of every piece of work of a run that ended (every `step`-th) against the record read the slow way. */
function expectSplitsAsTheSpansSay(run: FactoryRun, graph: FactoryGraph, step = 1): number {
  const times = caseTimes(run, graph)
  let checked = 0
  journeys(run).forEach((one, i) => {
    if (one.ended === null || i % step !== 0) return
    const slow = slowSplit(run, graph, one.case, one.born, one.ended)
    const fast = times.get(one.case) as TimeSplit
    for (const part of ORDER) expect([one.case, part, Math.round(fast[part] * 1e6) / 1e6]).toEqual([one.case, part, Math.round(slow[part] * 1e6) / 1e6])
    checked++
  })
  return checked
}

describe('caseTimes: where the time of each piece of work went', () => {
  const line = madeOf(lineWithReviewer())
  const lineWeek = simulate(line, aWeek())
  const busy = madeOf(busyLine())
  const busyWeek = simulate(busy, aWeek())

  it('13. time adds up: for every case of a week that ended, the seven parts of its time add up to ended - born within a second', () => {
    for (const [graph, run] of [[line, lineWeek], [busy, busyWeek], [madeOf(splitAndJoin()), null], [madeOf(batchWithInbox()), null], [madeOf(doorway()), null]] as const) {
      const made = run ?? simulate(graph, aWeek())
      const times = caseTimes(made, graph)
      const all = journeys(made)
      const ended = all.filter((one) => one.ended !== null)
      expect(ended.length).toBeGreaterThan(40)
      expect(times.size).toBe(all.length)
      for (const one of all) {
        const time = times.get(one.case) as TimeSplit
        for (const part of ORDER) expect(time[part]).toBeGreaterThanOrEqual(0)
        // Open work: up to the end of the record.
        expect(Math.abs(sumOf(time) - ((one.ended ?? made.ended) - one.born))).toBeLessThan(1)
      }
    }
  })

  it('gives every moment to one part, as the spans say: a person in office hours, callers that hold on, a machine', () => {
    expect(expectSplitsAsTheSpansSay(lineWeek, line)).toBeGreaterThan(40)
    expect(expectSplitsAsTheSpansSay(busyWeek, busy, 3)).toBeGreaterThan(20)
  })

  it('gives every moment to one part where lanes run side by side, behind an inbox, and inside a doorway', () => {
    for (const spec of [splitAndJoin(), batchWithInbox(), doorway()]) {
      const graph = madeOf(spec)
      expect(expectSplitsAsTheSpansSay(simulate(graph, aWeek({ clock: { lasts: 2 * DAY } })), graph)).toBeGreaterThan(40)
    }
  })

  it('counts a caller that frees its place while it waits by what its call does, and what is left of its hold as time in line', () => {
    // One agent that parks on a question to an inbox a person serves in office hours (R9): work arrives every five minutes.
    const spec: CaseSpec = {
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task', every: 300, varies: 1 },
        { id: 'agent', by: 'agent', workers: 1, takes: 200, varies: 0.5 },
        { id: 'inbox', role: 'wait', by: 'system' },
        { id: 'boss', by: 'person', workers: 1, takes: 400, varies: 0.5, hours: 'office' },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'agent' },
        { id: 'ask', from: 'agent', to: 'inbox', role: 'call', parks: true },
        { id: 'serve', from: 'inbox', to: 'boss' },
        { id: 'b', from: 'agent', to: 'out' },
      ],
    }
    const graph = madeOf(spec)
    const run = simulate(graph, aWeek({ clock: { lasts: 2 * DAY } }))
    expect(run.spans.filter((span) => span.reason === 'answer').length).toBeGreaterThan(20)
    expect(expectSplitsAsTheSpansSay(run, graph)).toBeGreaterThan(20)
    const time = run.totals.time
    // The question waits for the person (there, and away at night); the caller, parked, waits for its own worker again.
    expect(time.forPeople).toBeGreaterThan(0)
    expect(time.closed).toBeGreaterThan(0)
    expect(time.withPeople).toBeGreaterThan(0)
    expect(time.inLine).toBeGreaterThan(0)
    // With `detail: 'light'` a call leaves no item: the record cannot say when an answer came, and the time still adds up.
    const light = simulate(graph, aWeek({ clock: { lasts: 2 * DAY } }), { detail: 'light' })
    expect(light.items.some((item) => item.call)).toBe(false)
    const times = caseTimes(light, graph)
    const ended = journeys(light).filter((one) => one.ended !== null)
    expect(ended.length).toBeGreaterThan(20)
    for (const one of ended) expect(Math.abs(sumOf(times.get(one.case) as TimeSplit) - ((one.ended as number) - one.born))).toBeLessThan(1)
    expect(light.totals.time.withPeople).toBe(0)
  })

  it('tells waiting for people who are there from waiting while they are away, and both from other lines', () => {
    const time = lineWeek.totals.time
    // One reviewer, office hours, tickets day and night: most of the wait is outside hours, some of it inside.
    expect(time.closed).toBeGreaterThan(time.forPeople)
    expect(time.forPeople).toBeGreaterThan(HOUR)
    expect(time.withPeople).toBeGreaterThan(0)
    expect(time.working).toBeGreaterThan(0)
    expect(time.forMachines).toBe(0)
    expect(time.held).toBe(0)
    // Nobody waits for the reviewer outside hours when the reviewer keeps none.
    const always = simulate(line, aWeek({ changes: [{ target: { node: 'reviewer' }, set: { hours: 'always' } }] }))
    expect(always.totals.time.closed).toBe(0)
    expect(always.stations.reviewer.waitedClosed).toBe(0)
    expect(always.totals.time.forPeople).toBeGreaterThan(0)
    // The busy line also stands in line for agents and is held for a computer.
    expect(busyWeek.totals.time.inLine).toBeGreaterThan(0)
    expect(busyWeek.totals.time.forMachines).toBeGreaterThan(0)
  })

  it('is the one code path: RunTotals.time is the average of the cases that were done, and adds up to their average time', () => {
    for (const [graph, run] of [[line, lineWeek], [busy, busyWeek]] as const) {
      const times = caseTimes(run, graph)
      const done = journeys(run).filter((one) => one.fate === 'done' && one.ended !== null)
      expect(done.length).toBe(run.totals.done)
      for (const part of ORDER) {
        const average = done.reduce((sum, one) => sum + (times.get(one.case) as TimeSplit)[part], 0) / done.length
        expect(run.totals.time[part]).toBeCloseTo(average, 6)
      }
      const lead = done.reduce((sum, one) => sum + ((one.ended as number) - one.born), 0) / done.length
      expect(Math.abs(sumOf(run.totals.time) - lead)).toBeLessThan(1)
      const waiting = run.totals.time.forPeople + run.totals.time.closed + run.totals.time.inLine + run.totals.time.forMachines
      expect(totalMeasure(run.totals, 'waiting')).toBe(waiting)
      expect(measure(run, 'waiting')).toBe(waiting)
      // Asked again of the same record, the same answer and no second pass.
      expect(caseTimes(run, graph)).toBe(times)
    }
  })

  it('follows work that was gathered into a batch: its own time until then, the batch\'s after', () => {
    const spec: CaseSpec = {
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task', every: 600, varies: 0 },
        { id: 'gather', role: 'wait', by: 'system', gathers: 3 },
        { id: 'agent', by: 'agent', workers: 1, takes: 200 },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'gather' },
        { id: 'b', from: 'gather', to: 'agent' },
        { id: 'c', from: 'agent', to: 'out' },
      ],
    }
    const graph = madeOf(spec)
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 4 * HOUR } }))
    const merged = run.items.filter((item) => item.fate === 'merged')
    expect(merged.length).toBeGreaterThan(4)
    const times = caseTimes(run, graph)
    const ended = journeys(run).filter((one) => one.ended !== null)
    expect(ended.length).toBeGreaterThan(6)
    for (const one of ended) expect(Math.abs(sumOf(times.get(one.case) as TimeSplit) - ((one.ended as number) - one.born))).toBeLessThan(1)
    // Each is held until its batch is full, then worked on for 200 s as one: the first of a batch that long, and
    // those gathered into it as long as it, from the moment they are part of it.
    for (const one of ended) expect([one.case, times.get(one.case)]).toEqual([one.case, { working: 200, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: (one.ended as number) - one.born - 200 }])
    expect(ended.some((one) => (one.ended as number) - one.born === 200)).toBe(true)
    expect(ended.some((one) => (one.ended as number) - one.born === 1400)).toBe(true)
    expect(run.totals.time.working).toBeCloseTo(200, 6)
    expect(run.totals.time.held).toBeGreaterThan(400)
    expect(run.stations.gather.held).toBeGreaterThan(0)
    expect(run.stations.gather.waited).toBe(0)
    expect(run.totals.bottleneck).not.toBe('gather')
  })
})

describe('what the totals of a shape count', () => {
  it('sees the line for a machine at the machine: one unit, three who want it', () => {
    const spec: CaseSpec = {
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task' },
        { id: 'agent', by: 'agent', workers: 3, takes: 100 },
        { id: 'computer', by: 'system', workers: 1 },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'agent' },
        { id: 'u', from: 'agent', to: 'computer', role: 'uses' },
        { id: 'b', from: 'agent', to: 'out' },
      ],
    }
    const graph = madeOf(spec)
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 3 }] }))
    expect(run.totals).toMatchObject({ started: 3, done: 3, bottleneck: 'computer' })
    // The second is held 100 s for the unit, the third 200 s: a line at the computer, none at the agent.
    expect(run.stations.computer).toMatchObject({ waited: 300, longestWait: 200, longestLine: 2, waitedClosed: 0, held: 0 })
    expect(run.stations.agent).toMatchObject({ waited: 0, longestWait: 0, longestLine: 0, held: 0 })
    expect(run.totals.time).toEqual({ working: 100, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 100, held: 0 })
    expect(measure(run, 'longestWait', 'computer')).toBe(200)
    expect(measure(run, 'longestWait')).toBe(200)
    // While the third is still held, the record does not yet say which unit it gets: the next of what the agent uses.
    expect(stationsOf(run, graph, 150).computer).toMatchObject({ waited: 100 + 150, longestWait: 150 })
    expect(stationsOf(run, graph, 150).agent.waited).toBe(0)
    const open = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 3 }], clock: { lasts: 150 } }))
    expect(open.stations.computer).toMatchObject({ waited: 100 + 150, longestWait: 150 })
    expect(open.stations.agent.waited).toBe(0)
  })

  it('sees each hold of a visit that uses two things at the shape that lends that unit', () => {
    // An agent uses a computer and a licence, one of each; another shape uses the licence alone, for 150 s.
    const graph = madeOf({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task' },
        { id: 'agent', by: 'agent', workers: 2, takes: 100 },
        { id: 'computer', by: 'system', workers: 1 },
        { id: 'licence', by: 'system', workers: 1 },
        { id: 'out', by: 'system' },
        { id: 'src2', role: 'source', by: 'system', makes: 'task' },
        { id: 'other', by: 'code', workers: 1, takes: 150 },
        { id: 'out2', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'agent' },
        { id: 'u1', from: 'agent', to: 'computer', role: 'uses' },
        { id: 'u2', from: 'agent', to: 'licence', role: 'uses' },
        { id: 'b', from: 'agent', to: 'out' },
        { id: 'a2', from: 'src2', to: 'other' },
        { id: 'u3', from: 'other', to: 'licence', role: 'uses' },
        { id: 'b2', from: 'other', to: 'out2' },
      ],
    })
    const starts: Scenario['starts'] = [
      { at: { node: 'src' }, when: 0, count: 1 },
      { at: { node: 'src2' }, when: 0, count: 1 },
      { at: { node: 'src' }, when: 0, count: 1 },
    ]
    const run = simulate(graph, scenario({ starts }))
    // The first of the agent's has both from 0 to 100. The other shape is held 100 s for the licence, then has it
    // until 250. The agent's second is held 100 s for the computer, then 150 s more for the licence.
    expect(run.stations.computer).toMatchObject({ waited: 100, longestWait: 100, longestLine: 1 })
    expect(run.stations.licence).toMatchObject({ waited: 100 + 150, longestWait: 150, longestLine: 1 })
    expect(run.stations.agent).toMatchObject({ waited: 0, longestLine: 0 })
    expect(run.stations.other).toMatchObject({ waited: 0, longestLine: 0 })
    expect([...caseTimes(run, graph).values()].map((time) => time.forMachines)).toEqual([0, 100, 250])
    expect(run.totals.bottleneck).toBe('licence')
    // At 120 the second hold is 20 s old: by the pass, by the index, and in a record that stops there, where no
    // unit says yet which shape lends it (the next of what the agent uses, after the one it has).
    expect(stationsOf(run, graph, 120)).toMatchObject({ computer: { waited: 100 }, licence: { waited: 120 }, agent: { waited: 0 } })
    expect(indexTally(run, graph)?.station('licence', 120)).toMatchObject({ waited: 120, longestWait: 100 })
    const cut = simulate(graph, scenario({ starts, clock: { lasts: 120 } }))
    expect(cut.stations).toMatchObject({ computer: { waited: 100 }, licence: { waited: 120 }, agent: { waited: 0 } })
  })

  it('counts what a waiting place holds on purpose as held, not as a line: a timer of an hour is no bottleneck', () => {
    const spec: CaseSpec = {
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task' },
        { id: 'timer', role: 'wait', by: 'system', takes: HOUR },
        { id: 'agent', by: 'agent', workers: 1, takes: 100 },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'timer' },
        { id: 'b', from: 'timer', to: 'agent' },
        { id: 'c', from: 'agent', to: 'out' },
      ],
    }
    const graph = madeOf(spec)
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 2 }] }))
    // R6: the time a waiting place holds work on purpose is a hold by a timer; the line behind it is a wait.
    expect(run.spans.filter((span) => span.at === 'timer').map((span) => [span.kind, span.reason, span.end - span.start])).toEqual([
      ['hold', 'timer', HOUR],
      ['hold', 'timer', HOUR],
      ['wait', undefined, 100],
    ])
    // Both are held an hour; then the second stands 100 s in the timer's line for the one agent.
    expect(run.stations.timer).toMatchObject({ held: 2 * HOUR, waited: 100, waitedClosed: 0, longestWait: 100, longestLine: 1 })
    expect(run.totals.bottleneck).toBe('timer')
    expect(run.totals.time).toEqual({ working: 100, withPeople: 0, forPeople: 0, closed: 0, inLine: 50, forMachines: 0, held: HOUR })
    // Half an hour in both have been held 1,800 s and nothing stands in line: by the pass and by the index.
    expect(stationsOf(run, graph, HOUR / 2).timer).toMatchObject({ held: HOUR, waited: 0, longestLine: 0 })
    expect(indexTally(run, graph)?.station('timer', HOUR / 2)).toMatchObject({ held: HOUR, waited: 0, longestLine: 0 })
    expect(totalsOf(run, graph, HOUR / 2).bottleneck).toBeNull()
    // With a second agent nothing stands in line, and the timer, for all its hour, is not where work waits.
    const two = madeOf({ ...spec, shapes: spec.shapes.map((shape) => (shape.id === 'agent' ? { ...shape, workers: 2 } : shape)) })
    const wide = simulate(two, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 2 }] }))
    expect(wide.stations.timer).toMatchObject({ held: 2 * HOUR, waited: 0 })
    expect(wide.totals.bottleneck).toBeNull()
    expect(wide.totals.time).toEqual({ working: 100, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: HOUR })
  })

  it('counts the part of a line that fell while the shape was closed for a while', () => {
    const spec: CaseSpec = {
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task' },
        { id: 'agent', by: 'agent', workers: 1, takes: 100 },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'agent' },
        { id: 'b', from: 'agent', to: 'out' },
      ],
    }
    const graph = madeOf(spec)
    // Three arrive at 0. The agent is closed from 50 to 1,000: the first goes on to its end at 100 (a visit
    // under way ends), the second starts at 1,000, the third at 1,100.
    const closed = scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 3 }], changes: [{ target: { node: 'agent' }, set: { hours: 'closed' }, from: 50, until: 1000 }] })
    const run = simulate(graph, closed)
    expect(run.totals).toMatchObject({ started: 3, done: 3 })
    expect(run.stations.agent).toMatchObject({ waited: 1000 + 1100, waitedClosed: 2 * 950, longestWait: 1100, longestLine: 2, held: 0 })
    // The three took 100, 1,100 and 1,200 s: 100 of work each, 950 while it was closed for two, the rest in line.
    expect(run.totals.time).toEqual({ working: 100, withPeople: 0, forPeople: 0, closed: (2 * 950) / 3, inLine: (50 + 150) / 3, forMachines: 0, held: 0 })
    expect(stationsOf(run, graph, 500).agent).toMatchObject({ waited: 1000, waitedClosed: 900 })
    expect(expectSplitsAsTheSpansSay(run, graph)).toBe(3)
    // As drawn, nothing closes.
    const drawn = simulate(graph, closed, { asDrawn: true })
    expect(drawn.stations.agent).toMatchObject({ waited: 100 + 200, waitedClosed: 0 })
    expect(drawn.totals.time.closed).toBe(0)
  })

  it('reads the hours of a waiting place from the shapes that serve it', () => {
    const graph = madeOf(batchWithInbox())
    const run = simulate(graph, aWeek())
    const inbox = run.stations.inbox
    // The inbox itself is always open; the reviewer who serves it keeps office hours.
    expect(inbox.waited).toBeGreaterThan(0)
    expect(inbox.waitedClosed).toBeGreaterThan(0)
    expect(inbox.waitedClosed).toBeLessThan(inbox.waited)
    expect(run.totals.time.closed).toBeGreaterThan(0)
    expect(run.totals.time.forPeople).toBeGreaterThan(0)
  })

  it('carries over what the engine says was caught, and counts flawed work that ended as done as escaped', () => {
    const graph = madeOf(lineWithReviewer())
    const made = simulate(graph, aWeek({ clock: { lasts: 2 * DAY } }))
    const done = journeys(made).filter((one) => one.fate === 'done')
    expect(done.length).toBeGreaterThan(8)
    // The engine marks flawed work on its item and counts catches by shape (R20: the test after this one reads
    // what it writes). Marked here by hand, so that the numbers are known: every third piece of work that was
    // done, and one that is still open, which has not escaped.
    const flawed = new Set(done.filter((_, i) => i % 3 === 0).map((one) => one.case))
    const open = journeys(made).find((one) => one.ended === null)
    if (open) flawed.add(open.case)
    const run: FactoryRun = {
      ...made,
      items: made.items.map((item) => (flawed.has(item.id) ? { ...item, flawed: true } : item)),
      stations: { ...made.stations, reviewer: { ...made.stations.reviewer, caught: 4 } },
    }
    const escaped = Math.ceil(done.length / 3)
    const tally = tallyRun(run, graph)
    expect(tally.totals.escaped).toBe(escaped)
    expect(tally.stations.reviewer.caught).toBe(4)
    expect(tally.stations.agent.caught).toBe(0)
    expect(indexTally(run, graph)?.totals(run.ended)?.escaped).toBe(escaped)
    expect(indexTally(run, graph)?.station('reviewer', run.ended / 2)?.caught).toBe(4)
    const half = done.filter((one) => flawed.has(one.case) && (one.ended as number) <= run.ended / 2).length
    expect(totalsOf(run, graph, run.ended / 2).escaped).toBe(half)
    expect(indexTally(run, graph)?.totals(run.ended / 2)?.escaped).toBe(half)
    // The three measures, of the run and at a shape.
    run.totals = tally.totals
    run.stations = tally.stations
    expect(measure(run, 'escaped')).toBe(escaped)
    // At a shape: where the journeys of the escaped ended, which is Merged for all of them.
    const expects: Scenario['expects'] = [{ measure: 'escaped', at: { node: 'merged' }, is: 'under', value: 1 }, { measure: 'escaped', at: { node: 'agent' }, is: 'under', value: 1 }]
    const asked: FactoryRun = { ...run, scenario: { ...run.scenario, expects } }
    expect(checkRun(asked, graph).map((one) => [one.value, one.passed])).toEqual([[escaped, false], [0, true]])
    expect(measure(run, 'escaped', 'merged')).toBe(escaped)
    expect(measure(run, 'escaped', 'agent')).toBe(0)
    expect(measure(made, 'escaped', 'merged')).toBe(0)
    // A record in which a journey ends on a hop (the last shape left no span): only the graph says where the
    // connector leads, so an expectation is answered with it, and the record alone says nothing rather than too few.
    const bare: FactoryRun = { ...asked, spans: run.spans.filter((span) => span.at !== 'merged') }
    expect(checkRun(bare, graph).map((one) => one.value)).toEqual([escaped, 0])
    expect(measure(bare, 'escaped', 'merged')).toBeNull()
    expect(checkRun(bare).map((one) => one.value)).toEqual([null, null])
    expect(measure(run, 'doneShare')).toBe(run.totals.done / run.totals.started)
    expect(measure(run, 'doneShare', 'agent')).toBe(run.stations.agent.finished / run.stations.agent.arrived)
    expect(measure(run, 'longestWait', 'reviewer')).toBe(run.stations.reviewer.longestWait)
    expect(measure(run, 'longestWait')).toBe(Math.max(...Object.values(run.stations).map((row) => row.longestWait)))
    expect(made.totals.escaped).toBe(0)
  })

  it('counts flawed work as the engine writes it (R20): what the maker flawed, what the check caught, what escaped', () => {
    // A maker that leaves one visit in five flawed, a check that catches half of what is flawed and sends it back.
    const spec: CaseSpec = {
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task', every: 300, varies: 1 },
        { id: 'maker', by: 'agent', workers: 4, takes: 200, varies: 0.5, flaws: 0.2 },
        { id: 'check', by: 'code', workers: 2, takes: 60, catches: 0.5, outcomes: { passed: 0.9, failed: 0.1 } },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'maker' },
        { id: 'b', from: 'maker', to: 'check' },
        { id: 'c', from: 'check', to: 'out', on: 'passed' },
        { id: 'd', from: 'check', to: 'maker', on: 'failed' },
      ],
    }
    const graph = madeOf(spec)
    const expects: Scenario['expects'] = [
      { measure: 'escaped', is: 'under', value: 5 },
      { measure: 'escaped', at: { node: 'out' }, is: 'under', value: 1000 },
      { measure: 'escaped', at: { node: 'maker' }, is: 'under', value: 1 },
    ]
    const run = simulate(graph, scenario({ load: 'stream', expects, clock: { lasts: 2 * DAY } }))
    const done = journeys(run).filter((one) => one.fate === 'done')
    const escaped = done.filter((one) => one.flawed).length
    expect(done.length).toBeGreaterThan(400)
    expect(run.totals.escaped).toBe(escaped)
    // About a tenth of what is done: a fifth is made flawed and half of that is caught (4.8, test 9).
    expect(escaped / done.length).toBeGreaterThan(0.05)
    expect(escaped / done.length).toBeLessThan(0.2)
    // The engine counts the catches as it makes them; the pass and the index carry its number over.
    const caught = run.stations.check.caught
    expect(caught).toBeGreaterThan(20)
    expect(run.stations.maker.caught).toBe(0)
    expect(tallyRun(run, graph).stations.check.caught).toBe(caught)
    expect(indexTally(run, graph)?.station('check', run.ended)?.caught).toBe(caught)
    // The measure, of the run and at the shape where the journeys of the escaped ended, and an expectation in each.
    expect(measure(run, 'escaped')).toBe(escaped)
    expect(measure(run, 'escaped', 'out')).toBe(escaped)
    expect(measure(run, 'escaped', 'maker')).toBe(0)
    expect(run.checks.map((one) => [one.value, one.passed])).toEqual([[escaped, false], [escaped, true], [0, true]])
    // Up to a moment, by the pass and by the index: those that had escaped by then.
    const half = done.filter((one) => one.flawed && (one.ended as number) <= DAY).length
    expect(half).toBeGreaterThan(0)
    expect(half).toBeLessThan(escaped)
    expect(totalsOf(run, graph, DAY).escaped).toBe(half)
    expect(indexTally(run, graph)?.totals(DAY)?.escaped).toBe(half)
    // With nothing flawed nothing escapes and nothing is caught; one piece of work alone is never flawed.
    const clean = madeOf({ ...spec, shapes: spec.shapes.map((shape) => (shape.id === 'maker' ? { ...shape, flaws: 0 } : shape)) })
    const none = simulate(clean, scenario({ load: 'stream', clock: { lasts: 2 * DAY } }))
    expect([none.totals.escaped, none.stations.check.caught]).toEqual([0, 0])
    const lead = simulate(graph, scenario({ load: 'stream', clock: { lasts: 2 * DAY } }), { part: 'lead' })
    expect([lead.totals.started, lead.totals.escaped]).toEqual([1, 0])
    // What is kept of a run, and a record with no items at all, say nothing of a shape rather than fail.
    expect(measure({ ...run, items: undefined as never, spans: undefined as never }, 'escaped', 'out')).toBeNull()
    expect(measure({ ...run, items: undefined as never, spans: undefined as never }, 'escaped')).toBe(escaped)
  })
})

describe('small factories the engine runs, every number by hand', () => {
  /** The splits of a run, the shortest piece of work first. */
  const splits = (run: FactoryRun, graph: FactoryGraph): TimeSplit[] => [...caseTimes(run, graph).values()].sort((a, b) => sumOf(a) - sumOf(b))

  it('a person in office hours behind an inbox: waiting for a person who is there, and while they are away', () => {
    // Monday 16:00. Three arrive at once; the agent takes 100 s each, three at a time; the reviewer reads
    // 1,800 s, one at a time, from 9 to 17.
    const graph = madeOf({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task' },
        { id: 'agent', by: 'agent', workers: 3, takes: 100 },
        { id: 'inbox', role: 'wait', by: 'system' },
        { id: 'reviewer', by: 'person', workers: 1, takes: 1800, hours: 'office' },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'agent' },
        { id: 'b', from: 'agent', to: 'inbox' },
        { id: 'c', from: 'inbox', to: 'reviewer' },
        { id: 'd', from: 'reviewer', to: 'out' },
      ],
    })
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 3 }], clock: { hour: 16 } }))
    // The first is read at once. The second waits 1,800 s for the reviewer, who is there. The third waits
    // until 17:00 (3,500 s), then sixteen hours while the reviewer is away, and is read at 9.
    expect(splits(run, graph)).toEqual([
      { working: 100, withPeople: 1800, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 },
      { working: 100, withPeople: 1800, forPeople: 1800, closed: 0, inLine: 0, forMachines: 0, held: 0 },
      { working: 100, withPeople: 1800, forPeople: 3500, closed: 16 * HOUR, inLine: 0, forMachines: 0, held: 0 },
    ])
    expect(run.totals.time).toEqual({ working: 100, withPeople: 1800, forPeople: (1800 + 3500) / 3, closed: (16 * HOUR) / 3, inLine: 0, forMachines: 0, held: 0 })
    // The line is seen in the inbox (R6), and the part of it outside the hours of whoever serves it.
    expect(run.stations.inbox).toMatchObject({ waited: 1800 + 3500 + 16 * HOUR, waitedClosed: 16 * HOUR, longestWait: 3500 + 16 * HOUR, longestLine: 2, held: 0 })
    expect(run.stations.reviewer).toMatchObject({ waited: 0, waitedClosed: 0, longestLine: 0 })
    expect(run.totals.bottleneck).toBe('inbox')
    expect(measure(run, 'waiting')).toBe((1800 + 3500 + 16 * HOUR) / 3)
    expect(measure(run, 'longestWait')).toBe(3500 + 16 * HOUR)
    expect(measure(run, 'longestWait', 'inbox')).toBe(3500 + 16 * HOUR)
    expect(measure(run, 'longestWait', 'reviewer')).toBe(0)
    expect(measure(run, 'doneShare')).toBe(1)
    // At 17:00 the third has waited 3,500 s, none of it outside hours; an hour later, an hour of it.
    expect(stationsOf(run, graph, HOUR).inbox).toMatchObject({ waited: 1800 + 3500, waitedClosed: 0 })
    expect(stationsOf(run, graph, 2 * HOUR).inbox).toMatchObject({ waited: 1800 + 3500 + HOUR, waitedClosed: HOUR })
    expect(indexTally(run, graph)?.station('inbox', 2 * HOUR)).toMatchObject({ waited: 1800 + 3500 + HOUR, waitedClosed: HOUR })
  })

  it('an inbox a person and an agent both serve: work waits for people only while the person is there, and in line for the agent while they are away', () => {
    // The person reads 2,000 s, one at a time, from 9 to 17; the agent takes 3,000 s, one at a time, day and
    // night. Whoever is free and inside their hours takes the next from the inbox, the person first.
    const graph = madeOf({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task', every: 2400, varies: 1 },
        { id: 'inbox', role: 'wait', by: 'system' },
        { id: 'person', by: 'person', workers: 1, takes: 2000, varies: 0, hours: 'office' },
        { id: 'bot', by: 'agent', workers: 1, takes: 3000, varies: 0, hours: 'always' },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'inbox' },
        { id: 'toPerson', from: 'inbox', to: 'person' },
        { id: 'toBot', from: 'inbox', to: 'bot' },
        { id: 'p', from: 'person', to: 'out' },
        { id: 'b', from: 'bot', to: 'out' },
      ],
    })
    const split = (over: Partial<TimeSplit>): TimeSplit => ({ working: 0, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0, ...over })
    const splits = (run: FactoryRun): TimeSplit[] => journeys(run).map((one) => caseTimes(run, graph).get(one.case) as TimeSplit)
    const atOnce = (count: number, hour: number, over: Parameters<typeof scenario>[0] = {}): Scenario => scenario({ ...over, starts: [{ at: { node: 'src' }, when: 0, count }], clock: { hour } })
    /** What holds of every such run: the line could always move, so none of it is closed; and the fast reading is the slow one. */
    const held = (run: FactoryRun): void => {
      expect(run.stations.inbox.waitedClosed).toBe(0)
      expect(run.totals.time.closed).toBe(0)
      expect(expectSplitsAsTheSpansSay(run, graph)).toBe(run.totals.done)
    }

    // Monday 20:00, four at once. The person is away all run long: the agent takes one after the other, and the
    // three that wait, wait in line for it.
    const night = simulate(graph, atOnce(4, 20))
    expect(night.ended).toBe(12000)
    expect(splits(night)).toEqual([split({ working: 3000 }), split({ working: 3000, inLine: 3000 }), split({ working: 3000, inLine: 6000 }), split({ working: 3000, inLine: 9000 })])
    expect(night.totals).toMatchObject({ done: 4, peopleTime: 0, touches: 0 })
    expect(night.totals.time).toEqual(split({ working: 3000, inLine: 4500 }))
    expect(night.stations.inbox).toMatchObject({ waited: 18000, longestWait: 9000, longestLine: 3 })
    held(night)

    // Monday 16:00, six at once. The person takes the first and, at 2,000, the third; the agent the second and, at
    // 3,000, the fourth. At 17:00 (3,600) the person goes home: the fifth and the sixth have waited for a person
    // who was there until then, and wait in line for the agent from then on, until 6,000 and until 9,000.
    const evening = simulate(graph, atOnce(6, 16))
    expect(evening.ended).toBe(12000)
    expect(splits(evening)).toEqual([
      split({ withPeople: 2000 }),
      split({ working: 3000 }),
      split({ forPeople: 2000, withPeople: 2000 }),
      split({ forPeople: 3000, working: 3000 }),
      split({ forPeople: 3600, inLine: 2400, working: 3000 }),
      split({ forPeople: 3600, inLine: 5400, working: 3000 }),
    ])
    expect(evening.totals).toMatchObject({ done: 6, peopleTime: 4000, touches: 2 })
    expect(evening.totals.time).toEqual(split({ withPeople: 4000 / 6, working: 2000, forPeople: 12200 / 6, inLine: 1300 }))
    expect(evening.stations.inbox).toMatchObject({ waited: 20000, longestWait: 9000, longestLine: 4 })
    expect(measure(evening, 'waiting')).toBe(12200 / 6 + 1300)
    held(evening)
    // Up to a moment, by the pass and by the index: at 9,500 the first five are done.
    const pass = tallyRun(evening, graph, 9500).totals
    expect(pass.done).toBe(5)
    expect(pass.time).toEqual(split({ withPeople: 800, working: 1800, forPeople: 1720, inLine: 480 }))
    const told = indexTally(evening, graph)?.totals(9500) as FactoryRun['totals']
    for (const part of ORDER) expect(told.time[part]).toBeCloseTo(pass.time[part], 6)

    // Monday 08:00, four at once. The agent takes the first and, at 3,000, the second. The person comes in at
    // 09:00 (3,600) and takes the third, which has waited in line until then; the fourth waits in line until
    // 09:00 and for the person, who is there, from then until 5,600.
    const morning = simulate(graph, atOnce(4, 8))
    expect(morning.ended).toBe(7600)
    expect(splits(morning)).toEqual([
      split({ working: 3000 }),
      split({ inLine: 3000, working: 3000 }),
      split({ inLine: 3600, withPeople: 2000 }),
      split({ inLine: 3600, forPeople: 2000, withPeople: 2000 }),
    ])
    expect(morning.totals.time).toEqual(split({ working: 1500, withPeople: 1000, inLine: 2550, forPeople: 500 }))
    expect(morning.stations.inbox).toMatchObject({ waited: 12200, longestWait: 5600, longestLine: 3 })
    held(morning)

    // Monday 10:00, four at once, and the person is called away from 1,000 to 5,000 (a change of the scenario
    // that closes that shape, R16): the third waits for the person until 1,000 and in line until the agent takes
    // it at 3,000; the fourth for the person until 1,000, in line until the person is back at 5,000.
    const away = simulate(graph, atOnce(4, 10, { changes: [{ target: { node: 'person' }, set: { hours: 'closed' }, from: 1000, until: 5000 }] }))
    expect(away.ended).toBe(7000)
    expect(splits(away)).toEqual([
      split({ withPeople: 2000 }),
      split({ working: 3000 }),
      split({ forPeople: 1000, inLine: 2000, working: 3000 }),
      split({ forPeople: 1000, inLine: 4000, withPeople: 2000 }),
    ])
    held(away)

    // What a what-if makes of it (R16). The person works all hours: at night the work waits for a person who is there.
    const tries = { whatIfs: [{ id: 'all', name: 'The person works all hours', changes: [{ target: { node: 'person' }, set: { hours: 'always' as const } }] }, { id: 'bots', name: 'Two agents', changes: [{ target: { node: 'person' }, set: { by: 'agent' as const } }] }] }
    const allHours = simulate(graph, atOnce(4, 20, tries), { whatIf: 'all' })
    expect(splits(allHours)).toEqual([split({ withPeople: 2000 }), split({ working: 3000 }), split({ forPeople: 2000, withPeople: 2000 }), split({ forPeople: 3000, working: 3000 })])
    held(allHours)
    // An agent in the person's place: nobody waits for people at any hour, and the record is otherwise the evening's.
    const bots = simulate(graph, atOnce(6, 16, tries), { whatIf: 'bots' })
    expect(splits(bots)).toEqual([
      split({ working: 2000 }),
      split({ working: 3000 }),
      split({ inLine: 2000, working: 2000 }),
      split({ inLine: 3000, working: 3000 }),
      split({ inLine: 6000, working: 3000 }),
      split({ inLine: 9000, working: 3000 }),
    ])
    held(bots)

    // Two days of work arriving every forty minutes or so, day and night: every piece of work against the slow
    // reading, the seven parts against its time in the factory, and both kinds of waiting are there.
    const stream = simulate(graph, aWeek({ clock: { lasts: 2 * DAY } }))
    const times = caseTimes(stream, graph)
    const ended = journeys(stream).filter((one) => one.ended !== null)
    expect(ended.length).toBeGreaterThan(40)
    for (const one of ended) expect(Math.abs(sumOf(times.get(one.case) as TimeSplit) - ((one.ended as number) - one.born))).toBeLessThan(1)
    expect(expectSplitsAsTheSpansSay(stream, graph)).toBe(ended.length)
    expect(stream.totals.time.forPeople).toBeGreaterThan(0)
    expect(stream.totals.time.inLine).toBeGreaterThan(0)
    expect(stream.totals.time.closed).toBe(0)
    expect(stream.stations.inbox.waitedClosed).toBe(0)
  })

  it('a caller that frees its place while it waits, and one that keeps its worker', () => {
    // Two lines side by side, each an agent of 100 s (one at a time) that asks a person behind an inbox, who
    // takes 300 s. The first agent parks on the question (R9), the second keeps its worker.
    const graph = madeOf({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task' },
        { id: 'parker', by: 'agent', workers: 1, takes: 100 },
        { id: 'inbox', role: 'wait', by: 'system' },
        { id: 'boss', by: 'person', workers: 1, takes: 300 },
        { id: 'out', by: 'system' },
        { id: 'src2', role: 'source', by: 'system', makes: 'task' },
        { id: 'keeper', by: 'agent', workers: 1, takes: 100 },
        { id: 'inbox2', role: 'wait', by: 'system' },
        { id: 'boss2', by: 'person', workers: 1, takes: 300 },
        { id: 'out2', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'parker' },
        { id: 'ask', from: 'parker', to: 'inbox', role: 'call', parks: true },
        { id: 'serve', from: 'inbox', to: 'boss' },
        { id: 'b', from: 'parker', to: 'out' },
        { id: 'a2', from: 'src2', to: 'keeper' },
        { id: 'ask2', from: 'keeper', to: 'inbox2', role: 'call' },
        { id: 'serve2', from: 'inbox2', to: 'boss2' },
        { id: 'b2', from: 'keeper', to: 'out2' },
      ],
    })
    const run = simulate(
      graph,
      scenario({
        starts: [
          { at: { node: 'src' }, when: 0, count: 2 },
          { at: { node: 'src' }, when: 340, count: 1 },
          { at: { node: 'src2' }, when: 0, count: 2 },
        ],
      }),
    )
    const times = caseTimes(run, graph)
    const told = journeys(run).map((one) => ({ from: run.spans.find((span) => span.case === one.case)?.at, born: one.born, ended: one.ended, ...(times.get(one.case) as TimeSplit) }))
    const parked = told.filter((one) => one.from === 'src').sort((a, b) => (a.ended as number) - (b.ended as number))
    // A: 50 s of work, 300 with the boss, then 40 s in line for its own worker (C has it), 50 of work.
    expect(parked[0]).toEqual({ from: 'src', born: 0, ended: 440, working: 100, withPeople: 300, forPeople: 0, closed: 0, inLine: 40, forMachines: 0, held: 0 })
    // B: 50 s in the agent's line, 50 of work, its question 250 s in the inbox for the boss, 300 with the boss, 50 of work.
    expect(parked[1]).toEqual({ from: 'src', born: 0, ended: 700, working: 100, withPeople: 300, forPeople: 250, closed: 0, inLine: 50, forMachines: 0, held: 0 })
    // C, at 340: 50 of work, its question 260 s in the inbox, 300 with the boss, 50 of work.
    expect(parked[2]).toEqual({ from: 'src', born: 340, ended: 1000, working: 100, withPeople: 300, forPeople: 260, closed: 0, inLine: 0, forMachines: 0, held: 0 })
    const kept = told.filter((one) => one.from === 'src2').sort((a, b) => (a.ended as number) - (b.ended as number))
    // D keeps its worker for 400 s: 100 of its own work round 300 with the boss. E stands in the agent's line meanwhile.
    expect(kept[0]).toEqual({ from: 'src2', born: 0, ended: 400, working: 100, withPeople: 300, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 })
    expect(kept[1]).toEqual({ from: 'src2', born: 0, ended: 800, working: 100, withPeople: 300, forPeople: 0, closed: 0, inLine: 400, forMachines: 0, held: 0 })
    // At the shapes: a hold for an answer is no line at the caller; the line for the boss is seen in the inbox.
    expect(run.stations.parker).toMatchObject({ waited: 50, longestWait: 50, worked: 300, held: 0 })
    expect(run.stations.inbox).toMatchObject({ waited: 250 + 260, longestWait: 260, longestLine: 1, waitedClosed: 0 })
    expect(run.stations.keeper).toMatchObject({ waited: 400, worked: 800 })
    expect(run.stations.inbox2).toMatchObject({ waited: 0 })
    expect(run.totals.bottleneck).toBe('inbox')
    expect(expectSplitsAsTheSpansSay(run, graph)).toBe(5)
  })

  it('a split and a join: where lanes run side by side, with people counts before working, and working before held', () => {
    const graph = madeOf({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task', sends: 'all' },
        { id: 'quick', by: 'person', workers: 1, takes: 100 },
        { id: 'slow', by: 'agent', workers: 1, takes: 300 },
        { id: 'join', by: 'code', joins: true },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'quick' },
        { id: 'b', from: 'src', to: 'slow' },
        { id: 'c', from: 'quick', to: 'join' },
        { id: 'd', from: 'slow', to: 'join' },
        { id: 'e', from: 'join', to: 'out' },
      ],
    })
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 1 }] }))
    expect(run.totals).toMatchObject({ started: 1, done: 1, leadTime: { typical: 300, slow: 300 }, bottleneck: null })
    // 0 to 100 a person has one lane while an agent has the other; 100 to 300 the agent works on while the
    // first lane is held at the join for it. Every moment once: 300 s in all.
    expect(run.totals.time).toEqual({ working: 200, withPeople: 100, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 })
    expect(run.stations.join).toMatchObject({ held: 200, waited: 0, longestWait: 0, longestLine: 0 })
    expect(run.totals.peopleTime).toBe(100)
  })

  it('a unit that takes 10 s to get: the time a visit is held for it is a line at the machine, getting it included', () => {
    const graph = madeOf({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task' },
        { id: 'agent', by: 'agent', workers: 3, takes: 100 },
        { id: 'computer', by: 'system', workers: 1, takes: 10 },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'agent' },
        { id: 'u', from: 'agent', to: 'computer', role: 'uses' },
        { id: 'b', from: 'agent', to: 'out' },
      ],
    })
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 3 }] }))
    // The first is held 10 s (getting the unit), the second 110 + 10, the third 220 + 10: all three at once at first.
    expect(splits(run, graph)).toEqual([
      { working: 100, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 10, held: 0 },
      { working: 100, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 120, held: 0 },
      { working: 100, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 230, held: 0 },
    ])
    expect(run.stations.computer).toMatchObject({ waited: 10 + 120 + 230, longestWait: 230, longestLine: 3, waitedClosed: 0, held: 0 })
    expect(run.stations.agent).toMatchObject({ waited: 0, longestWait: 0, longestLine: 0 })
    expect(run.totals.bottleneck).toBe('computer')
  })
})

describe('the three measures of the first revision, and an expectation in each', () => {
  const graph = madeOf(lineWithReviewer())
  const expects: Scenario['expects'] = [
    { measure: 'longestWait', at: { node: 'reviewer' }, is: 'under', value: DAY },
    { measure: 'longestWait', is: 'under', value: 30 * DAY },
    { measure: 'longestWait', at: { node: 'model' }, is: 'under', value: 60 },
    { measure: 'doneShare', is: 'over', value: 0.9 },
    { measure: 'doneShare', at: { node: 'agent' }, is: 'over', value: 0.5 },
    { measure: 'escaped', is: 'under', value: 1 },
    { measure: 'escaped', at: { node: 'merged' }, is: 'under', value: 1 },
    { measure: 'longestWait', at: { node: 'gone' }, is: 'under', value: 1 },
  ]
  const run = simulate(graph, aWeek({ expects }))

  it('says them of the whole run and of one shape', () => {
    const rows = Object.values(run.stations)
    expect(measure(run, 'longestWait')).toBe(Math.max(...rows.map((row) => row.longestWait)))
    expect(measure(run, 'longestWait', 'reviewer')).toBe(run.stations.reviewer.longestWait)
    expect(run.stations.reviewer.longestWait).toBeGreaterThan(DAY)
    expect(measure(run, 'doneShare')).toBe(run.totals.done / run.totals.started)
    expect(measure(run, 'doneShare')).toBeLessThan(0.5)
    expect(measure(run, 'escaped')).toBe(run.totals.escaped)
    expect(totalMeasure(run.totals, 'longestWait')).toBeNull()
    expect(totalMeasure({ ...run.totals, started: 0, done: 0 }, 'doneShare')).toBeNull()
    const row: StationTotals = { ...run.stations.agent, arrived: 10, finished: 8, outcomes: { done: 5, failed: 2, dropped: 1 } }
    expect(stationMeasure(row, 'doneShare')).toBe(0.5)
    expect(stationMeasure({ ...row, arrived: 0 }, 'doneShare')).toBeNull()
    expect(stationMeasure(row, 'longestWait')).toBe(row.longestWait)
    expect(stationMeasure(row, 'escaped')).toBeNull()
    expect(compareTotals(run.totals, { ...run.totals, escaped: run.totals.escaped + 2 }).find((one) => one.measure === 'escaped')?.better).toBe(true)
  })

  it('answers an expectation in each, at a shape and for the run', () => {
    const answers = checkRun(run, graph).map((one) => [one.check.measure, one.check.at?.node ?? null, one.value, one.passed])
    expect(answers).toEqual([
      ['longestWait', 'reviewer', run.stations.reviewer.longestWait, false],
      ['longestWait', null, measure(run, 'longestWait'), true],
      ['longestWait', 'model', run.stations.model.longestWait, true],
      ['doneShare', null, run.totals.done / run.totals.started, false],
      ['doneShare', 'agent', run.stations.agent.finished / run.stations.agent.arrived, true],
      ['escaped', null, 0, true],
      ['escaped', 'merged', 0, true],
      ['longestWait', 'gone', null, null],
    ])
    // The engine's own checks are these.
    expect(run.checks.map((one) => [one.value, one.passed])).toEqual(answers.map(([, , value, passed]) => [value, passed]))
    expect(summarize(run, 'Kept', '2026-11-23T10:00:00.000Z').checks.map((one) => one.say)).toEqual([
      'Longest wait under 24 h',
      'Longest wait under 30 days',
      'Longest wait under 60 s',
      'Share that was done over 90%',
      'Share that was done over 50%',
      'Escaped under 1',
      'Escaped under 1',
      'Longest wait under 1 s',
    ])
  })

  it('answers for every copy of a shape that several doorways share by the worst', () => {
    const doors = madeOf(doorway())
    const made = simulate(doors, aWeek({ expects: [{ measure: 'longestWait', at: { node: 'build', diagram: 'in' }, is: 'under', value: 1 }, { measure: 'doneShare', at: { node: 'test', diagram: 'in' }, is: 'over', value: 0 }] }))
    const copies = Object.keys(made.stations).filter((id) => id.endsWith('/build'))
    expect(copies.length).toBe(2)
    const answers = checkRun(made, doors).map((one) => one.value)
    const tests = Object.keys(made.stations).filter((id) => id.endsWith('/test'))
    expect(tests.length).toBe(2)
    expect(answers).toEqual([Math.max(...copies.map((id) => made.stations[id].longestWait)), Math.min(...tests.map((id) => stationMeasure(made.stations[id], 'doneShare') as number))])
  })
})

describe('a run made with a what-if, and the index against the pass on records the engine makes', () => {
  it('counts the changes of the what-if a run was made with after the scenario\'s own (R16)', () => {
    const graph = madeOf(lineWithReviewer())
    const reviewer = graph.stations.get('reviewer') as Station
    const tried = aWeek({
      changes: [{ target: { node: 'reviewer' }, set: { workers: 2 }, from: DAY }],
      whatIfs: [{ id: 'w1', name: 'Reviewers all hours', changes: [{ target: { node: 'reviewer' }, set: { workers: 3, hours: 'always' }, from: 5, until: 6 }] }],
    })
    const plain = simulate(graph, tried)
    expect(shiftsOf(reviewer, plain)).toEqual([{ from: DAY, until: Infinity, workers: 2, hours: undefined, budget: undefined }])
    const run: FactoryRun = { ...plain, whatIf: { id: 'w1', name: 'Reviewers all hours' } }
    // A what-if's change holds for the whole run: its `from` and `until` are not read.
    expect(shiftsOf(reviewer, run)).toEqual([
      { from: DAY, until: Infinity, workers: 2, hours: undefined, budget: undefined },
      { from: 0, until: Infinity, workers: 3, hours: 'always', budget: undefined },
    ])
    expect(shiftsOf(reviewer, { ...run, asDrawn: true })).toEqual([])
    expect(shiftsOf(reviewer, { ...run, whatIf: { id: 'gone', name: '?' } })).toHaveLength(1)
    // Read with it, the reviewer's line is never outside hours, and how busy it was is of three, day and night.
    const read = tallyRun(run, graph)
    expect(read.stations.reviewer.waitedClosed).toBe(0)
    expect(read.totals.time.closed).toBe(0)
    expect(read.stations.reviewer.busy).toBeCloseTo(plain.stations.reviewer.worked / (3 * plain.ended), 9)
  })

  it('reads whose line it is from who works there in the run: a what-if that makes the reviewer an agent, and one that puts people at the agents\' desk (R16)', () => {
    const graph = madeOf(lineWithReviewer())
    const twoDays = { clock: { lasts: 2 * DAY } }
    // The reviewer is an agent for the whole run. Chance belongs to the piece of work (4.4): the record is the same but for who did the work.
    const plan = aWeek({ ...twoDays, whatIfs: [{ id: 'w', name: 'An agent reviews', changes: [{ target: { node: 'reviewer' }, set: { by: 'agent' } }] }] })
    const drawn = simulate(graph, plan)
    const tried = simulate(graph, plan, { whatIf: 'w' })
    expect(shiftsOf(graph.stations.get('reviewer') as Station, tried)).toEqual([{ from: 0, until: Infinity, by: 'agent' }])
    expect(drawn.totals.time.forPeople).toBeGreaterThan(HOUR)
    expect(drawn.totals.time.withPeople).toBeGreaterThan(0)
    expect(tried.totals.done).toBe(drawn.totals.done)
    // Nobody is a person in that run: no time with people, and none waiting for them. What stood in line for the reviewer inside its hours is in line.
    expect(tried.totals).toMatchObject({ peopleTime: 0, touches: 0 })
    expect(tried.totals.time).toMatchObject({ withPeople: 0, forPeople: 0 })
    expect(tried.totals.time.inLine).toBeCloseTo(drawn.totals.time.inLine + drawn.totals.time.forPeople, 6)
    expect(tried.totals.time.working).toBeCloseTo(drawn.totals.time.working + drawn.totals.time.withPeople, 6)
    // The reviewer keeps its office hours whoever it is, and its line is as long.
    expect(tried.totals.time.closed).toBeCloseTo(drawn.totals.time.closed, 6)
    expect(tried.stations.reviewer).toMatchObject({ waited: drawn.stations.reviewer.waited, waitedClosed: drawn.stations.reviewer.waitedClosed })
    expect(expectSplitsAsTheSpansSay(tried, graph)).toBeGreaterThan(20)
    for (const one of journeys(tried)) expect(Math.abs(sumOf(caseTimes(tried, graph).get(one.case) as TimeSplit) - ((one.ended ?? tried.ended) - one.born))).toBeLessThan(1)
    // As drawn, such a run reads as the drawing has it.
    expect(simulate(graph, plan, { whatIf: 'w', asDrawn: true }).totals.time.forPeople).toBeCloseTo(drawn.totals.time.forPeople, 6)

    // The other way round: one at a time at the agents' desk (the scenario's own change), and people there in the what-if.
    const other = aWeek({ ...twoDays, changes: [{ target: { node: 'agent' }, set: { workers: 1 } }], whatIfs: [{ id: 'p', name: 'People write the code', changes: [{ target: { node: 'agent' }, set: { by: 'person' } }] }] })
    const one = simulate(graph, other)
    const people = simulate(graph, other, { whatIf: 'p' })
    expect(one.totals.time.inLine).toBeGreaterThan(60)
    expect(people.stations.agent.waited).toBe(one.stations.agent.waited)
    // The line at that desk is a line for people now; the reviewer's is as it was.
    expect(people.totals.time.inLine).toBe(0)
    expect(people.totals.time.forPeople).toBeCloseTo(one.totals.time.forPeople + one.totals.time.inLine, 6)
    expect(people.totals.time.closed).toBeCloseTo(one.totals.time.closed, 6)
    expect(people.totals.peopleTime).toBeGreaterThan(one.totals.peopleTime)
    expect(expectSplitsAsTheSpansSay(people, graph)).toBeGreaterThan(20)
    // The index tells the same average as the pass.
    const half = people.ended / 2
    const told = indexTally(people, graph)?.totals(half) as FactoryRun['totals']
    for (const part of ORDER) expect(told.time[part]).toBeCloseTo(tallyRun(people, graph, half).totals.time[part], 6)
  })

  it('cuts a wait where a change of who works there begins and ends, at a desk and in the waiting place it serves: every number by hand', () => {
    // Three at once at a desk that takes 100 s, one at a time: A works 0 to 100, B waits 100 s, C waits 200 s.
    // People work there from 50 to 150 (a change of the scenario): the engine says who did each visit as it begins.
    const shapes = (inbox: boolean): CaseSpec => ({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task' },
        ...(inbox ? [{ id: 'inbox', role: 'wait' as const, by: 'system' as const }] : []),
        { id: 'desk', by: 'agent', workers: 1, takes: 100, varies: 0 },
        { id: 'out', by: 'system' },
      ],
      connectors: [...(inbox ? [{ id: 'a', from: 'src', to: 'inbox' }, { id: 'serve', from: 'inbox', to: 'desk' }] : [{ id: 'a', from: 'src', to: 'desk' }]), { id: 'b', from: 'desk', to: 'out' }],
    })
    const split = (over: Partial<TimeSplit>): TimeSplit => ({ working: 0, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0, ...over })
    for (const inbox of [false, true]) {
      const graph = madeOf(shapes(inbox))
      const plan = scenario({
        starts: [{ at: { node: 'src' }, when: 0, count: 3 }],
        changes: [{ target: { node: 'desk' }, set: { by: 'person' }, from: 50, until: 150 }],
        whatIfs: [{ id: 'w', name: 'People at the desk', changes: [{ target: { node: 'desk' }, set: { by: 'person' } }] }],
      })
      const run = simulate(graph, plan)
      const line = inbox ? 'inbox' : 'desk'
      expect(run.stations[line]).toMatchObject({ waited: 300, longestWait: 200, longestLine: 2, waitedClosed: 0 })
      const splits = (made: FactoryRun): TimeSplit[] => journeys(made).map((one) => caseTimes(made, graph).get(one.case) as TimeSplit)
      expect(splits(run)).toEqual([
        split({ working: 100 }),
        split({ inLine: 50, forPeople: 50, withPeople: 100 }),
        split({ inLine: 100, forPeople: 100, working: 100 }),
      ])
      expect(run.totals.time).toEqual(split({ working: 200 / 3, withPeople: 100 / 3, forPeople: 50, inLine: 50 }))
      expect(run.totals).toMatchObject({ done: 3, peopleTime: 100, touches: 1 })
      // As drawn nobody is a person there; with the what-if, which comes after the scenario's own change and holds for the whole run, everybody is.
      expect(splits(simulate(graph, plan, { asDrawn: true }))).toEqual([split({ working: 100 }), split({ inLine: 100, working: 100 }), split({ inLine: 200, working: 100 })])
      expect(splits(simulate(graph, plan, { whatIf: 'w' }))).toEqual([split({ withPeople: 100 }), split({ forPeople: 100, withPeople: 100 }), split({ forPeople: 200, withPeople: 100 })])
      // Up to a moment, by the pass and by the index: at 120 only A is done.
      expect(tallyRun(run, graph, 120).totals.time).toEqual(split({ working: 100 }))
      expect(indexTally(run, graph)?.totals(250)?.time).toEqual(split({ working: 50, withPeople: 50, forPeople: 25, inLine: 25 }))
    }
  })

  it('says null for how busy a shape was that a change gives no limit for all the time asked about (3.2, correction b)', () => {
    const graph = madeOf(lineWithReviewer())
    const noLimit = [{ target: { node: 'reviewer' }, set: { workers: 0 } }]
    const base = aWeek({ clock: { lasts: 2 * DAY }, whatIfs: [{ id: 'w', name: 'No limit at the reviewer', changes: noLimit }] })
    const drawn = simulate(graph, base)
    expect(drawn.stations.reviewer.busy).toBeGreaterThan(0)
    for (const run of [simulate(graph, base, { whatIf: 'w' }), simulate(graph, { ...base, changes: noLimit })]) {
      expect(run.stations.reviewer.worked).toBeGreaterThan(0)
      expect(run.stations.reviewer.busy).toBeNull()
      expect(measure(run, 'busy', 'reviewer')).toBeNull()
      // The shapes no change names keep their number.
      expect(run.stations.model.busy).toBeGreaterThan(0)
      const index = indexTally(run, graph)
      for (const until of [0, HOUR, DAY, run.ended]) {
        expect(tallyRun(run, graph, until).stations.reviewer.busy).toBeNull()
        expect(index?.station('reviewer', until)?.busy).toBeNull()
      }
    }
    // No limit for the first day only: null while that is all there was, a share of what it could do since once there is a limit.
    const firstDay = simulate(graph, { ...base, changes: [{ target: { node: 'reviewer' }, set: { workers: 0 }, until: DAY }] })
    expect(tallyRun(firstDay, graph, DAY / 2).stations.reviewer.busy).toBeNull()
    expect(indexTally(firstDay, graph)?.station('reviewer', DAY)?.busy).toBeNull()
    expect(firstDay.stations.reviewer.busy).toBeGreaterThan(0)
    // A limit from the second day on, at a shape drawn with none: the same.
    const later = simulate(graph, { ...base, changes: [{ target: { node: 'merged' }, set: { workers: 2 }, from: DAY }] })
    expect(drawn.stations.merged.busy).toBeNull()
    expect(tallyRun(later, graph, DAY).stations.merged.busy).toBeNull()
    expect(later.stations.merged.busy).not.toBeNull()
  })

  it('counts what a span still under way carries when the record ends: the calls already answered of a visit that is open', () => {
    // A visit of 600 s that asks a model three times, at 150, 306 and 462 (6 s, $0.03 and 4,000 tokens each); the run stops at 400.
    const graph = factory(
      [
        { id: 'src', role: 'source', by: 'system', makes: 'task', every: 1000, varies: 0 },
        { id: 'agent', by: 'agent', workers: 1, takes: 600, varies: 0, cost: 0.9, tokens: 60_000 },
        { id: 'model', by: 'system', workers: 8, takes: 6, varies: 0, cost: 0.03, tokens: 4000 },
        { id: 'out', by: 'system' },
      ],
      [
        { id: 'a', from: 'src', to: 'agent' },
        { id: 'ask', from: 'agent', to: 'model', role: 'call', times: 3 },
        { id: 'b', from: 'agent', to: 'out' },
      ],
    )
    const plan = scenario({ load: 'stream', clock: { lasts: 400 } })
    // With every call an item of its own, the two answers that are in are spans that ended: counted as they end.
    const full = simulate(graph, plan)
    expect(full.totals.cost).toBeCloseTo(0.06, 9)
    expect(full.totals.tokens).toBe(8000)
    expect(full.stations.model.cost).toBeCloseTo(0.06, 9)
    expect(tallyRun(full, graph, 200).totals.tokens).toBe(4000)
    // With `detail: 'light'` a call leaves no item: what it cost is the visit's, and the visit is still open. The
    // record as it says so on the span that is under way (the engine's half; set here as it is to write it).
    const light = simulate(graph, plan, { detail: 'light' })
    const open = light.spans.find((span) => span.kind === 'work' && span.at === 'agent') as RunSpan
    expect(light.items[open.item].ended).toBeNull()
    const told: FactoryRun = { ...light, spans: light.spans.map((span) => (span === open ? { ...span, cost: 0.06, tokens: 8000 } : span)) }
    const read = tallyRun(told, graph)
    expect(read.totals).toMatchObject({ cost: 0.06, tokens: 8000, open: full.totals.open, costPerDone: null })
    expect(read.stations.agent).toMatchObject({ cost: 0.06, tokens: 8000, finished: 0 })
    // It counts when the record ends, not before: nothing says when each answer came. The index tells the same.
    const index = indexTally(told, graph)
    for (const [until, cost, tokens] of [[399, 0, 0], [400, 0.06, 8000], [4000, 0.06, 8000]]) {
      expect(tallyRun(told, graph, until).totals).toMatchObject({ cost, tokens })
      expect(tallyRun(told, graph, until).stations.agent).toMatchObject({ cost, tokens })
      expect(index?.totals(until)).toMatchObject({ cost, tokens })
      expect(index?.station('agent', until)).toMatchObject({ cost, tokens })
    }
    // A span that has ended and one under way that carries nothing count as they always did.
    expect(tallyRun(light, graph).totals.cost).toBeLessThanOrEqual(0.06)
    expect(tallyRun(full, graph).totals).toEqual(full.totals)
  })

  it('tells from the index what the pass tells, at twenty moments of a week', () => {
    const near = (a: number | null, b: number | null): void => {
      if (a === null || b === null) expect(a).toBe(b)
      else expect(Math.abs(a - b)).toBeLessThanOrEqual(1e-6 * Math.max(1, Math.abs(b)))
    }
    for (const spec of [lineWithReviewer(), splitAndJoin(), batchWithInbox(), doorway()]) {
      const graph = madeOf(spec)
      const run = simulate(graph, aWeek())
      const index = indexTally(run, graph)
      expect(index).not.toBeNull()
      for (let i = 1; i <= 20; i++) {
        const until = (run.ended * i) / 20 + (i % 2 === 0 ? 0 : 137.5)
        const pass = tallyRun(run, graph, until)
        const totals = index?.totals(until) as FactoryRun['totals']
        expect({ ...totals, time: null, cost: null, peopleTime: null, costPerDone: null }).toEqual({ ...pass.totals, time: null, cost: null, peopleTime: null, costPerDone: null })
        for (const part of ORDER) near(totals.time[part], pass.totals.time[part])
        near(totals.cost, pass.totals.cost)
        near(totals.peopleTime, pass.totals.peopleTime)
        near(totals.costPerDone, pass.totals.costPerDone)
        for (const [id, row] of Object.entries(pass.stations)) {
          const told = index?.station(id, until) as StationTotals
          expect([id, told.arrived, told.finished, told.outcomes, told.longestLine, told.caught]).toEqual([id, row.arrived, row.finished, row.outcomes, row.longestLine, row.caught])
          for (const key of ['waited', 'waitedClosed', 'held', 'longestWait', 'worked', 'cost', 'tokens', 'busy'] as const) near(told[key], row[key])
        }
      }
    }
  })
})
