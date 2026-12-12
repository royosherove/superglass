import { describe, expect, it } from 'vitest'
import type { FactoryRun, RunItem, RunSpan } from '../../model/types'
import { readFactory, readRun, simulate, startSimulation } from '../engine'
import type { FactoryGraph } from '../engine'
import { busyLine, ticketToPr, toldTicketSteps } from '../engine/testcases'
import { DAY, factoryDoc, HOUR, scenario } from '../engine/testkit'
import { outcomeWords } from '../words'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import { problemsOf } from './problems'
import type { Problem } from './problems'
import { findRow, traceOf } from './trace'
import { workOf } from './work'

/* What went wrong in a run, on real runs of the engine (docs/design/ai-factory-observe.md, 6.4 "Problems"). */

interface Made {
  graph: FactoryGraph
  run: FactoryRun
}

function make(spec: { shapes: ShapeSpec[]; connectors: ConnectorSpec[] }, how: Parameters<typeof scenario>[0] = {}, inner?: Parameters<typeof factoryDoc>[2]): Made {
  const graph = readFactory(factoryDoc(spec.shapes, spec.connectors, inner))
  return { graph, run: simulate(graph, scenario(how)) }
}

const day = (hours = 8) => ({ load: 'stream' as const, clock: { lasts: hours * HOUR } })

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

/** A record written by hand, for what a real run seldom does: two things in one instant, a stay that ends badly by itself. */
function record(items: Array<Partial<RunItem> & { id: number }>, spans: Array<Omit<RunSpan, 'id' | 'case'>>, ended: number): FactoryRun {
  const whole: RunItem[] = items.map((item) => ({ case: item.id, parent: null, call: false, kinds: [[0, 'task']], born: 0, ended, fate: 'done', into: null, outcome: 'done', count: 1, cost: 0, tokens: 0, ...item }))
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
    ended,
    stopped: 'finished',
    items: whole,
    spans: spans.map((span, id) => ({ id, case: whole[span.item].case, ...span })),
    marks: [],
    totals: { started: 0, done: 0, failed: 0, dropped: 0, open: 0, leadTime: null, time: { working: 0, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 }, escaped: 0, cost: 0, tokens: 0, costPerDone: null, peopleTime: 0, touches: 0, laps: 0, bottleneck: null },
    stations: {},
    checks: [],
  }
}

const inOrder = (problems: readonly Problem[]): boolean => problems.every((problem, index) => index === 0 || problems[index - 1].time <= problem.time)
const at = (problems: readonly Problem[], station: string): Problem[] => problems.filter((problem) => problem.station === station)

describe('problemsOf: visits and calls that ended badly', () => {
  const { run, graph } = make(failing(), day(1))
  const reader = readRun(run, graph)
  const all = problemsOf(run, graph)

  it('names every visit that failed, in order of time, as many as the shapes count', () => {
    expect(all.length).toBeGreaterThan(5)
    expect(inOrder(all)).toBe(true)
    expect(at(all, 'ci')).toHaveLength(run.stations.ci.outcomes.failed)
    expect(at(all, 'tool')).toHaveLength(run.stations.tool.outcomes.denied)
    expect(at(all, 'agent')).toHaveLength(run.stations.agent.outcomes.denied)
    expect(at(all, 'out')).toEqual([])
    expect(at(all, 'src')).toEqual([])
    for (const problem of all) {
      expect(problem.tone).toBe('bad')
      expect(problem.say).toBe(problem.station === 'ci' ? 'failed' : 'denied')
      expect(problem.row).not.toBeNull()
    }
    // A mark of the run is the only problem that names no piece of work: there is none here.
    expect(run.marks).toEqual([])
    expect(all.every((problem) => problem.case >= 0)).toBe(true)
  })

  it('the visit that failed is a row of that piece of work, found with findRow, and it begins where the problem says', () => {
    const failed = run.items.filter((item) => item.parent === null && item.fate === 'failed' && item.outcome === 'failed')
    expect(failed.length).toBeGreaterThan(1)
    for (const item of failed) {
      const own = problemsOf(run, graph, item.id)
      expect(own).toHaveLength(1)
      expect(own[0]).toMatchObject({ case: item.id, station: 'ci', tone: 'bad', say: 'failed', row: `v${item.id}:ci:1` })
      const row = findRow(traceOf(run, graph, reader, item.id), own[0].row as string)
      expect(row).not.toBeNull()
      expect(row?.station).toBe('ci')
      expect(row?.outcome).toBe('failed')
      expect(row?.start).toBe(own[0].time)
      // Where the visit begins: in line at the build when it had to wait, not where the work began.
      const first = run.spans.find((span) => span.item === item.id && span.at === 'ci')
      expect(own[0].time).toBe(first?.start)
    }
    expect(failed.some((item) => run.spans.some((span) => span.item === item.id && span.at === 'ci' && span.kind === 'wait'))).toBe(true)
  })

  it('a call that ended badly is a problem, and so is the visit it ended: the visit first, then the call under it', () => {
    const denied = run.items.filter((item) => item.parent === null && item.fate === 'failed' && item.outcome === 'denied')
    expect(denied.length).toBeGreaterThan(1)
    for (const item of denied) {
      const own = problemsOf(run, graph, item.id)
      const call = run.items.find((other) => other.parent === item.id && other.call)
      expect(own.map((problem) => [problem.station, problem.say, problem.row])).toEqual([
        ['agent', 'denied', `v${item.id}:agent:1`],
        ['tool', 'denied', `v${call?.id}:tool:1`],
      ])
      expect(own[0].time).toBeLessThan(own[1].time)
      const trace = traceOf(run, graph, reader, item.id)
      const rows = own.map((problem) => findRow(trace, problem.row as string))
      expect(rows.map((row) => row?.call)).toEqual([false, true])
      expect(rows.map((row) => row?.start)).toEqual(own.map((problem) => problem.time))
    }
  })

  it('for one piece of work: its own, and for all work: every one of them', () => {
    const byCase = run.items.filter((item) => item.parent === null).flatMap((item) => problemsOf(run, graph, item.id))
    const key = (problem: Problem): string => `${problem.time}|${problem.row}`
    expect(byCase.map(key).sort()).toEqual(all.map(key).sort())
    const done = run.items.find((item) => item.parent === null && item.fate === 'done')
    expect(problemsOf(run, graph, done?.id)).toEqual([])
    expect(problemsOf(run, graph, 987654)).toEqual([])
  })
})

describe('problemsOf: warnings, waits that ended early, work that went round', () => {
  it('an outcome with a warning tone is a warning', () => {
    const { run, graph } = make(busyLine(), day())
    const all = problemsOf(run, graph)
    expect(inOrder(all)).toBe(true)
    const changed = (run.stations.reviewer.outcomes.changed ?? 0) + (run.stations.reviewerAgent.outcomes.changed ?? 0)
    expect(changed).toBeGreaterThan(0)
    expect(all.filter((problem) => problem.tone === 'warn')).toHaveLength(changed)
    expect(all.filter((problem) => problem.tone === 'warn').every((problem) => problem.say === outcomeWords('changed'))).toBe(true)
    expect(at(all, 'ci').filter((problem) => problem.tone === 'bad')).toHaveLength(run.stations.ci.outcomes.failed)
    // A visit that is still under way when the run stops has not gone wrong.
    expect(run.totals.open).toBeGreaterThan(0)
    for (const problem of all) expect(problem.time).toBeLessThanOrEqual(run.ended)
  })

  it('a wait that ended early: timed out at a desk, turned away from a full waiting place', () => {
    const { run, graph } = make(
      {
        shapes: [
          { id: 'src', role: 'source', by: 'system', makes: 'task', every: 20 },
          { id: 'room', role: 'wait', by: 'system', holds: 2 },
          { id: 'desk', by: 'person', workers: 1, takes: 100, patience: 30 },
          { id: 'out', by: 'system' },
        ],
        connectors: [
          { id: 'e1', from: 'src', to: 'room' },
          { id: 'e2', from: 'room', to: 'desk' },
          { id: 'e3', from: 'desk', to: 'out' },
        ],
      },
      day(1),
    )
    const all = problemsOf(run, graph)
    const said = new Set(all.map((problem) => problem.say))
    expect(run.stations.room.outcomes.turnedAway).toBeGreaterThan(0)
    expect(said.has('turned away')).toBe(true)
    expect(all.filter((problem) => problem.say === 'turned away')).toHaveLength(run.stations.room.outcomes.turnedAway)
    expect(all.filter((problem) => problem.say === 'timed out')).toHaveLength((run.stations.room.outcomes.timedOut ?? 0) + (run.stations.desk.outcomes.timedOut ?? 0))
    const reader = readRun(run, graph)
    for (const problem of all.slice(0, 12)) {
      expect(problem.tone).toBe('bad')
      const row = findRow(traceOf(run, graph, reader, problem.case), problem.row as string)
      expect(row?.station).toBe(problem.station)
      expect(row?.start).toBe(problem.time)
      expect(row?.worked).toBe(0)
    }
  })

  it('work that goes round until it gives up: one problem, in the words the engine marked it with', () => {
    const { run, graph } = make({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task' },
        { id: 'a', by: 'agent', takes: 10, label: 'Fixer' },
        { id: 'b', by: 'code', takes: 5, label: 'Checker' },
      ],
      connectors: [
        { id: 'e1', from: 'src', to: 'a' },
        { id: 'e2', from: 'a', to: 'b' },
        { id: 'e3', from: 'b', to: 'a' },
      ],
    })
    expect(run.items[0].fate).toBe('failed')
    expect(run.items[0].outcome).toBe('gaveUp')
    expect(run.marks.map((mark) => mark.kind)).toEqual(['problem'])
    const all = problemsOf(run, graph)
    expect(all).toHaveLength(1)
    expect(all[0]).toEqual({ time: run.marks[0].time, case: 0, row: 'v0:a:4', station: 'a', tone: 'bad', say: run.marks[0].say })
    expect(all[0].say).toContain('Fixer')
    const row = findRow(traceOf(run, graph, readRun(run, graph), 0), 'v0:a:4')
    expect(row?.outcome).toBe('gaveUp')
    expect(row?.lap).toBe(4)
    expect(problemsOf(run, graph, 0)).toEqual(all)
  })

  it('a red build that is fixed is still a problem of that piece of work', () => {
    const spec = ticketToPr()
    const graph = readFactory(factoryDoc(spec.shapes, spec.connectors))
    const run = simulate(graph, scenario({ steps: toldTicketSteps }))
    expect(run.items[0].fate).toBe('done')
    const all = problemsOf(run, graph)
    expect(all.map((problem) => [problem.station, problem.say, problem.row, problem.tone])).toEqual([['ci', 'failed', 'v0:ci:1', 'bad']])
  })
})

describe('problemsOf: the marks of a run', () => {
  it('a crash is a warning at the moment it happened, on the row of the visit that crashed', () => {
    const { run, graph } = make({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task' },
        { id: 'a', by: 'agent', takes: 100, fails: 1, resumes: true, label: 'Coding agent' },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'e1', from: 'src', to: 'a' },
        { id: 'e2', from: 'a', to: 'out' },
      ],
    })
    const crashes = run.marks.filter((mark) => mark.kind === 'crash')
    expect(crashes.length).toBeGreaterThan(0)
    const all = problemsOf(run, graph)
    expect(all).toHaveLength(crashes.length)
    all.forEach((problem, index) => {
      const mark = crashes[index]
      const item = run.items[mark.item as number]
      expect(problem).toEqual({ time: mark.time, case: item.case, row: `v${item.id}:a:1`, station: 'a', tone: 'warn', say: mark.say })
      expect(problem.say).toContain('Coding agent crashed')
    })
    const first = all[0]
    const row = findRow(traceOf(run, graph, readRun(run, graph), first.case), first.row as string)
    expect(row?.station).toBe('a')
    expect(row?.start).toBeLessThanOrEqual(first.time)
    expect(row?.end).toBeGreaterThanOrEqual(first.time)
    expect(problemsOf(run, graph, first.case)).toEqual(all.filter((problem) => problem.case === first.case))
  })

  it('the levels of a budget are warnings with no row; work turned away after it is spent went wrong', () => {
    // A task a minute for a quarter of an hour, the first after a minute. Each arrival is listed, so that no rule
    // about when a source sends moves them (the specification's 4.3, R3): the first task has ended before the
    // budget reaches its first level.
    const { run, graph } = make({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task', every: 60 },
        { id: 'a', by: 'agent', takes: 30, cost: 1, budget: 2.5, label: 'Agent' },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'e1', from: 'src', to: 'a' },
        { id: 'e2', from: 'a', to: 'out' },
      ],
    }, { starts: Array.from({ length: 14 }, (_unused, k) => ({ at: { node: 'src' }, when: 60 * (k + 1) })), clock: { lasts: 0.25 * HOUR } })
    const budget = run.marks.filter((mark) => mark.kind === 'budget')
    expect(budget).toHaveLength(3)
    const all = problemsOf(run, graph)
    expect(inOrder(all)).toBe(true)
    const levels = all.filter((problem) => problem.row === null)
    expect(levels.map((problem) => problem.say)).toEqual(budget.map((mark) => mark.say))
    for (const level of levels) expect(level).toMatchObject({ case: -1, station: 'a', tone: 'warn' })
    const over = all.filter((problem) => problem.say === 'over budget')
    expect(over.length).toBeGreaterThan(0)
    expect(over).toHaveLength(Object.values(run.stations).reduce((total, station) => total + (station.outcomes.overBudget ?? 0), 0))
    expect(over.every((problem) => problem.tone === 'bad' && problem.row !== null)).toBe(true)
    // With one piece of work in hand: its own, and of the marks that name none those that fell while it was in
    // the factory. Next problem never leaves the life of the work in hand for a mark that has no row.
    const entered = run.items.filter((item) => item.parent === null && item.ended !== null)
    let listed = 0
    for (const item of entered) {
      const one = problemsOf(run, graph, item.id)
      const during = levels.filter((level) => level.time >= item.born && level.time <= (item.ended as number))
      expect(one.filter((problem) => problem.row === null)).toEqual(during)
      expect(one.filter((problem) => problem.row !== null)).toEqual(over.filter((problem) => problem.case === item.id))
      expect(inOrder(one)).toBe(true)
      for (const problem of one) {
        expect(problem.time).toBeGreaterThanOrEqual(item.born)
        expect(problem.time).toBeLessThanOrEqual(item.ended as number)
      }
      listed += during.length
    }
    // Every level was reached while some piece of work was in the factory, and work that ended before the first has none.
    expect(listed).toBeGreaterThanOrEqual(levels.length)
    const early = entered.find((item) => (item.ended as number) < budget[0].time)
    expect(early).toBeDefined()
    expect(problemsOf(run, graph, early?.id)).toEqual([])
    const late = entered.find((item) => item.born > budget[2].time)
    expect(late).toBeDefined()
    expect(problemsOf(run, graph, late?.id).filter((problem) => problem.row === null)).toEqual([])
  })

  it('a change a scenario makes is no problem', () => {
    const { run, graph } = make(
      {
        shapes: [
          { id: 'src', role: 'source', by: 'system', makes: 'task', every: 60 },
          { id: 'a', by: 'agent', workers: 2, takes: 30 },
        ],
        connectors: [{ id: 'e1', from: 'src', to: 'a' }],
      },
      { ...day(0.25), changes: [{ target: { node: 'a' }, set: { workers: 4 }, from: 300 }] },
    )
    expect(run.marks.map((mark) => mark.kind)).toEqual(['change'])
    expect(problemsOf(run, graph)).toEqual([])
  })
})

describe('problemsOf: inside a shape, nothing wrong, a run that is still growing', () => {
  it('what goes wrong in a diagram inside a shape is one problem: the visit inside, not also the stay that ended with it', () => {
    const { run, graph } = make(
      { shapes: [{ id: 'src', role: 'source', by: 'system', makes: 'request' }, { id: 'door', by: 'agent', workers: 1, inside: 'inner', label: 'Chief of staff' }, { id: 'out', by: 'system' }], connectors: [{ id: 'e1', from: 'src', to: 'door' }, { id: 'e2', from: 'door', to: 'out' }] },
      {},
      { inner: { shapes: [{ id: 'loop', by: 'agent', takes: 40 }, { id: 'guard', by: 'code', takes: 2, outcomes: { denied: 1 } }], connectors: [{ id: 'ie', from: 'loop', to: 'guard' }] } },
    )
    expect(run.items[0].fate).toBe('failed')
    const all = problemsOf(run, graph)
    // The stay ended denied as well (the shapes count it), because the visit inside did: one failure, one problem.
    expect(run.stations.door.outcomes.denied).toBe(1)
    expect(all.map((problem) => [problem.station, problem.say, problem.row, problem.time])).toEqual([['door/guard', 'denied', 'v0:door/guard:1', 40]])
    const trace = traceOf(run, graph, readRun(run, graph), 0)
    expect(all.map((problem) => findRow(trace, problem.row as string)?.type)).toEqual(['visit'])
    expect(problemsOf(run, graph, 0)).toEqual(all)
  })

  it('a day of failures inside a shape: as many problems as visits that failed inside, one for each piece of work that failed', () => {
    const { run, graph } = make(
      { shapes: [{ id: 'src', role: 'source', by: 'system', makes: 'request', every: 120 }, { id: 'door', by: 'agent', workers: 2, inside: 'inner' }, { id: 'out', by: 'system' }], connectors: [{ id: 'e1', from: 'src', to: 'door' }, { id: 'e2', from: 'door', to: 'out' }] },
      day(1),
      { inner: { shapes: [{ id: 'loop', by: 'agent', takes: 40 }, { id: 'guard', by: 'code', takes: 2, outcomes: { allowed: 0.5, denied: 0.5 } }], connectors: [{ id: 'ie', from: 'loop', to: 'guard' }] } },
    )
    const all = problemsOf(run, graph)
    expect(run.totals.failed).toBeGreaterThan(3)
    expect(all).toHaveLength(run.totals.failed)
    expect(all.every((problem) => problem.station === 'door/guard' && problem.say === 'denied')).toBe(true)
    expect(at(all, 'door/guard')).toHaveLength(run.stations['door/guard'].outcomes.denied)
    for (const item of run.items.filter((one) => one.parent === null && one.fate === 'failed')) expect(problemsOf(run, graph, item.id)).toHaveLength(1)
  })

  it('a stay that ended badly with nothing inside it that says so is a problem itself', () => {
    const graph = readFactory(
      factoryDoc(
        [{ id: 'src', role: 'source', by: 'system', makes: 'request' }, { id: 'door', by: 'agent', workers: 1, inside: 'inner' }, { id: 'out', by: 'system' }],
        [{ id: 'e1', from: 'src', to: 'door' }, { id: 'e2', from: 'door', to: 'out' }],
        { inner: { shapes: [{ id: 'loop', by: 'agent', takes: 40 }, { id: 'guard', by: 'code', takes: 2 }], connectors: [{ id: 'ie', from: 'loop', to: 'guard' }] } },
      ),
    )
    expect(graph.stations.get('door')?.inner).toBeDefined()
    const stay = (door: string, guard: string): FactoryRun =>
      record(
        [{ id: 0, fate: 'failed', outcome: door }],
        [
          { item: 0, kind: 'work', at: 'src', start: 0, end: 0, lap: 1 },
          { item: 0, kind: 'move', at: 'e1', start: 0, end: 0 },
          { item: 0, kind: 'work', at: 'door', start: 0, end: 42, lap: 1, outcome: door },
          { item: 0, kind: 'work', at: 'door/loop', start: 0, end: 40, lap: 1, outcome: 'done' },
          { item: 0, kind: 'move', at: 'door/ie', start: 40, end: 40 },
          { item: 0, kind: 'work', at: 'door/guard', start: 40, end: 42, lap: 1, outcome: guard },
        ],
        42,
      )
    // The stay timed out and everything inside it was done: the stay is what went wrong.
    expect(problemsOf(stay('timedOut', 'done'), graph)).toEqual([{ time: 0, case: 0, row: 'd0:door:1', station: 'door', tone: 'bad', say: 'timed out' }])
    // Another word inside: two things went wrong, the stay first.
    expect(problemsOf(stay('timedOut', 'denied'), graph).map((problem) => [problem.station, problem.say])).toEqual([['door', 'timed out'], ['door/guard', 'denied']])
    // The same word inside: the visit inside says it.
    expect(problemsOf(stay('denied', 'denied'), graph)).toEqual([{ time: 40, case: 0, row: 'v0:door/guard:1', station: 'door/guard', tone: 'bad', say: 'denied' }])
  })

  it('a run where nothing went wrong, and a run nothing entered, have none', () => {
    const clean = make({ shapes: [{ id: 'src', role: 'source', by: 'system' }, { id: 'step', by: 'code', takes: 5, outcomes: { passed: 1 } }], connectors: [{ id: 'e1', from: 'src', to: 'step' }] })
    expect(clean.run.totals.done).toBe(1)
    expect(problemsOf(clean.run, clean.graph)).toEqual([])
    expect(problemsOf(clean.run, clean.graph, 0)).toEqual([])
    // A tour tells the drawing and sends nothing (the specification's 2.3): a run nothing entered.
    const quiet = make({ shapes: [{ id: 'src', role: 'source', by: 'system', every: 0 }, { id: 'step', by: 'code' }], connectors: [{ id: 'e1', from: 'src', to: 'step' }] }, { steps: [{ id: 't1', hops: [], say: 'This is the line.' }] })
    expect(quiet.run.items).toHaveLength(0)
    expect(problemsOf(quiet.run, quiet.graph)).toEqual([])
  })

  it('reads a record that is still being worked out: what has gone wrong so far, then all of it', () => {
    const spec = failing()
    const graph = readFactory(factoryDoc(spec.shapes, spec.connectors))
    const growing = startSimulation(graph, scenario(day(1)))
    growing.advance(0.5 * HOUR)
    const early = problemsOf(growing.run, graph)
    expect(early.length).toBeGreaterThan(0)
    expect(inOrder(early)).toBe(true)
    growing.advance(Infinity)
    const whole = problemsOf(growing.run, graph)
    expect(whole).toEqual(problemsOf(simulate(graph, scenario(day(1))), graph))
    expect(whole.length).toBeGreaterThan(early.length)
    // What had gone wrong by then is still there, as it was (a visit that began before then and failed after
    // it stands among them now: a problem is at the moment its row begins).
    for (const problem of early) expect(whole).toContainEqual(problem)
  })
})

describe('problemsOf: work that was gathered into a batch', () => {
  /** A check that asks for changes half the time (a warning, and the work goes on), three gathered into a release, a person who rejects half of them. */
  const { run, graph } = make(
    {
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'task', every: 50 },
        { id: 'check', by: 'code', takes: 5, outcomes: { done: 0.5, changed: 0.5 } },
        { id: 'batch', by: 'code', gathers: 3, takes: 20, makes: 'release' },
        { id: 'gate', by: 'person', takes: 10, outcomes: { approved: 0.5, rejected: 0.5 } },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'e0', from: 'src', to: 'check' },
        { id: 'e1', from: 'check', to: 'batch' },
        { id: 'e2', from: 'batch', to: 'gate' },
        { id: 'e3', from: 'gate', to: 'out', on: 'approved' },
      ],
    },
    day(1),
  )
  const reader = readRun(run, graph)
  const all = problemsOf(run, graph)
  const gathered = run.items.filter((item) => item.parent === null && item.fate === 'merged' && item.into !== null)

  it('ended as the batch did, so what went wrong for the batch after it joined is among its problems', () => {
    expect(gathered.length).toBeGreaterThan(10)
    let rejected = 0
    let carriersWarned = 0
    for (const item of gathered) {
      const carrier = run.items[item.into as number]
      const joinedAt = item.ended as number
      const own = problemsOf(run, graph, item.id)
      expect(inOrder(own)).toBe(true)
      // Its own warning at the check, when it had one; never the one of the piece of work that carried the batch.
      expect(own.filter((problem) => problem.station === 'check')).toEqual(all.filter((problem) => problem.case === item.id && problem.station === 'check'))
      if (all.some((problem) => problem.case === carrier.id && problem.station === 'check')) carriersWarned++
      const theirs = own.filter((problem) => problem.case !== item.id)
      for (const problem of theirs) {
        expect(problem.case).toBe(carrier.id)
        expect(problem.time).toBeGreaterThanOrEqual(joinedAt)
      }
      if (carrier.fate === 'failed') {
        rejected++
        // The visit that failed, as the batch's own list has it: its row is in the trace of the piece of work that carried the batch.
        expect(theirs).toEqual([{ time: expect.any(Number), case: carrier.id, row: `v${carrier.id}:gate:1`, station: 'gate', tone: 'bad', say: 'rejected' }])
        expect(theirs).toEqual(problemsOf(run, graph, carrier.id).filter((problem) => problem.station === 'gate'))
        const shown = findRow(traceOf(run, graph, reader, carrier.id), theirs[0].row as string)
        expect(shown?.station).toBe('gate')
        expect(shown?.outcome).toBe('rejected')
        expect(shown?.start).toBe(theirs[0].time)
      } else expect(theirs).toEqual([])
    }
    expect(rejected).toBeGreaterThan(2)
    expect(carriersWarned).toBeGreaterThan(2)
  })

  it('every piece of work the list shows as failed has a problem with a row where it ended', () => {
    const doc = factoryDoc([], [])
    const failed = workOf(run, graph, doc).filter((row) => row.fate === 'failed')
    expect(failed.some((row) => run.items[row.case].fate === 'merged')).toBe(true)
    for (const row of failed) {
      const own = problemsOf(run, graph, row.case)
      expect(own.some((problem) => problem.row !== null && problem.station === row.endedAt && problem.tone === 'bad')).toBe(true)
    }
  })

  it('for all work a failure of the batch is one problem, of the piece of work that carried it', () => {
    expect(at(all, 'gate')).toHaveLength(run.stations.gate.outcomes.rejected)
    for (const problem of at(all, 'gate')) expect(run.items[problem.case].fate).toBe('failed')
    expect(all.every((problem) => problem.case >= 0 && run.items[problem.case].parent === null)).toBe(true)
  })

  it('a batch that fails where it was gathered: the visit was under way as the work joined, and its problem is at that moment', () => {
    const made = make(
      {
        shapes: [
          { id: 'src', role: 'source', by: 'system', makes: 'task', every: 50 },
          { id: 'batch', by: 'code', gathers: 3, takes: 20, outcomes: { done: 0.5, failed: 0.5 } },
          { id: 'out', by: 'system' },
        ],
        connectors: [
          { id: 'e1', from: 'src', to: 'batch' },
          { id: 'e2', from: 'batch', to: 'out', on: 'done' },
        ],
      },
      day(0.5),
    )
    const failedCarriers = made.run.items.filter((item) => item.parent === null && item.fate === 'failed')
    expect(failedCarriers.length).toBeGreaterThan(1)
    for (const carrier of failedCarriers) {
      const own = problemsOf(made.run, made.graph, carrier.id)
      expect(own).toHaveLength(1)
      const members = made.run.items.filter((item) => item.into === carrier.id)
      expect(members).toHaveLength(2)
      for (const member of members) {
        const theirs = problemsOf(made.run, made.graph, member.id)
        // The same row as the carrier's; the carrier had been held there since it came, the member since it joined.
        expect(theirs).toEqual([{ ...own[0], time: member.ended }])
        expect(own[0].row).toBe(`v${carrier.id}:batch:1`)
        expect(own[0].time).toBeLessThan(member.ended as number)
        expect(theirs[0].time).toBeGreaterThanOrEqual(member.born)
      }
    }
  })

  it('what went wrong for the carrier before the joining is no problem of the gathered work, also when it all happens in one instant', () => {
    const tie = readFactory(
      factoryDoc(
        [{ id: 'src', role: 'source', by: 'system', makes: 'task' }, { id: 'check', by: 'code' }, { id: 'batch', by: 'code', gathers: 2, takes: 20 }, { id: 'out', by: 'system' }],
        [{ id: 'e1', from: 'src', to: 'check' }, { id: 'e2', from: 'check', to: 'batch' }, { id: 'e3', from: 'batch', to: 'out' }],
      ),
    )
    // Two tasks enter together, pass a check that takes no time and are gathered at once; the batch then fails.
    const both = record(
      [{ id: 0, fate: 'failed', outcome: 'failed', ended: 20 }, { id: 1, fate: 'merged', into: 0, ended: 0 }],
      [
        { item: 0, kind: 'work', at: 'src', start: 0, end: 0, lap: 1 },
        { item: 0, kind: 'move', at: 'e1', start: 0, end: 0 },
        { item: 0, kind: 'work', at: 'check', start: 0, end: 0, lap: 1, outcome: 'changed' },
        { item: 0, kind: 'move', at: 'e2', start: 0, end: 0 },
        { item: 1, kind: 'work', at: 'src', start: 0, end: 0, lap: 1 },
        { item: 1, kind: 'move', at: 'e1', start: 0, end: 0 },
        { item: 1, kind: 'work', at: 'check', start: 0, end: 0, lap: 1, outcome: 'done' },
        { item: 1, kind: 'move', at: 'e2', start: 0, end: 0 },
        { item: 0, kind: 'work', at: 'batch', start: 0, end: 20, lap: 1, outcome: 'failed' },
      ],
      20,
    )
    expect(problemsOf(both, tie, 0).map((problem) => [problem.station, problem.say, problem.case])).toEqual([['check', outcomeWords('changed'), 0], ['batch', 'failed', 0]])
    expect(problemsOf(both, tie, 1)).toEqual([{ time: 0, case: 0, row: 'v0:batch:1', station: 'batch', tone: 'bad', say: 'failed' }])
    expect(problemsOf(both, tie).map((problem) => problem.station)).toEqual(['check', 'batch'])
  })
})

describe('problemsOf is one pass', () => {
  it('reads a working week of a busy line quickly, for all work and for one piece of work', () => {
    const spec = busyLine()
    const graph = readFactory(factoryDoc(spec.shapes, spec.connectors))
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 5 * DAY } }))
    const median = (read: () => number): [number, number] => {
      read() // once to warm up
      const times: number[] = []
      let count = 0
      for (let i = 0; i < 7; i++) {
        const started = performance.now()
        count = read()
        times.push(performance.now() - started)
      }
      times.sort((a, b) => a - b)
      return [times[3], count]
    }
    const [all, problems] = median(() => problemsOf(run, graph).length)
    const last = run.items.filter((item) => item.parent === null).pop() as RunItem
    const [one] = median(() => problemsOf(run, graph, last.id).length)
    const [first] = median(() => problemsOf(run, graph, 0).length)
    console.info(`problemsOf, a working week of busyLine: ${run.spans.length} spans, ${problems} problems: all work ${all.toFixed(2)} ms; the first piece of work ${first.toFixed(2)} ms, the last ${one.toFixed(2)} ms (medians of 7)`)
    expect(problems).toBeGreaterThan(100)
    // Loose bounds: many others share this machine. A click and a selection, not every frame.
    expect(all).toBeLessThan(400)
    expect(first).toBeLessThan(400)
  })
})
