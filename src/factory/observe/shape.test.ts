import { describe, expect, it } from 'vitest'
import type { ArchDocument, FactoryRun } from '../../model/types'
import { readFactory, readRun, simulate, startSimulation } from '../engine'
import type { FactoryGraph } from '../engine'
import { busyLine, emails, lanes, ticketToPr, toldTicketSteps } from '../engine/testcases'
import { DAY, factoryDoc, HOUR, scenario } from '../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import { tookOf, visitsAt } from './shape'
import type { ShapeVisit } from './shape'
import { findRow, rowIdOf, traceOf } from './trace'

/* Every visit to one shape, on real runs of the engine's own cases (docs/design/ai-factory-observe.md, 3.5 c and 6.4). */

interface Made {
  doc: ArchDocument
  graph: FactoryGraph
  run: FactoryRun
}

function make(spec: { shapes: ShapeSpec[]; connectors: ConnectorSpec[] }, how: Parameters<typeof scenario>[0] = {}, inner?: Parameters<typeof factoryDoc>[2]): Made {
  const doc = factoryDoc(spec.shapes, spec.connectors, inner)
  const graph = readFactory(doc)
  return { doc, graph, run: simulate(graph, scenario(how)) }
}

const day = { load: 'stream' as const, clock: { lasts: 8 * HOUR } }

/** How the visits that ended ended, by outcome: what `run.stations[id].outcomes` counts. */
function ended(visits: readonly ShapeVisit[]): Record<string, number> {
  const outcomes: Record<string, number> = {}
  for (const visit of visits) if (visit.outcome !== 'open' && visit.outcome !== 'joined') outcomes[visit.outcome] = (outcomes[visit.outcome] ?? 0) + 1
  return outcomes
}

const sum = (visits: readonly ShapeVisit[], of: (visit: ShapeVisit) => number): number => visits.reduce((total, visit) => total + of(visit), 0)

describe('visitsAt against what the run came to at each shape', () => {
  const runs: Array<[string, Made]> = [
    ['a working day of a busy line', make(busyLine(), day)],
    ['a day of emails', make(emails(), day)],
    ['a day of pull requests split three ways and joined', make(lanes(), day)],
    ['one ticket, told step by step', make(ticketToPr(), { steps: toldTicketSteps })],
    [
      'a day of work that fails, through a waiting place',
      make(
        {
          shapes: [
            { id: 'src', role: 'source', by: 'system', makes: 'task', every: 100, varies: 1 },
            { id: 'room', role: 'wait', by: 'system', holds: 3 },
            { id: 'agent', by: 'agent', workers: 1, takes: 100, varies: 0.5, patience: 400 },
            { id: 'tool', by: 'system', takes: 10, outcomes: { done: 0.5, denied: 0.5 } },
            { id: 'ci', by: 'code', workers: 1, takes: 150, outcomes: { passed: 0.5, failed: 0.5 } },
            { id: 'out', by: 'system' },
          ],
          connectors: [
            { id: 'e0', from: 'src', to: 'room' },
            { id: 'e1', from: 'room', to: 'agent' },
            { id: 'c1', from: 'agent', to: 'tool', role: 'call', carries: 'tool-call' },
            { id: 'e2', from: 'agent', to: 'ci' },
            { id: 'e3', from: 'ci', to: 'out', on: 'passed' },
          ],
        },
        day,
      ),
    ],
    [
      'a day of requests through an agent with a diagram inside',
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
        day,
        {
          inner: {
            shapes: [
              { id: 'loop', by: 'agent', takes: 60, varies: 0.5 },
              { id: 'mem', by: 'system', takes: 0.25 },
              { id: 'guard', by: 'code', takes: 2, outcomes: { allowed: 0.8, denied: 0.2 } },
            ],
            connectors: [
              { id: 'ie', from: 'loop', to: 'guard' },
              { id: 'c1', from: 'loop', to: 'mem', role: 'call', carries: 'context' },
              { id: 'c2', from: 'loop', to: 'mem', role: 'call', carries: 'memory' },
            ],
          },
        },
      ),
    ],
  ]

  it.each(runs)('%s: as many visits as arrived, ended as the shape says, in order of start', (_name, { run, graph }) => {
    let seen = 0
    /** Time in line as the visits have it and as the engine's sums have it, over every shape of the run. */
    let inLine = 0
    let counted = 0
    /** The holds left at a shape that the engine's `waited` and `held` there do not count: for a machine (it counts those where the unit is lent), or the others (for the budget, after a crash). */
    const otherHolds = (id: string, machine: boolean): number =>
      run.spans
        .filter((span) => span.at === id && span.via === undefined && span.kind === 'hold' && (span.reason === 'machine') === machine)
        .filter((span) => span.reason !== 'answer' && span.reason !== 'hours' && span.reason !== 'timer' && span.reason !== 'batch' && span.reason !== 'parts')
        .reduce((total, span) => total + Math.max(0, span.end - span.start), 0)
    for (const [id, totals] of Object.entries(run.stations)) {
      const visits = visitsAt(run, graph, id)
      // A unit in use is the engine's visit to the shape that lends it, and a row under the visit that holds it here.
      const units = run.spans.filter((span) => span.via !== undefined && span.at === id).length
      expect(visits.length, id).toBe(totals.arrived - units)
      expect(ended(visits), id).toEqual(units > 0 ? {} : totals.outcomes)
      expect(visits.filter((visit) => visit.outcome !== 'open' && visit.outcome !== 'joined').length, id).toBe(units > 0 ? 0 : totals.finished)
      // Time in line at a visit is every wait and every hold but a hold for an answer. The engine's sums for a
      // shape tell these apart (the specification's 3.1; 4.3, R7): `waited` is the waits and the holds for
      // opening hours there, and the line for the shape's own units, which stood at the shapes that use them;
      // `held` is what was held there on purpose (a timer, a batch, the other parts); a hold for the budget or
      // after a crash is in neither. So at a shape that lends no unit the visits add up to `waited`, `held` and
      // the other holds left there; and over the whole run (below) to all of it, the line for the units included.
      if (units === 0) expect(sum(visits, (visit) => visit.waited), id).toBeCloseTo(totals.waited + totals.held + otherHolds(id, true) + otherHolds(id, false), 4)
      inLine += sum(visits, (visit) => visit.waited)
      counted += totals.waited + totals.held + otherHolds(id, false)
      if (units === 0) expect(sum(visits, (visit) => visit.worked), id).toBeCloseTo(totals.worked, 4)
      for (let i = 1; i < visits.length; i++) expect(visits[i].start, id).toBeGreaterThanOrEqual(visits[i - 1].start)
      for (const visit of visits) {
        expect(visit.end === null, id).toBe(visit.outcome === 'open')
        if (visit.end !== null) expect(visit.end).toBeGreaterThanOrEqual(visit.start)
        expect(run.items[visit.item].case).toBe(visit.case)
        expect(run.items[visit.item].call).toBe(visit.call)
      }
      seen += visits.length
    }
    expect(seen).toBeGreaterThan(0)
    // Every hold for a machine is in the `waited` of the shape that lends the unit: nothing is counted twice or lost.
    expect(inLine).toBeCloseTo(counted, 3)
  })

  it.each(runs)('%s: every visit names the row that shows it in the trace of its piece of work', (_name, { run, graph }) => {
    const reader = readRun(run, graph)
    const traces = new Map<number, ReturnType<typeof traceOf>>()
    let checked = 0
    for (const id of Object.keys(run.stations)) {
      for (const visit of visitsAt(run, graph, id).slice(0, 40)) {
        let trace = traces.get(visit.case)
        if (!trace) traces.set(visit.case, (trace = traceOf(run, graph, reader, visit.case, { fold: false })))
        const row = trace.rows.get(visit.row)
        expect(row, `${id} ${visit.row}`).toBeDefined()
        expect(row?.station).toBe(id)
        expect(row?.item).toBe(visit.item)
        expect(row?.lap).toBe(visit.lap)
        expect(row?.start).toBeCloseTo(visit.start, 6)
        // Folded, the same id finds the fold that stands for it.
        expect(findRow(traceOf(run, graph, reader, visit.case), visit.row)).not.toBeNull()
        checked++
        if (checked > 400) return
      }
    }
    expect(checked).toBeGreaterThan(0)
  })
})

describe('visitsAt: one shape, visit by visit', () => {
  it('a store that is read and then written has two visits, each with the row that shows it', () => {
    const { run, graph } = make({
      shapes: [
        { id: 'src', role: 'source', by: 'system', makes: 'request' },
        { id: 'loop', by: 'agent', workers: 1, takes: 60, label: 'Agent loop' },
        { id: 'memory', by: 'system', takes: 0.25, label: 'Long-term memory' },
        { id: 'out', by: 'system' },
      ],
      connectors: [
        { id: 'e1', from: 'src', to: 'loop' },
        { id: 'c1', from: 'loop', to: 'memory', role: 'call', carries: 'context' },
        { id: 'c2', from: 'loop', to: 'memory', role: 'call', carries: 'memory' },
        { id: 'e2', from: 'loop', to: 'out' },
      ],
    })
    const visits = visitsAt(run, graph, 'memory')
    expect(visits).toHaveLength(2)
    expect(visits.map((visit) => visit.call)).toEqual([true, true])
    expect(visits.map((visit) => visit.outcome)).toEqual(['done', 'done'])
    expect(visits.map((visit) => run.items[visit.item].kinds[0][1])).toEqual(['context', 'memory'])
    expect(visits[0].start).toBeLessThan(visits[1].start)
    for (const visit of visits) {
      expect(visit.case).toBe(0)
      expect(visit.lap).toBe(1)
      expect((visit.end as number) - visit.start).toBeCloseTo(0.25, 6)
      expect(visit.worked).toBeCloseTo(0.25, 6)
      expect(visit.waited).toBe(0)
    }
    expect(visits[0].row).not.toBe(visits[1].row)
    const trace = traceOf(run, graph, readRun(run, graph), 0)
    const rows = visits.map((visit) => findRow(trace, visit.row))
    expect(rows.map((row) => row?.station)).toEqual(['memory', 'memory'])
    expect(rows.map((row) => row?.kind)).toEqual(['context', 'memory'])
    expect(rows.map((row) => row?.call)).toEqual([true, true])
  })

  it('a lap is a visit of its own, and a visit says how long it stood in line', () => {
    const { run, graph } = make(ticketToPr(), { steps: toldTicketSteps })
    const builds = visitsAt(run, graph, 'ci')
    expect(builds.map((visit) => [visit.lap, visit.outcome])).toEqual([[1, 'failed'], [2, 'passed']])
    expect(builds.map((visit) => visit.row)).toEqual(['v0:ci:1', 'v0:ci:2'])
    expect(visitsAt(run, graph, 'agent').map((visit) => visit.lap)).toEqual([1, 2])

    const busy = make(busyLine(), day)
    const reviews = visitsAt(busy.run, busy.graph, 'reviewer')
    const waited = reviews.filter((visit) => visit.waited > 0)
    expect(waited.length).toBeGreaterThan(0)
    for (const visit of waited) if (visit.end !== null) expect(visit.end - visit.start).toBeCloseTo(visit.waited + visit.worked, 4)
    expect(Math.max(...reviews.map((visit) => visit.waited))).toBeCloseTo(busy.run.stations.reviewer.longestWait, 4)
  })

  it('a visit that is still under way has no end, and counts its time up to the end of the record', () => {
    const { run, graph } = make(busyLine(), day)
    const open = visitsAt(run, graph, 'reviewer').filter((visit) => visit.end === null)
    expect(open.length).toBe(run.stations.reviewer.arrived - run.stations.reviewer.finished)
    expect(open.length).toBeGreaterThan(0)
    for (const visit of open) {
      expect(visit.outcome).toBe('open')
      expect(run.items[visit.item].ended).toBeNull()
      expect(visit.waited + visit.worked).toBeCloseTo(run.ended - visit.start, 4)
    }
    expect(tookOf(open)).toBeNull()
  })

  it('reads a record that is still being worked out', () => {
    const spec = busyLine()
    const graph = readFactory(factoryDoc(spec.shapes, spec.connectors))
    const growing = startSimulation(graph, scenario(day))
    growing.advance(2 * HOUR)
    const early = visitsAt(growing.run, graph, 'agent')
    expect(early.length).toBeGreaterThan(0)
    const open = early.filter((visit) => visit.end === null)
    expect(open.length).toBeGreaterThan(0)
    for (const visit of open) expect(visit.waited + visit.worked).toBeCloseTo(2 * HOUR - visit.start, 4)
    growing.advance(Infinity)
    expect(visitsAt(growing.run, graph, 'agent')).toEqual(visitsAt(simulate(graph, scenario(day)), graph, 'agent'))
  })

  it('work that becomes part of a batch there joined it: the batch carries the visit on', () => {
    const { run, graph } = make(
      {
        shapes: [
          { id: 'src', role: 'source', by: 'system', makes: 'task' },
          { id: 'batch', by: 'code', gathers: 3, takes: 20 },
          { id: 'out', by: 'person', takes: 10 },
        ],
        connectors: [
          { id: 'e1', from: 'src', to: 'batch' },
          { id: 'e2', from: 'batch', to: 'out' },
        ],
      },
      { starts: [{ at: { node: 'src' }, when: 0 }, { at: { node: 'src' }, when: 10 }, { at: { node: 'src' }, when: 25 }] },
    )
    const visits = visitsAt(run, graph, 'batch')
    // The third arrived as the batch closed and left no span there: a visit of no length, told by its hop.
    expect(run.stations.batch).toMatchObject({ arrived: 3, finished: 1, outcomes: { done: 1 } })
    expect(visits.map((visit) => [visit.case, visit.start, visit.end, visit.outcome])).toEqual([
      [0, 0, 45, 'done'],
      [1, 10, 25, 'joined'],
      [2, 25, 25, 'joined'],
    ])
    expect(visits.map((visit) => visit.waited)).toEqual([25, 15, 0])
    expect(visits.map((visit) => visit.row)).toEqual(['v0:batch:1', 'v1:batch:1', 'v2:batch:1'])
    expect(tookOf(visits)).toEqual({ typical: 15, slow: 45 })
    // Each is a row of its piece of work's trace.
    const reader = readRun(run, graph)
    for (const visit of visits) expect(findRow(traceOf(run, graph, reader, visit.case), visit.row)?.station).toBe('batch')
  })

  it('work that a waiting place hands straight on visited it, in no time', () => {
    const { run, graph } = make(
      {
        shapes: [
          { id: 'src', role: 'source', by: 'system', makes: 'task' },
          { id: 'queue', role: 'wait', by: 'system' },
          { id: 'worker', by: 'agent', workers: 1, takes: 50 },
          { id: 'out', by: 'system' },
        ],
        connectors: [
          { id: 'e1', from: 'src', to: 'queue' },
          { id: 'e2', from: 'queue', to: 'worker' },
          { id: 'e3', from: 'worker', to: 'out' },
        ],
      },
      { starts: [{ at: { node: 'src' }, when: 0 }, { at: { node: 'src' }, when: 20 }] },
    )
    // The first went straight through the queue; the second stood in it until the worker was free.
    expect(run.spans.filter((span) => span.at === 'queue').map((span) => span.item)).toEqual([1])
    const visits = visitsAt(run, graph, 'queue')
    expect(visits.map((visit) => [visit.case, visit.start, visit.end, visit.waited, visit.outcome, visit.row])).toEqual([
      [0, 0, 0, 0, 'done', 'v0:queue:1'],
      [1, 20, 50, 30, 'done', 'v1:queue:1'],
    ])
    expect(run.stations.queue).toMatchObject({ arrived: 2, finished: 2, outcomes: { done: 2 } })
    const reader = readRun(run, graph)
    expect(findRow(traceOf(run, graph, reader, 0), visits[0].row)?.station).toBe('queue')
  })

  it('a stay inside a shape is one visit to it, shown by the row of the stay', () => {
    const { run, graph } = make(
      { shapes: [{ id: 'src', role: 'source', by: 'system', makes: 'task' }, { id: 'door', by: 'agent', workers: 1, inside: 'inner' }, { id: 'out', by: 'system' }], connectors: [{ id: 'e1', from: 'src', to: 'door' }, { id: 'e2', from: 'door', to: 'out' }] },
      { starts: [{ at: { node: 'src' }, when: 0 }, { at: { node: 'src' }, when: 10 }] },
      { inner: { shapes: [{ id: 'i1', by: 'agent', takes: 40 }, { id: 'i2', by: 'person', takes: 60 }], connectors: [{ id: 'ie', from: 'i1', to: 'i2' }] } },
    )
    const stays = visitsAt(run, graph, 'door')
    expect(stays.map((visit) => [visit.case, visit.start, visit.end, visit.waited, visit.worked, visit.outcome, visit.row])).toEqual([
      [0, 0, 100, 0, 100, 'done', 'd0:door:1'],
      [1, 10, 200, 90, 100, 'done', 'd1:door:1'],
    ])
    expect(visitsAt(run, graph, 'door/i2').map((visit) => [visit.case, visit.start, visit.end, visit.row])).toEqual([
      [0, 40, 100, 'v0:door/i2:1'],
      [1, 140, 200, 'v1:door/i2:1'],
    ])
    const trace = traceOf(run, graph, readRun(run, graph), 1)
    expect(findRow(trace, stays[1].row)?.type).toBe('inside')
    expect(rowIdOf(run.spans.find((span) => span.at === 'door' && span.item === 1 && span.kind === 'work')!, graph)).toBe(stays[1].row)
  })

  it('a unit in use is no visit to the shape that lends it', () => {
    const { run, graph } = make(busyLine(), day)
    expect(run.stations.computers.arrived).toBeGreaterThan(0)
    expect(visitsAt(run, graph, 'computers')).toEqual([])
  })

  it('a shape nothing came to, and a shape the drawing does not have, have no visits', () => {
    const { run, graph } = make(ticketToPr(), {})
    expect(visitsAt(run, graph, 'no-such-shape')).toEqual([])
    // A tour tells the drawing and sends nothing (the specification's 2.3): a run nothing entered.
    const quiet = make({ shapes: [{ id: 'src', role: 'source', by: 'system', every: 0 }, { id: 'step', by: 'code' }], connectors: [{ id: 'e1', from: 'src', to: 'step' }] }, { steps: [{ id: 't1', hops: [], say: 'This is the line.' }] })
    expect(quiet.run.items).toHaveLength(0)
    expect(visitsAt(quiet.run, quiet.graph, 'step')).toEqual([])
    expect(tookOf([])).toBeNull()
  })
})

describe('tookOf', () => {
  const visit = (start: number, end: number | null): ShapeVisit => ({ case: 0, item: 0, lap: 1, call: false, start, end, waited: 0, worked: end === null ? 0 : end - start, outcome: end === null ? 'open' : 'done', row: 'v0:a:1' })

  it('typical is what half took less than, slow what 19 in 20 took less than', () => {
    // As the engine's lead time: typical is the median (of two, half-way between them); slow is the value at
    // place floor(0.95 * n) of the sorted list (of twenty, the slowest).
    expect(tookOf([visit(0, 10), visit(0, 30)])).toEqual({ typical: 20, slow: 30 })
    expect(tookOf([visit(5, 15)])).toEqual({ typical: 10, slow: 10 })
    expect(tookOf([visit(0, 30), visit(0, 10), visit(0, 20)])).toEqual({ typical: 20, slow: 30 })
    const twenty = Array.from({ length: 20 }, (_unused, index) => visit(0, 20 - index))
    expect(tookOf(twenty)).toEqual({ typical: 10.5, slow: 20 })
    const hundred = Array.from({ length: 100 }, (_unused, index) => visit(100, 101 + index))
    expect(tookOf(hundred)).toEqual({ typical: 50.5, slow: 96 })
  })

  it('leaves out what has not ended, and a visit of no length took none', () => {
    expect(tookOf([visit(0, null), visit(0, 7), visit(3, null)])).toEqual({ typical: 7, slow: 7 })
    expect(tookOf([visit(0, null)])).toBeNull()
    expect(tookOf([visit(4, 4)])).toEqual({ typical: 0, slow: 0 })
  })

  it('agrees with the lead time of a run where every piece of work is one visit', () => {
    const { run, graph } = make({ shapes: [{ id: 'src', role: 'source', by: 'system', makes: 'task', every: 300, varies: 1 }, { id: 'step', by: 'code', takes: 120, varies: 0.8 }], connectors: [{ id: 'e1', from: 'src', to: 'step' }] }, day)
    const took = tookOf(visitsAt(run, graph, 'step').filter((visit) => visit.end !== null))
    expect(run.totals.done).toBeGreaterThan(20)
    expect(took?.typical).toBeCloseTo(run.totals.leadTime?.typical as number, 6)
    expect(took?.slow).toBeCloseTo(run.totals.leadTime?.slow as number, 6)
  })
})

describe('visitsAt is one pass', () => {
  it('reads every visit to the busiest shape of a working week quickly', () => {
    const { run, graph } = make(busyLine(), { load: 'stream', clock: { lasts: 5 * DAY } })
    visitsAt(run, graph, 'reviewer') // once to warm up
    const times: number[] = []
    let visits: ShapeVisit[] = []
    for (let i = 0; i < 7; i++) {
      const started = performance.now()
      visits = visitsAt(run, graph, 'reviewer')
      times.push(performance.now() - started)
    }
    times.sort((a, b) => a - b)
    console.info(`visitsAt, a working week of busyLine: ${run.spans.length} spans, ${visits.length} visits at the reviewer: ${times[3].toFixed(2)} ms (median of 7; fastest ${times[0].toFixed(2)} ms)`)
    expect(visits.length).toBe(run.stations.reviewer.arrived)
    // A loose bound: many others share this machine. It is read for a selection, not for every frame.
    expect(times[0]).toBeLessThan(400)
  })
})
