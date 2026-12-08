import { describe, expect, it } from 'vitest'
import { scenariosOf } from '../../model/factory'
import type { FactoryRun, Scenario, ScenarioChange } from '../../model/types'
import { loadSample } from '../../samples'
import { clockToSecond, formatClock } from '../words/format'
import { readFactory } from './graph'
import * as engine from './index'
import { budgetAt, gathersAt, hoursAt, lenderOf, officeOpenAt, openCost, openSeconds, opensAt, shiftsOf, stationsOf, workersAt } from './measures'
import { readRun } from './reader'
import { simulate } from './simulate'
import { batchWithInbox, budgetSpent, closedByChange, lineWithReviewer, waitForBatch, waitForMachine } from './testcases'
import type { CaseSpec } from './testcases'
import { casesOf, DAY, factory, factoryDoc, HOUR, scenario, spansOf } from './testkit'
import type { FactoryGraph, Station } from './types'

/*
 * What the readers of a record ask of the engine for "What work waits for" (the chapter's T9.5): the five readings
 * with the scenario's changes in force, which the engine's face passes on; `lenderOf`, the engine's own reading of
 * which shape lends a machine, moved out of the one pass; and the three that say when a shape opens (past the end
 * of the run too), how long it was open, and what the run spent on work that was not finished.
 */

/** One computer and three agents who each want it for 100 s: the second is held 100 s for the unit, the third 200 s. */
function oneComputer(): FactoryGraph {
  return factory(
    [
      { id: 'src', role: 'source', by: 'system', makes: 'task' },
      { id: 'agent', by: 'agent', workers: 3, takes: 100 },
      { id: 'computer', by: 'system', workers: 1 },
      { id: 'out', by: 'system' },
    ],
    [
      { id: 'a', from: 'src', to: 'agent' },
      { id: 'u', from: 'agent', to: 'computer', role: 'uses' },
      { id: 'b', from: 'agent', to: 'out' },
    ],
  )
}

/**
 * An agent that uses a computer and a licence, one of each; another shape uses the licence alone, for 150 s.
 * `licenceFirst`: the same drawing with the agent's two uses drawn in the other order.
 */
function twoThingsLent(licenceFirst = false): FactoryGraph {
  const computer = { id: 'u1', from: 'agent', to: 'computer', role: 'uses' as const }
  const licence = { id: 'u2', from: 'agent', to: 'licence', role: 'uses' as const }
  return factory(
    [
      { id: 'src', role: 'source', by: 'system', makes: 'task' },
      { id: 'agent', by: 'agent', workers: 2, takes: 100 },
      { id: 'computer', by: 'system', workers: 1 },
      { id: 'licence', by: 'system', workers: 1 },
      { id: 'other', by: 'code', workers: 1, takes: 150 },
      { id: 'side', role: 'source', by: 'system', makes: 'task' },
      { id: 'out', by: 'system' },
    ],
    [
      { id: 'a', from: 'src', to: 'agent' },
      ...(licenceFirst ? [licence, computer] : [computer, licence]),
      { id: 'b', from: 'agent', to: 'out' },
      { id: 'c', from: 'side', to: 'other' },
      { id: 'u3', from: 'other', to: 'licence', role: 'uses' },
      { id: 'd', from: 'other', to: 'out' },
    ],
  )
}

/** A reviewer who keeps office hours, and tickets that arrive every hour for a week that begins on a Friday at 15:00. */
function overAWeekend(): { graph: FactoryGraph; run: FactoryRun; reviewer: Station } {
  const graph = factory(
    [
      { id: 'tickets', role: 'source', by: 'system', makes: 'task', every: HOUR },
      { id: 'reviewer', by: 'person', workers: 1, takes: 600, hours: 'office', budget: 0 },
    ],
    [{ id: 'to-review', from: 'tickets', to: 'reviewer' }],
  )
  const run = simulate(graph, scenario({ load: 'stream', clock: { day: 4, hour: 15, lasts: 3 * DAY } }))
  return { graph, run, reviewer: graph.stations.get('reviewer') as Station }
}

/** The places among `run.spans` of the holds for a machine, in the record's order. */
function machineHolds(run: FactoryRun): number[] {
  return run.spans.flatMap((span, i) => (span.kind === 'hold' && span.reason === 'machine' ? [i] : []))
}

describe('the engine’s face', () => {
  it('passes on the readings with the changes in force and the readings of what work waits for, as the file has them', () => {
    expect(engine.hoursAt).toBe(hoursAt)
    expect(engine.shiftsOf).toBe(shiftsOf)
    expect(engine.officeOpenAt).toBe(officeOpenAt)
    expect(engine.workersAt).toBe(workersAt)
    expect(engine.budgetAt).toBe(budgetAt)
    expect(engine.gathersAt).toBe(gathersAt)
    expect(engine.lenderOf).toBe(lenderOf)
    expect(engine.opensAt).toBe(opensAt)
    expect(engine.openSeconds).toBe(openSeconds)
    expect(engine.openCost).toBe(openCost)
  })

  it('reads a shape’s hours, workers and budget at a moment with the scenario’s changes in force', () => {
    const { graph, reviewer } = overAWeekend()
    const changed = scenario({
      load: 'stream',
      clock: { day: 4, hour: 15, lasts: 3 * DAY },
      changes: [
        { target: { node: 'reviewer' }, set: { hours: 'always', workers: 3 }, from: 2 * HOUR, until: 10 * HOUR },
        { target: { node: 'reviewer' }, set: { budget: 40 }, from: 4 * HOUR },
      ],
    })
    const run = engine.simulate(graph, changed)
    const shifts = engine.shiftsOf(reviewer, run)
    expect(shifts).toHaveLength(2)
    expect([engine.hoursAt(reviewer, shifts, HOUR), engine.hoursAt(reviewer, shifts, 3 * HOUR), engine.hoursAt(reviewer, shifts, 10 * HOUR)]).toEqual(['office', 'always', 'office'])
    expect([engine.workersAt(reviewer, shifts, HOUR), engine.workersAt(reviewer, shifts, 3 * HOUR), engine.workersAt(reviewer, shifts, 10 * HOUR)]).toEqual([1, 3, 1])
    expect([engine.budgetAt(reviewer, shifts, 3 * HOUR), engine.budgetAt(reviewer, shifts, 4 * HOUR), engine.budgetAt(reviewer, shifts, 2 * DAY)]).toEqual([0, 40, 40])
    // Friday 15:00 is in office hours; Friday 17:00 and all of Saturday are not; Monday 09:00 is again.
    expect([0, 2 * HOUR, DAY, 2 * DAY + 18 * HOUR].map((time) => engine.officeOpenAt(run, graph.office, time))).toEqual([true, false, false, true])
  })

  it('counts a change that ends at the start of the run for no moment at all, as the engine does', () => {
    // Made by hand: the engine lays a change in from its `from` until its `until`, so one that ends at 0 never holds.
    const never: ScenarioChange[] = [
      { target: { node: 'reviewer' }, set: { hours: 'closed', workers: 3 }, until: 0 },
      { target: { node: 'reviewer' }, set: { budget: 5, gathers: 4 }, from: 0, until: 0 },
    ]
    const { graph, run, reviewer } = weekendRun({ changes: never })
    const plain = weekendRun()
    // The engine worked the run out as the one with no change, and the record's own figures (made of the readings) are that run's.
    expect(run.spans).toEqual(plain.run.spans)
    expect(run.totals).toEqual(plain.run.totals)
    expect(run.stations).toEqual(plain.run.stations)
    const shifts = shiftsOf(reviewer, run)
    expect(shifts.map((shift) => [shift.from, shift.until])).toEqual([[0, 0], [0, 0]])
    expect(shiftsOf(plain.reviewer, plain.run)).toEqual([])
    // Friday 15:00, Friday night, Saturday, Monday noon: as drawn at each, and it opens on Monday at 09:00 (66 h in).
    for (const time of [0, 1, 5 * HOUR, DAY, 69 * HOUR]) {
      expect([hoursAt(reviewer, shifts, time), workersAt(reviewer, shifts, time), budgetAt(reviewer, shifts, time), gathersAt(reviewer, shifts, time)], `at ${time}`).toEqual([reviewer.hours, reviewer.workers, reviewer.budget, reviewer.gathers])
      expect(opensAt(reviewer, run, graph, time), `opens after ${time}`).toBe(opensAt(plain.reviewer, plain.run, plain.graph, time))
      expect(openSeconds(reviewer, run, graph, time), `open to ${time}`).toBe(openSeconds(plain.reviewer, plain.run, plain.graph, time))
    }
    expect([reviewer.hours, reviewer.workers]).toEqual(['office', 1])
    expect([opensAt(reviewer, run, graph, 0), opensAt(reviewer, run, graph, DAY), openSeconds(reviewer, run, graph, 3 * DAY)]).toEqual([null, 66 * HOUR, 8 * HOUR])
  })

  it('reads how many a shape gathers into one at a moment, with the changes in force, as the engine counts when it fills a batch', () => {
    const spec = waitForBatch()
    const graph = factory(spec.shapes, spec.connectors)
    const pack = graph.stations.get('pack') as Station
    const target = { node: 'pack' }
    // Twelve orders, one a minute, for a packer that is drawn to pass four on as one.
    const arrive = Array.from({ length: 12 }, (_, k) => 60 * k)
    const told = (changes: ScenarioChange[], whatIfs?: Scenario['whatIfs']): Scenario => scenario({ starts: arrive.map((when) => ({ at: { node: 'src' }, when })), changes, whatIfs })
    /** When a batch goes on, in the engine's record: the packer's visits begin then. */
    const left = (run: FactoryRun): number[] => spansOf(run, { at: 'pack', kind: 'work' }).map((span) => span.start)
    /** The same from the reading: a batch goes on with the order that brings the count to what the packer gathers at that moment. */
    const foretold = (run: FactoryRun): number[] => {
      const shifts = engine.shiftsOf(pack, run)
      const moments: number[] = []
      let held = 0
      for (const time of arrive) {
        held++
        if (held < engine.gathersAt(pack, shifts, time)) continue
        moments.push(time)
        held = 0
      }
      return moments
    }
    const at = (run: FactoryRun, times: number[]): number[] => times.map((time) => engine.gathersAt(pack, engine.shiftsOf(pack, run), time))
    // As drawn: four, at every moment.
    const drawn = simulate(graph, told([]))
    expect(engine.shiftsOf(pack, drawn)).toEqual([])
    expect(at(drawn, [-60, 0, 300, 5000])).toEqual([4, 4, 4, 4])
    expect(left(drawn)).toEqual([180, 420, 660])
    // A change of the scenario for the whole run: three.
    const three = simulate(graph, told([{ target, set: { gathers: 3 } }]))
    expect(at(three, [0, 300])).toEqual([3, 3])
    expect(left(three)).toEqual([120, 300, 480, 660])
    // A change that holds for a while, from 100 s until 500 s: two while it is in force, four before and after.
    const forAWhile = simulate(graph, told([{ target, set: { gathers: 2 }, from: 100, until: 500 }]))
    expect(at(forAWhile, [0, 99, 100, 499, 500, 700])).toEqual([4, 4, 2, 2, 4, 4])
    expect(left(forAWhile)).toEqual([120, 240, 360, 480])
    // A later change wins while both are in force.
    const both = simulate(graph, told([{ target, set: { gathers: 6 } }, { target, set: { gathers: 2 }, from: 200, until: 400 }]))
    expect(at(both, [100, 200, 399, 400])).toEqual([6, 2, 2, 6])
    expect(left(both)).toEqual([240, 360])
    // The what-if a run is asked with comes after the scenario's own changes and holds for the whole run (R16);
    // a run of the factory as it is drawn counts neither.
    const tried = told([{ target, set: { gathers: 6 } }], [{ id: 'twos', name: 'In twos', about: '', changes: [{ target, set: { gathers: 2 } }] }])
    const own = simulate(graph, tried)
    const withIt = simulate(graph, tried, { whatIf: 'twos' })
    const asDrawn = simulate(graph, tried, { asDrawn: true })
    expect([own, withIt, asDrawn].map((run) => at(run, [300])[0])).toEqual([6, 2, 4])
    expect([left(own), left(withIt), left(asDrawn)]).toEqual([[300, 660], [60, 180, 300, 420, 540, 660], [180, 420, 660]])
    // It is the engine's own count: in every one of these runs a batch goes on exactly when the reading says enough are gathered.
    for (const run of [drawn, three, forAWhile, both, own, withIt, asDrawn]) expect(foretold(run)).toEqual(left(run))
    // A change of `gathers` alone is a shift of its own, and the other readings do not see it.
    const shifts = engine.shiftsOf(pack, three)
    expect(shifts).toEqual([{ from: 0, until: Infinity, gathers: 3 }])
    expect([engine.workersAt(pack, shifts, 300), engine.hoursAt(pack, shifts, 300), engine.budgetAt(pack, shifts, 300)]).toEqual([pack.workers, pack.hours, pack.budget])
    // A shape that gathers nothing: 0, each piece of work goes on by itself.
    expect(engine.gathersAt(graph.stations.get('src') as Station, [], 0)).toBe(0)
  })

  it('on the reference the shape Batch gathers nothing as drawn, and twenty with the what-if "In batches of twenty"', () => {
    const doc = loadSample('agent-platform-2027')
    if (!doc) throw new Error('the reference is gone')
    const graph = readFactory(doc)
    const told = scenariosOf(doc).find((one) => one.name === 'Every email, then in batches')
    const twenty = told?.whatIfs?.find((one) => one.name === 'In batches of twenty')
    if (!told || !twenty) throw new Error('the scenario or its what-if is gone')
    const batch = [...graph.stations.values()].find((station) => station.label === 'Batch') as Station
    expect(batch.gathers).toBe(0)
    const plain = simulate(graph, told, { part: 'load' })
    const tried = simulate(graph, told, { part: 'load', whatIf: twenty.id })
    const gathers = (run: FactoryRun, time: number): number => engine.gathersAt(batch, engine.shiftsOf(batch, run), time)
    expect([0, plain.ended / 2, plain.ended].map((time) => gathers(plain, time))).toEqual([0, 0, 0])
    expect([0, tried.ended / 2, tried.ended].map((time) => gathers(tried, time))).toEqual([20, 20, 20])
    // No other shape of the reference gathers, with the what-if either.
    for (const station of graph.stations.values()) if (station.id !== batch.id) expect(engine.gathersAt(station, engine.shiftsOf(station, tried), tried.ended / 2), station.label).toBe(0)
    // The record says the same: work is held for the rest of a batch with the what-if alone, at that shape, and
    // fewer than twenty at a time (a batch that is full has gone on).
    const held = (run: FactoryRun) => run.spans.filter((span) => span.kind === 'hold' && span.reason === 'batch')
    expect(held(plain)).toEqual([])
    expect(held(tried).length).toBeGreaterThan(0)
    expect([...new Set(held(tried).map((span) => span.at))]).toEqual([batch.id])
    const together = new Map<number, number>()
    for (const span of held(tried)) together.set(span.end, (together.get(span.end) ?? 0) + 1)
    expect(Math.max(...together.values())).toBeLessThan(20)
  })

  it('counts a change aimed at every shape of a concept for each shape that has it, and for no other', () => {
    const doc = factoryDoc(
      [
        { id: 'tickets', role: 'source', by: 'system', makes: 'task', every: HOUR },
        { id: 'first', by: 'person', workers: 1, takes: 600, hours: 'office' },
        { id: 'second', by: 'person', workers: 1, takes: 600, hours: 'office' },
        { id: 'third', by: 'person', workers: 1, takes: 600, hours: 'office' },
      ],
      [
        { id: 'to-first', from: 'tickets', to: 'first' },
        { id: 'to-second', from: 'first', to: 'second' },
        { id: 'to-third', from: 'second', to: 'third' },
      ],
    )
    // Two reviewers by their concept, then a shape of another concept; the source has none.
    doc.nodes.first.concept = 'reviewer'
    doc.nodes.second.concept = 'reviewer'
    doc.nodes.third.concept = 'product-person'
    const graph = readFactory(doc)
    const [tickets, first, second, third] = ['tickets', 'first', 'second', 'third'].map((id) => graph.stations.get(id) as Station)
    expect([tickets, first, second, third].map((station) => station.concept)).toEqual([undefined, 'reviewer', 'reviewer', 'product-person'])
    // From a Friday at 15:00. Every reviewer works all hours, two at once, from Saturday 12:15 until Sunday 00:15.
    const FROM = 21 * HOUR + 900
    const UNTIL = 33 * HOUR + 900
    const MONDAY_9 = 66 * HOUR
    const told = scenario({
      load: 'stream',
      clock: { day: 4, hour: 15, lasts: 3 * DAY },
      changes: [{ target: { concept: 'reviewer' }, set: { hours: 'always', workers: 2 }, from: FROM, until: UNTIL }],
      whatIfs: [{ id: 'all-hours', name: 'Reviewers work all hours', about: '', changes: [{ target: { concept: 'reviewer' }, set: { hours: 'always' } }] }],
    })
    const run = simulate(graph, told)
    for (const reviewer of [first, second]) {
      const shifts = shiftsOf(reviewer, run)
      expect(shifts, reviewer.id).toEqual([{ from: FROM, until: UNTIL, workers: 2, hours: 'always' }])
      expect([FROM - 1, FROM, UNTIL - 1, UNTIL].map((time) => hoursAt(reviewer, shifts, time)), reviewer.id).toEqual(['office', 'always', 'always', 'office'])
      expect([FROM - 1, FROM, UNTIL - 1, UNTIL].map((time) => workersAt(reviewer, shifts, time)), reviewer.id).toEqual([1, 2, 2, 1])
      // Asked on Friday at 20:00: it opens when the change begins, and after it on Monday at 09:00.
      expect([5 * HOUR, UNTIL].map((time) => opensAt(reviewer, run, graph, time)), reviewer.id).toEqual([FROM, MONDAY_9])
      // Two hours on Friday, twelve by the change, six on Monday.
      expect(openSeconds(reviewer, run, graph, run.ended), reviewer.id).toBe(20 * HOUR)
    }
    // The shape of another concept and the shape with none keep what is drawn.
    for (const other of [third, tickets]) expect(shiftsOf(other, run), other.id).toEqual([])
    expect([hoursAt(third, shiftsOf(third, run), FROM), workersAt(third, shiftsOf(third, run), FROM)]).toEqual(['office', 1])
    expect(opensAt(third, run, graph, 5 * HOUR)).toBe(MONDAY_9)
    expect(openSeconds(third, run, graph, run.ended)).toBe(8 * HOUR)
    // The engine counted it so: after Friday's closing the first reviewer begins again the moment the change does,
    // the second while it holds, and the third shape, which the change does not name, on Monday at 09:00.
    const begunAfterFriday = (id: string): number | undefined => spansOf(run, { at: id, kind: 'work' }).map((span) => span.start).find((start) => start >= 2 * HOUR)
    expect(begunAfterFriday('first')).toBe(FROM)
    expect(begunAfterFriday('second')).toBeGreaterThan(FROM)
    expect(begunAfterFriday('second')).toBeLessThan(UNTIL)
    expect(begunAfterFriday('third')).toBe(MONDAY_9)
    // A what-if aimed at the concept comes after it and holds for the whole run; a run as drawn counts neither.
    const tried = simulate(graph, told, { whatIf: 'all-hours' })
    for (const reviewer of [first, second]) {
      expect(shiftsOf(reviewer, tried), reviewer.id).toHaveLength(2)
      expect([0, 5 * HOUR, UNTIL, 2 * DAY].map((time) => hoursAt(reviewer, shiftsOf(reviewer, tried), time)), reviewer.id).toEqual(['always', 'always', 'always', 'always'])
      expect([5 * HOUR, UNTIL].map((time) => opensAt(reviewer, tried, graph, time)), reviewer.id).toEqual([null, null])
    }
    expect(shiftsOf(third, tried)).toEqual([])
    expect(opensAt(third, tried, graph, 5 * HOUR)).toBe(MONDAY_9)
    const asDrawn = simulate(graph, told, { asDrawn: true })
    for (const station of [first, second, third]) expect(shiftsOf(station, asDrawn), station.id).toEqual([])
    // A concept no shape of the drawing has names nothing.
    const nobody = simulate(graph, scenario({ load: 'stream', clock: { day: 4, hour: 15, lasts: 3 * DAY }, changes: [{ target: { concept: 'chief-of-staff' }, set: { hours: 'closed' } }] }))
    for (const station of [tickets, first, second, third]) expect(shiftsOf(station, nobody), station.id).toEqual([])
  })

  it('counts a change aimed at one shape for that shape alone, not for a shape of the same id in another diagram', () => {
    // A doorway with a diagram inside, in which a shape has the id of a shape outside: `review`.
    const graph = factory(
      [
        { id: 'src', role: 'source', by: 'system', makes: 'task' },
        { id: 'door', by: 'system', workers: 1, inside: 'in' },
        { id: 'review', by: 'person', workers: 1, takes: 60 },
      ],
      [
        { id: 'e1', from: 'src', to: 'door' },
        { id: 'e2', from: 'door', to: 'review' },
      ],
      {
        in: {
          shapes: [
            { id: 'start', role: 'source', by: 'system', makes: 'task' },
            { id: 'review', by: 'agent', workers: 1, takes: 40 },
          ],
          connectors: [{ id: 'i1', from: 'start', to: 'review' }],
        },
      },
    )
    const outside = graph.stations.get('review') as Station
    const inside = graph.stations.get('door/review') as Station
    expect([outside.nodeId, outside.diagram, inside.nodeId, inside.diagram]).toEqual(['review', null, 'review', 'in'])
    const told = (target: ScenarioChange['target']): Scenario => scenario({ starts: [{ at: { node: 'src' }, when: 0 }], changes: [{ target, set: { hours: 'closed', workers: 3 } }], clock: { lasts: HOUR } })
    const read = (station: Station, run: FactoryRun): [string, number, number] => [hoursAt(station, shiftsOf(station, run), 0), workersAt(station, shiftsOf(station, run), 0), shiftsOf(station, run).length]
    const worked = (run: FactoryRun, at: string): number => spansOf(run, { at, kind: 'work' }).length
    // Named with no diagram, it is the shape of the document's own diagram: the work is done inside the doorway and then stands outside.
    const closedOutside = simulate(graph, told({ node: 'review' }))
    expect([read(outside, closedOutside), read(inside, closedOutside)]).toEqual([['closed', 3, 1], ['always', 1, 0]])
    expect([worked(closedOutside, 'door/review'), worked(closedOutside, 'review'), spansOf(closedOutside, { at: 'review', kind: 'wait' }).length]).toEqual([1, 0, 1])
    // Named with the diagram, it is the shape inside: the work stands there and never comes out.
    const closedInside = simulate(graph, told({ node: 'review', diagram: 'in' }))
    expect([read(outside, closedInside), read(inside, closedInside)]).toEqual([['always', 1, 0], ['closed', 3, 1]])
    expect([worked(closedInside, 'door/review'), worked(closedInside, 'review'), spansOf(closedInside, { at: 'door/review', kind: 'wait' }).length]).toEqual([0, 0, 1])
  })

  it('counts a change made while watching after the scenario’s own, as the engine does; on top of a what-if that sets the very same thing the what-if is read last, since the record does not say which changes were made while watching', () => {
    // A desk that is always open, and a task every ten minutes for four hours. The scenario's own change: three at once.
    const graph = factory(
      [
        { id: 'src', role: 'source', by: 'system', makes: 'task', every: 600, varies: 0 },
        { id: 'desk', by: 'person', workers: 1, takes: 300, varies: 0, hours: 'always' },
        { id: 'out', by: 'system' },
      ],
      [
        { id: 'a', from: 'src', to: 'desk' },
        { id: 'b', from: 'desk', to: 'out' },
      ],
    )
    const desk = graph.stations.get('desk') as Station
    const target = { node: 'desk' }
    const told = scenario({
      load: 'stream',
      clock: { lasts: 4 * HOUR },
      changes: [{ target, set: { workers: 3 } }],
      whatIfs: [
        { id: 'two', name: 'Two at once', about: '', changes: [{ target, set: { workers: 2 } }] },
        { id: 'open', name: 'Always open, two at once', about: '', changes: [{ target, set: { hours: 'always', workers: 2 } }] },
        { id: 'late', name: 'Switched off', about: '', changes: [{ target, set: { hours: 'closed' }, from: HOUR, until: 2 * HOUR }] },
      ],
    })
    /** What the readings say: in the middle of the second hour, after it, and of the four hours. */
    const read = (run: FactoryRun) => {
      const shifts = shiftsOf(desk, run)
      return { hours: hoursAt(desk, shifts, 1.5 * HOUR), workers: workersAt(desk, shifts, 1.5 * HOUR), workersAfter: workersAt(desk, shifts, 3 * HOUR), opens: opensAt(desk, run, graph, 1.5 * HOUR), open: openSeconds(desk, run, graph, 4 * HOUR) }
    }
    /** What the engine did: how many visits began in the second hour, and when the first after its start began. */
    const did = (run: FactoryRun) => {
      const begun = spansOf(run, { at: 'desk', kind: 'work' }).map((span) => span.start)
      return { inTheHour: begun.filter((start) => start >= HOUR && start < 2 * HOUR).length, next: begun.find((start) => start >= HOUR) }
    }
    const CLOSED_FOR_THE_HOUR = { inTheHour: 0, next: 2 * HOUR }
    // While watching, an hour in, the desk is switched off for an hour. With no what-if: the record's scenario has
    // it after the scenario's own change, the engine counted it there, and the readings say what the engine did.
    const switchedOff: ScenarioChange = { target, set: { hours: 'closed', workers: 1 }, from: HOUR, until: 2 * HOUR }
    const alone = simulate(graph, told, { extra: { changes: [switchedOff] } })
    expect(alone.scenario.changes).toEqual([...(told.changes ?? []), switchedOff])
    expect(did(alone)).toEqual(CLOSED_FOR_THE_HOUR)
    expect(read(alone)).toEqual({ hours: 'closed', workers: 1, workersAfter: 3, opens: 2 * HOUR, open: 3 * HOUR })
    // On top of a what-if that sets something else of the desk, both count: the what-if's two at once, the hour switched off.
    const beside = simulate(graph, told, { whatIf: 'two', extra: { changes: [{ target, set: { hours: 'closed' }, from: HOUR, until: 2 * HOUR }] } })
    expect(did(beside)).toEqual(CLOSED_FOR_THE_HOUR)
    expect(read(beside)).toEqual({ hours: 'closed', workers: 2, workersAfter: 2, opens: 2 * HOUR, open: 3 * HOUR })
    // On top of a what-if that sets the very same thing, the engine counts what was changed while watching last:
    // the desk is switched off for that hour.
    const onTop = simulate(graph, told, { whatIf: 'open', extra: { changes: [switchedOff] } })
    expect(did(onTop)).toEqual(CLOSED_FOR_THE_HOUR)
    // The record cannot say so: the change stands among its scenario's changes with nothing that tells it from the
    // scenario's own (`sent` counts the work that was sent, nothing counts the changes), and the what-if's are
    // read after all of them. So here, and only here, the readings say what the what-if says, not what the engine
    // did. The cure is the record's (a count beside `sent`), not a reader's: with it these read 'closed', 1, 2,
    // 2 h in and 3 h.
    expect(onTop.scenario.changes).toEqual(alone.scenario.changes)
    expect(onTop.sent).toBeUndefined()
    expect(read(onTop)).toEqual({ hours: 'always', workers: 2, workersAfter: 2, opens: null, open: 4 * HOUR })
    // A what-if's change holds for the whole run, whatever moments it carries (R16): the desk never works.
    const late = simulate(graph, told, { whatIf: 'late' })
    expect(spansOf(late, { at: 'desk', kind: 'work' })).toHaveLength(0)
    expect([0, 1.5 * HOUR, 3 * HOUR].map((time) => hoursAt(desk, shiftsOf(desk, late), time))).toEqual(['closed', 'closed', 'closed'])
    expect([opensAt(desk, late, graph, 0), openSeconds(desk, late, graph, 4 * HOUR)]).toEqual([null, 0])
  })
})

describe('lenderOf: which shape lends the machine a hold waits for', () => {
  it('names the lending shape for every hold for a machine, and nothing for any other span', () => {
    const graph = oneComputer()
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 3 }] }))
    const lender = lenderOf(run, graph)
    const holds = machineHolds(run)
    // The holds stand at the shape that visits; the line is seen at the shape that lends (R7).
    expect(holds.map((i) => run.spans[i].at)).toEqual(['agent', 'agent'])
    expect(holds.map((i) => lender(i))).toEqual(['computer', 'computer'])
    run.spans.forEach((_span, i) => {
      if (!holds.includes(i)) expect(lender(i), `span ${i}`).toBeUndefined()
    })
    expect([lender(-1), lender(run.spans.length)]).toEqual([undefined, undefined])
  })

  it('is the reading the totals count the line for a machine by', () => {
    const graph = oneComputer()
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 3 }] }))
    const lender = lenderOf(run, graph)
    const waited = new Map<string, number>()
    for (const i of machineHolds(run)) waited.set(lender(i) as string, (waited.get(lender(i) as string) ?? 0) + run.spans[i].end - run.spans[i].start)
    expect([...waited]).toEqual([['computer', 300]])
    expect(run.stations.computer.waited).toBe(300)
    expect(run.stations.agent.waited).toBe(0)
  })

  it('names the next of what the visiting shape uses for a hold that is still open when the record ends', () => {
    const graph = oneComputer()
    const open = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 3 }], clock: { lasts: 150 } }))
    const lender = lenderOf(open, graph)
    const holds = machineHolds(open)
    expect(holds).toHaveLength(2)
    // The third is still held at 150 s: the record does not say yet which unit it gets.
    expect(open.spans.slice(holds[1] + 1).filter((span) => span.item === open.spans[holds[1]].item && span.via !== undefined)).toEqual([])
    expect(holds.map((i) => lender(i))).toEqual(['computer', 'computer'])
    expect(stationsOf(open, graph).computer.waited).toBe(100 + 150)
  })

  it('names each unit’s own lender where one visit uses two things', () => {
    const graph = twoThingsLent()
    const run = simulate(
      graph,
      scenario({
        starts: [
          { at: { node: 'side' }, when: 0 },
          { at: { node: 'src' }, when: 0 },
        ],
      }),
    )
    const lender = lenderOf(run, graph)
    const lent = machineHolds(run).map((i) => `${run.spans[i].at} for ${lender(i)}`)
    // The agent gets its computer at once and is held for the licence, which the other shape has for 150 s.
    expect(lent).toEqual(['agent for licence'])
    expect(run.stations.licence.waited).toBe(run.spans[machineHolds(run)[0]].end - run.spans[machineHolds(run)[0]].start)
    expect(run.stations.computer.waited).toBe(0)
  })

  it('counts the units already taken in the visit for a hold that is still open: the second of two things, not the first', () => {
    const graph = twoThingsLent()
    const both = [
      { at: { node: 'side' }, when: 0 },
      { at: { node: 'src' }, when: 0 },
    ]
    // Cut at 100 s: the agent has its computer since 0 and is still held for the licence, which the other shape has until 150 s.
    const open = simulate(graph, scenario({ starts: both, clock: { lasts: 100 } }))
    const holds = machineHolds(open)
    expect(holds).toHaveLength(1)
    expect(open.spans[holds[0]]).toMatchObject({ at: 'agent', start: 0, end: 100 })
    // The record does not say which unit the hold is for: no unit of the agent's begins after it.
    expect(open.spans.slice(holds[0] + 1).filter((span) => span.item === open.spans[holds[0]].item && span.via !== undefined)).toEqual([])
    expect(open.spans.filter((span) => span.via !== undefined && span.item === open.spans[holds[0]].item).map((span) => span.at)).toEqual(['computer'])
    expect(lenderOf(open, graph)(holds[0])).toBe('licence')
    expect(stationsOf(open, graph).licence.waited).toBe(100)
    expect(stationsOf(open, graph).computer.waited).toBe(0)
  })

  it('names the first of two things for a hold that is still open before the visit has taken any', () => {
    // The agent's two uses drawn the other way round: the licence first, then the computer. The other shape has the licence until 150 s.
    const graph = twoThingsLent(true)
    expect(graph.stations.get('agent')?.uses).toEqual(['u2', 'u1'])
    const both = [
      { at: { node: 'side' }, when: 0 },
      { at: { node: 'src' }, when: 0 },
    ]
    const open = simulate(graph, scenario({ starts: both, clock: { lasts: 100 } }))
    const holds = machineHolds(open)
    expect(holds).toHaveLength(1)
    expect(open.spans[holds[0]]).toMatchObject({ at: 'agent', start: 0, end: 100 })
    // Cut at 100 s the agent's piece of work has taken no unit yet: it is held for the first thing the agent uses, not the last.
    expect(open.spans.filter((span) => span.via !== undefined && span.item === open.spans[holds[0]].item)).toEqual([])
    expect(lenderOf(open, graph)(holds[0])).toBe('licence')
    expect(stationsOf(open, graph).licence.waited).toBe(100)
    expect(stationsOf(open, graph).computer.waited).toBe(0)
    // The whole run says the same of that hold once it has ended: the unit that came next is the licence.
    const whole = simulate(graph, scenario({ starts: both }))
    expect(machineHolds(whole).map((i) => lenderOf(whole, graph)(i))).toEqual(['licence'])
  })

  it('counts the units of each visit by itself: a hold still open at a later shape is for the first thing that shape uses', () => {
    // A piece of work is prepared at a bench with a kit (two things, both free), then goes to an agent that uses a
    // licence and then a computer. Another shape has the licence until 500 s.
    const graph = factory(
      [
        { id: 'src', role: 'source', by: 'system', makes: 'task' },
        { id: 'prep', by: 'agent', workers: 1, takes: 50 },
        { id: 'bench', by: 'system', workers: 1 },
        { id: 'kit', by: 'system', workers: 1 },
        { id: 'agent', by: 'agent', workers: 1, takes: 100 },
        { id: 'licence', by: 'system', workers: 1 },
        { id: 'computer', by: 'system', workers: 1 },
        { id: 'other', by: 'code', workers: 1, takes: 500 },
        { id: 'side', role: 'source', by: 'system', makes: 'task' },
        { id: 'out', by: 'system' },
      ],
      [
        { id: 'a', from: 'src', to: 'prep' },
        { id: 'p1', from: 'prep', to: 'bench', role: 'uses' },
        { id: 'p2', from: 'prep', to: 'kit', role: 'uses' },
        { id: 'b', from: 'prep', to: 'agent' },
        { id: 'u1', from: 'agent', to: 'licence', role: 'uses' },
        { id: 'u2', from: 'agent', to: 'computer', role: 'uses' },
        { id: 'c', from: 'agent', to: 'out' },
        { id: 'd', from: 'side', to: 'other' },
        { id: 'u3', from: 'other', to: 'licence', role: 'uses' },
        { id: 'e', from: 'other', to: 'out' },
      ],
    )
    const starts = [
      { at: { node: 'side' }, when: 0 },
      { at: { node: 'src' }, when: 0 },
    ]
    const open = simulate(graph, scenario({ starts, clock: { lasts: 200 } }))
    const holds = machineHolds(open)
    expect(holds).toHaveLength(1)
    const hold = open.spans[holds[0]]
    expect(hold).toMatchObject({ at: 'agent', start: 50, end: 200 })
    // In its first visit the piece of work took two units, both before this hold; at the agent it has taken none.
    expect(open.spans.flatMap((span, i) => (span.via !== undefined && span.item === hold.item ? [`${span.at} ${i < holds[0] ? 'before' : 'after'}`] : []))).toEqual(['bench before', 'kit before'])
    expect(lenderOf(open, graph)(holds[0])).toBe('licence')
    expect(stationsOf(open, graph).licence.waited).toBe(150)
    expect(stationsOf(open, graph).computer.waited).toBe(0)
    // The whole run: the hold ends when the other shape gives the licence back, and the unit that comes next is the licence.
    const whole = simulate(graph, scenario({ starts }))
    expect(machineHolds(whole).map((i) => [whole.spans[i].end, lenderOf(whole, graph)(i)])).toEqual([[500, 'licence']])
  })

  it('goes by the record where it says which unit came next, whatever the order the drawing lists what is used in', () => {
    const drawn = twoThingsLent()
    const run = simulate(
      drawn,
      scenario({
        starts: [
          { at: { node: 'side' }, when: 0 },
          { at: { node: 'src' }, when: 0 },
        ],
      }),
    )
    const hold = machineHolds(run)[0]
    // The unit the hold ended with is the licence: the item's next span with `via`, which begins where the hold ends.
    const next = run.spans.slice(hold + 1).find((span) => span.item === run.spans[hold].item && span.via !== undefined)
    expect(next).toMatchObject({ at: 'licence', via: 'u2', start: run.spans[hold].end })
    // Read with the same drawing after its two uses changed places: counting alone would say the computer.
    const redrawn = twoThingsLent(true)
    expect(redrawn.stations.get('agent')?.uses).toEqual(['u2', 'u1'])
    expect(drawn.stations.get('agent')?.uses).toEqual(['u1', 'u2'])
    expect(lenderOf(run, redrawn)(hold)).toBe('licence')
    expect(lenderOf(run, drawn)(hold)).toBe('licence')
  })
})

/** The run of a scenario like `overAWeekend`'s (Friday 15:00, tickets every hour), with what the caller changes about it. */
function weekendRun(input: { changes?: ScenarioChange[]; lasts?: number; whatIfs?: Scenario['whatIfs']; day?: number; hour?: number } = {}): { graph: FactoryGraph; run: FactoryRun; reviewer: Station; told: Scenario } {
  const { graph, reviewer } = overAWeekend()
  const told = scenario({ load: 'stream', clock: { day: input.day ?? 4, hour: input.hour ?? 15, lasts: input.lasts ?? 3 * DAY }, changes: input.changes ?? [], whatIfs: input.whatIfs })
  return { graph, run: simulate(graph, told), reviewer, told }
}

/** True when a shape takes work at a moment, as the two readings say it: the hours it keeps then, and the office's. */
function takesWork(station: Station, run: FactoryRun, graph: FactoryGraph, time: number): boolean {
  const hours = hoursAt(station, shiftsOf(station, run), time)
  return hours === 'always' || (hours === 'office' && officeOpenAt(run, graph.office, time))
}

/** The first whole minute after a moment at which a shape takes work, found by trying every minute of the nine days after it; null when none does. */
function scanForOpening(station: Station, run: FactoryRun, graph: FactoryGraph, time: number): number | null {
  for (let minute = Math.floor(time / 60) * 60 + 60; minute <= time + 9 * DAY; minute += 60) if (takesWork(station, run, graph, minute)) return minute
  return null
}

describe('opensAt: when a shape that is closed at a moment opens next', () => {
  // The run begins on a Friday at 15:00. In hours from then: Friday 17:00 is 2, Saturday 00:00 is 9, Monday 09:00 is 66, Monday 17:00 is 74, Tuesday 09:00 is 90.
  const MONDAY_9 = 66 * HOUR
  const TUESDAY_9 = 90 * HOUR

  it('says nothing for a shape that is open at that moment', () => {
    const { graph, run, reviewer } = overAWeekend()
    const tickets = graph.stations.get('tickets') as Station
    // In office hours: Friday 15:00, Friday 16:59:59, Monday 09:00 and Monday 12:00.
    for (const time of [0, 2 * HOUR - 1, MONDAY_9, MONDAY_9 + 3 * HOUR]) expect(opensAt(reviewer, run, graph, time), `${time}`).toBeNull()
    // A shape that is always open, at any moment, before the run and after it too.
    for (const time of [-HOUR, 0, DAY, 40 * DAY]) expect(opensAt(tickets, run, graph, time), `${time}`).toBeNull()
    // And no moment that is not one.
    for (const time of [NaN, Infinity, -Infinity]) expect(opensAt(reviewer, run, graph, time), `${time}`).toBeNull()
  })

  it('names the next opening of the office for a shape that keeps office hours, to the second', () => {
    const { graph, run, reviewer } = overAWeekend()
    const asked: Array<[when: string, time: number, opens: number]> = [
      ['Friday 17:00, as the office closes', 2 * HOUR, MONDAY_9],
      ['Friday 23:59', 9 * HOUR - 60, MONDAY_9],
      ['Saturday 15:00', DAY, MONDAY_9],
      ['Sunday 23:59:59', 57 * HOUR - 1, MONDAY_9],
      ['Monday 08:59:59', MONDAY_9 - 1, MONDAY_9],
      ['Monday 17:00', 74 * HOUR, TUESDAY_9],
      ['Tuesday 03:00', 84 * HOUR, TUESDAY_9],
      // Before the run begins the week is the same week: Friday 05:00 opens on Friday at 09:00, six hours before the start.
      ['Friday 05:00, ten hours before the run begins', -10 * HOUR, -6 * HOUR],
      ['Thursday 20:00, the evening before', -19 * HOUR, -6 * HOUR],
    ]
    for (const [when, time, opens] of asked) expect(opensAt(reviewer, run, graph, time), when).toBe(opens)
  })

  it('reads the hours past the end of the run: work still in line when the record ends is told the hour all the same', () => {
    // Cut short on Saturday at 15:00: the record ends 42 hours before the office opens again.
    const short = weekendRun({ lasts: DAY })
    expect(short.run).toMatchObject({ stopped: 'timeUp', ended: DAY })
    expect(short.run.totals.open).toBeGreaterThan(0)
    expect(opensAt(short.reviewer, short.run, short.graph, 20 * HOUR)).toBe(MONDAY_9)
    expect(opensAt(short.reviewer, short.run, short.graph, short.run.ended)).toBe(MONDAY_9)
    expect(MONDAY_9).toBeGreaterThan(short.run.ended)
    // Asked of moments after the end of the record: Monday 17:00 and the Saturday of the week after.
    expect(opensAt(short.reviewer, short.run, short.graph, 74 * HOUR)).toBe(TUESDAY_9)
    expect(opensAt(short.reviewer, short.run, short.graph, 8 * DAY)).toBe(MONDAY_9 + 7 * DAY)
    // The whole run says the same of the same moments: the answer does not hang on where the record ends.
    const whole = overAWeekend()
    for (const time of [20 * HOUR, DAY, 74 * HOUR, 8 * DAY]) expect(opensAt(whole.reviewer, whole.run, whole.graph, time)).toBe(opensAt(short.reviewer, short.run, short.graph, time))
  })

  it('is the moment the engine itself starts the next visit: the first visit after every closed stretch begins exactly then', () => {
    const { graph, run, reviewer } = overAWeekend()
    const begun = spansOf(run, { at: 'reviewer', kind: 'work' }).map((span) => span.start)
    // The visits that began the moment the shape opened: a second before, it was closed.
    const atOpening = begun.filter((start) => !takesWork(reviewer, run, graph, start - 1))
    expect(atOpening).toEqual([MONDAY_9])
    for (const start of atOpening) expect(opensAt(reviewer, run, graph, start - 1)).toBe(start)
    // And every wait that began while it was closed ends no sooner than the hour said at its start.
    const waits = spansOf(run, { at: 'reviewer', kind: 'wait' }).filter((span) => !takesWork(reviewer, run, graph, span.start) && span.end < run.ended)
    expect(waits.length).toBeGreaterThan(10)
    for (const span of waits) expect(span.end).toBeGreaterThanOrEqual(opensAt(reviewer, run, graph, span.start) as number)
    expect(Math.min(...waits.map((span) => span.end))).toBe(MONDAY_9)
  })

  it('with weekends in the office hours it is the next morning, and with other hours their hour', () => {
    const doc = factoryDoc(
      [
        { id: 'tickets', role: 'source', by: 'system', makes: 'task', every: HOUR },
        { id: 'desk', by: 'person', workers: 1, takes: 600, hours: 'office' },
      ],
      [{ id: 'to-desk', from: 'tickets', to: 'desk' }],
    )
    doc.factory = { scenarios: [], kinds: [], kept: [], office: { from: 8, to: 12, weekends: true } }
    const graph = readFactory(doc)
    const desk = graph.stations.get('desk') as Station
    // Friday 18:00, as in the engine's own test of R1: Saturday 08:00 is 14 hours later.
    const run = simulate(graph, scenario({ clock: { day: 4, hour: 18 } }))
    expect(opensAt(desk, run, graph, 0)).toBe(14 * HOUR)
    expect(spansOf(run, { at: 'desk', kind: 'work' })[0].start).toBe(14 * HOUR)
    // Saturday 12:00 (18 hours in), as it closes: Sunday 08:00.
    expect(opensAt(desk, run, graph, 18 * HOUR)).toBe(38 * HOUR)
    expect(opensAt(desk, run, graph, 16 * HOUR)).toBeNull()
  })

  it('reads an office and a clock that fall on fractions of an hour, and the weeks before the run’s own', () => {
    const doc = factoryDoc(
      [
        { id: 'tickets', role: 'source', by: 'system', makes: 'task', every: HOUR },
        { id: 'desk', by: 'person', workers: 1, takes: 600, hours: 'office' },
      ],
      [{ id: 'to-desk', from: 'tickets', to: 'desk' }],
    )
    // The office works from 08:30 to 12:15 and the run begins on a Monday at 07:45: it opens three quarters of an hour in.
    doc.factory = { scenarios: [], kinds: [], kept: [], office: { from: 8.5, to: 12.25, weekends: false } }
    const graph = readFactory(doc)
    const desk = graph.stations.get('desk') as Station
    const run = simulate(graph, scenario({ load: 'stream', clock: { day: 0, hour: 7.75, lasts: 2 * DAY } }))
    const OPENS = 0.75 * HOUR
    const CLOSES = 4.5 * HOUR
    const moments = [0, OPENS - 1, OPENS, CLOSES - 1, CLOSES]
    expect(moments.map((time) => officeOpenAt(run, graph.office, time))).toEqual([false, false, true, true, false])
    expect(moments.map((time) => opensAt(desk, run, graph, time))).toEqual([OPENS, OPENS, null, null, DAY + OPENS])
    // The engine's own record says the same: its first visit begins at 08:30, and the first after the night on Tuesday at 08:30.
    const begun = spansOf(run, { at: 'desk', kind: 'work' }).map((span) => span.start)
    expect(begun[0]).toBe(OPENS)
    expect(begun.find((start) => start >= CLOSES)).toBe(DAY + OPENS)
    // Open for an hour and a half by 10:00, and for three hours and three quarters a day.
    expect([2.25 * HOUR, DAY, 2 * DAY].map((to) => openSeconds(desk, run, graph, to))).toEqual([1.5 * HOUR, 3.75 * HOUR, 7.5 * HOUR])
    // Before the run, in the week before its own: the Sunday and the Saturday at 07:45 open on Monday at 08:30, the
    // Friday at 07:45 that same Friday at 08:30, and the Friday at 12:15, as the office closes, on Monday.
    expect([-DAY, -2 * DAY, -3 * DAY, -3 * DAY + CLOSES].map((time) => opensAt(desk, run, graph, time))).toEqual([OPENS, OPENS, -3 * DAY + OPENS, OPENS])
    // And a Saturday three weeks before that.
    expect(opensAt(desk, run, graph, -23 * DAY)).toBe(-21 * DAY + OPENS)
  })

  it('reads a clock that names no hour as the engine does when it works the run out, 09:00, and one that names no day as a Monday', () => {
    const graph = factory(
      [
        { id: 'tickets', role: 'source', by: 'system', makes: 'task', every: HOUR },
        { id: 'desk', by: 'person', workers: 1, takes: 600, hours: 'office' },
      ],
      [{ id: 'to-desk', from: 'tickets', to: 'desk' }],
    )
    const desk = graph.stations.get('desk') as Station
    // Made by hand: the type asks for a day and an hour, and every scenario the app makes or reads has both.
    const told = (clock: Partial<Scenario['clock']>): Scenario => ({ ...scenario({ load: 'stream' }), clock: { lasts: 2 * DAY, seed: 1, ...clock } as Scenario['clock'] })
    const cases: Array<[bare: Partial<Scenario['clock']>, said: Partial<Scenario['clock']>, afterTheSecondEvening: number, inWords: string[]]> = [
      // From a Thursday: the Friday evening is followed by Monday morning, four days in.
      [{ day: 3 }, { day: 3, hour: 9 }, 4 * DAY, ['Thu 09:00', 'Thu 17:00', 'Fri 09:00', 'Mon 09:00']],
      // With no day either, from a Monday: the Tuesday evening is followed by Wednesday morning.
      [{}, { day: 0, hour: 9 }, 2 * DAY, ['Mon 09:00', 'Mon 17:00', 'Tue 09:00', 'Wed 09:00']],
    ]
    for (const [bare, said, afterTheSecondEvening, inWords] of cases) {
      const run = simulate(graph, told(bare))
      const same = simulate(graph, told(said))
      expect(run.scenario.clock).not.toHaveProperty('hour')
      // The record is the run from 09:00, span for span, and its totals are that run's.
      expect(run.spans).toEqual(same.spans)
      expect(run.totals).toEqual(same.totals)
      expect(run.stations).toEqual(same.stations)
      // The desk takes the first ticket at once, closes eight hours in and opens a day in; the readings say so.
      const begun = spansOf(run, { at: 'desk', kind: 'work' }).map((span) => span.start)
      expect(begun[0]).toBe(0)
      expect(begun.find((start) => start >= 8 * HOUR)).toBe(DAY)
      expect([0, 8 * HOUR - 1, 8 * HOUR, DAY - 1, DAY].map((time) => officeOpenAt(run, graph.office, time))).toEqual([true, true, false, false, true])
      expect([0, 8 * HOUR, 20 * HOUR, DAY + 8 * HOUR].map((time) => opensAt(desk, run, graph, time))).toEqual([null, DAY, DAY, afterTheSecondEvening])
      expect([4 * HOUR, DAY, 2 * DAY].map((to) => openSeconds(desk, run, graph, to))).toEqual([4 * HOUR, 8 * HOUR, 16 * HOUR])
      // The words say the hour the readings name: the run begins at 09:00, the desk
      // closes at 17:00, and "closed until …" is the morning the engine goes on, as for the run with 09:00 said.
      const opens = [8 * HOUR, DAY + 8 * HOUR].map((time) => opensAt(desk, run, graph, time) as number)
      expect([0, 8 * HOUR, ...opens].map((time) => formatClock(run, time))).toEqual(inWords)
      expect([0, 8 * HOUR, ...opens].map((time) => formatClock(same, time))).toEqual(inWords)
      expect(clockToSecond(run, opens[0] + 35)).toBe(`${inWords[2]}:35`)
      // And at every quarter of an hour from a day before the run to six days in they are the readings of the run from 09:00.
      for (let time = -DAY; time < 6 * DAY; time += 900) {
        expect(officeOpenAt(run, graph.office, time), `at ${time}`).toBe(officeOpenAt(same, graph.office, time))
        expect(opensAt(desk, run, graph, time), `at ${time}`).toBe(opensAt(desk, same, graph, time))
        expect(openSeconds(desk, run, graph, time), `to ${time}`).toBe(openSeconds(desk, same, graph, time))
      }
    }
  })

  it('says no hour for an office that never opens, and for a shape that is closed for good', () => {
    const doc = factoryDoc(
      [
        { id: 'tickets', role: 'source', by: 'system', makes: 'task' },
        { id: 'desk', by: 'person', workers: 1, takes: 600, hours: 'office' },
        { id: 'shut', by: 'code', workers: 1, takes: 60, hours: 'closed' },
      ],
      [
        { id: 'to-desk', from: 'tickets', to: 'desk' },
        { id: 'to-shut', from: 'desk', to: 'shut' },
      ],
    )
    doc.factory = { scenarios: [], kinds: [], kept: [], office: { from: 17, to: 9, weekends: false } }
    const graph = readFactory(doc)
    const run = simulate(graph, scenario({ clock: { lasts: DAY } }))
    expect(officeOpenAt(run, graph.office, 3 * HOUR)).toBe(false)
    expect(opensAt(graph.stations.get('desk') as Station, run, graph, 3 * HOUR)).toBeNull()
    // Closed as it is drawn, and no change opens it.
    expect(opensAt(graph.stations.get('shut') as Station, run, graph, 0)).toBeNull()
    expect(opensAt(graph.stations.get('shut') as Station, run, graph, 30 * DAY)).toBeNull()
  })

  it('a shape closed by a change opens when the change ends, and one closed for the rest of the run has no hour', () => {
    const spec = closedByChange()
    const graph = factory(spec.shapes, spec.connectors)
    const gate = graph.stations.get('gate') as Station
    const run = simulate(graph, scenario(spec.scenario))
    expect([50, 99].map((time) => opensAt(gate, run, graph, time))).toEqual([null, null])
    expect([100, 500, 999].map((time) => opensAt(gate, run, graph, time))).toEqual([1000, 1000, 1000])
    expect([1000, 5000].map((time) => opensAt(gate, run, graph, time))).toEqual([null, null])
    // The engine moves the line on at that moment.
    expect(spansOf(run, { at: 'gate', kind: 'wait' }).map((span) => span.end)).toEqual([1000, 1060])
    // The same gate closed from 100 s on, with no end: nothing says when it opens.
    const forGood = simulate(graph, scenario({ ...spec.scenario, changes: [{ target: { node: 'gate' }, set: { hours: 'closed' }, from: 100 }], clock: { lasts: 2000 } }))
    expect(opensAt(gate, forGood, graph, 500)).toBeNull()
    expect(forGood.totals).toMatchObject({ done: 1, open: 2 })
  })

  it('follows the changes in force: the first moment after which the hours it keeps then let it work', () => {
    const closed = (from: number, until?: number): ScenarioChange => ({ target: { node: 'reviewer' }, set: { hours: 'closed' }, from, ...(until === undefined ? {} : { until }) })
    const always = (from: number, until?: number): ScenarioChange => ({ target: { node: 'reviewer' }, set: { hours: 'always' }, from, ...(until === undefined ? {} : { until }) })
    const ask = (changes: ScenarioChange[], time: number): number | null => {
      const { graph, run, reviewer } = weekendRun({ changes })
      return opensAt(reviewer, run, graph, time)
    }
    // Works all hours from Saturday 12:00 (21 h in): asked on Friday night, it opens then, not on Monday.
    expect(ask([always(21 * HOUR)], 5 * HOUR)).toBe(21 * HOUR)
    // …and is open from then on, also at night.
    expect(ask([always(21 * HOUR)], 30 * HOUR)).toBeNull()
    // Works all hours only until Sunday 00:00 (33 h in): asked after that, Monday 09:00 again.
    expect(ask([always(21 * HOUR, 33 * HOUR)], 40 * HOUR)).toBe(MONDAY_9)
    // Away on Monday (closed from Monday 00:00 until Tuesday 00:00): asked on Saturday, it opens on Tuesday at 09:00.
    expect(ask([closed(57 * HOUR, 81 * HOUR)], DAY)).toBe(TUESDAY_9)
    // Away until Monday 12:00: it opens at noon, in the middle of office hours, the moment the change ends.
    expect(ask([closed(57 * HOUR, 69 * HOUR)], DAY)).toBe(69 * HOUR)
    expect(ask([closed(57 * HOUR, 69 * HOUR)], 68 * HOUR)).toBe(69 * HOUR)
    // Away until Monday 20:00, after the office has closed: Tuesday 09:00.
    expect(ask([closed(57 * HOUR, 77 * HOUR)], 60 * HOUR)).toBe(TUESDAY_9)
    // A later change wins while both are in force: closed for the whole run, but working all hours from Sunday 12:00 to Sunday 18:00.
    expect(ask([closed(0), always(45 * HOUR, 51 * HOUR)], HOUR)).toBe(45 * HOUR)
    expect(ask([closed(0), always(45 * HOUR, 51 * HOUR)], 52 * HOUR)).toBeNull()
    // Two changes that end at the same moment, and one that begins as the other ends.
    expect(ask([closed(3 * HOUR, 70 * HOUR), closed(60 * HOUR, 70 * HOUR)], 4 * HOUR)).toBe(70 * HOUR)
    expect(ask([closed(3 * HOUR, 60 * HOUR), closed(60 * HOUR, 70 * HOUR)], 4 * HOUR)).toBe(70 * HOUR)
  })

  it('a change that closes the shape from the very moment the office opens: no hour until the change ends, where the engine goes on', () => {
    const switchedOff = (from: number): ScenarioChange => ({ target: { node: 'reviewer' }, set: { hours: 'closed' }, from, until: 93 * HOUR })
    /** When the engine begins the first visit after Friday's last. */
    const goesOn = (run: FactoryRun): number | undefined => spansOf(run, { at: 'reviewer', kind: 'work' }).map((span) => span.start).find((start) => start >= 2 * HOUR)
    // Switched off from Monday 09:00 to Tuesday 12:00 (93 h in): the office opens on Monday and the reviewer does not.
    const { graph, run, reviewer } = weekendRun({ changes: [switchedOff(MONDAY_9)], lasts: 5 * DAY })
    expect(goesOn(run)).toBe(93 * HOUR)
    // Asked on Saturday, a second before the change begins, as it begins, and on Monday afternoon.
    expect([20 * HOUR, MONDAY_9 - 1, MONDAY_9, 70 * HOUR].map((time) => opensAt(reviewer, run, graph, time))).toEqual([93 * HOUR, 93 * HOUR, 93 * HOUR, 93 * HOUR])
    // Switched off a second later, the reviewer opens with the office, for that second: the engine begins a visit then.
    const late = weekendRun({ changes: [switchedOff(MONDAY_9 + 1)], lasts: 5 * DAY })
    expect(goesOn(late.run)).toBe(MONDAY_9)
    expect([20 * HOUR, MONDAY_9 - 1].map((time) => opensAt(late.reviewer, late.run, late.graph, time))).toEqual([MONDAY_9, MONDAY_9])
    expect([MONDAY_9, MONDAY_9 + 1].map((time) => opensAt(late.reviewer, late.run, late.graph, time))).toEqual([null, 93 * HOUR])
  })

  it('reads the turns of several changes in the order of time, in whatever order the scenario lists them', () => {
    const closed = (from: number, until: number): ScenarioChange => ({ target: { node: 'reviewer' }, set: { hours: 'closed' }, from, until })
    const always = (from: number, until: number): ScenarioChange => ({ target: { node: 'reviewer' }, set: { hours: 'always' }, from, until })
    // Two changes, the later one listed first: away on Monday until 12:15, and working all hours from Saturday 12:15 to Sunday 00:15.
    const SATURDAY = 21 * HOUR + 900
    const SUNDAY = 33 * HOUR + 900
    const MONDAY_NOON = 69 * HOUR + 900
    const { graph, run, reviewer } = weekendRun({ changes: [closed(57 * HOUR, MONDAY_NOON), always(SATURDAY, SUNDAY)] })
    // Asked on Friday at 20:00 it opens on Saturday, where the change listed last begins; asked on Sunday at 07:00, on Monday when the one listed first ends.
    expect(opensAt(reviewer, run, graph, 5 * HOUR)).toBe(SATURDAY)
    expect(opensAt(reviewer, run, graph, 40 * HOUR)).toBe(MONDAY_NOON)
    // The engine's own record says the same: the first visit after Friday's closing and the first after Sunday 00:15 begin at those moments.
    const begun = spansOf(run, { at: 'reviewer', kind: 'work' }).map((span) => span.start)
    expect(begun.find((start) => start >= 2 * HOUR)).toBe(SATURDAY)
    expect(begun.find((start) => start >= SUNDAY)).toBe(MONDAY_NOON)
    // Four changes that never hold at once, listed in the order of time, latest first and mixed: every answer is
    // the same, from a day before the run to ten days in, and so is how long the shape was open.
    const inOrder = [always(20 * HOUR + 900, 26 * HOUR), closed(66 * HOUR + 1800, 71 * HOUR), closed(100 * HOUR, 120 * HOUR + 2700), always(150 * HOUR, 151 * HOUR)]
    const told = weekendRun({ changes: inOrder })
    expect(opensAt(told.reviewer, told.run, told.graph, 5 * HOUR)).toBe(20 * HOUR + 900)
    for (const listed of [[...inOrder].reverse(), [inOrder[2], inOrder[0], inOrder[3], inOrder[1]]]) {
      const other = weekendRun({ changes: listed })
      let closedMoments = 0
      for (let time = -DAY; time < 10 * DAY; time += 900) {
        const said = opensAt(other.reviewer, other.run, other.graph, time)
        expect(said, `at ${time}`).toBe(opensAt(told.reviewer, told.run, told.graph, time))
        if (said !== null) closedMoments++
      }
      expect(closedMoments).toBeGreaterThan(500)
      for (const to of [DAY, 70 * HOUR, 5 * DAY, 10 * DAY]) expect(openSeconds(other.reviewer, other.run, other.graph, to), `to ${to}`).toBe(openSeconds(told.reviewer, told.run, told.graph, to))
    }
  })

  it('counts the changes of the what-if the run was made with, and none for a run of the factory as drawn', () => {
    const { graph, reviewer } = overAWeekend()
    const told = scenario({
      load: 'stream',
      clock: { day: 4, hour: 15, lasts: 3 * DAY },
      changes: [{ target: { node: 'reviewer' }, set: { hours: 'closed' }, from: 57 * HOUR, until: 81 * HOUR }],
      whatIfs: [{ id: 'all-hours', name: 'Works all hours', about: '', changes: [{ target: { node: 'reviewer' }, set: { hours: 'always' } }] }],
    })
    // The scenario's own change: away on Monday.
    expect(opensAt(reviewer, simulate(graph, told), graph, DAY)).toBe(90 * HOUR)
    // With the what-if, whose changes come after the scenario's own and hold for the whole run: never closed.
    const tried = simulate(graph, told, { whatIf: 'all-hours' })
    expect([DAY, 60 * HOUR].map((time) => opensAt(reviewer, tried, graph, time))).toEqual([null, null])
    // As drawn: the office's hours and nothing else.
    expect(opensAt(reviewer, simulate(graph, told, { asDrawn: true }), graph, DAY)).toBe(MONDAY_9)
  })

  it('agrees with a scan of every minute, at every quarter of an hour from a day before the run to ten days in, with four changes of hours on the way', () => {
    const { graph, run, reviewer } = weekendRun({
      changes: [
        { target: { node: 'reviewer' }, set: { hours: 'always' }, from: 20 * HOUR + 900, until: 26 * HOUR },
        { target: { node: 'reviewer' }, set: { hours: 'closed' }, from: 66 * HOUR + 1800, until: 71 * HOUR },
        { target: { node: 'reviewer' }, set: { hours: 'closed' }, from: 100 * HOUR, until: 120 * HOUR + 2700 },
        { target: { node: 'reviewer' }, set: { hours: 'always', workers: 2 }, from: 150 * HOUR, until: 151 * HOUR },
      ],
    })
    let closedMoments = 0
    for (let time = -DAY; time < 10 * DAY; time += 900) {
      const said = opensAt(reviewer, run, graph, time)
      if (takesWork(reviewer, run, graph, time)) {
        expect(said, `open at ${time}`).toBeNull()
        continue
      }
      closedMoments++
      // Every change and every office hour here falls on a whole minute, so the scan finds the very second.
      expect(said, `closed at ${time}`).toBe(scanForOpening(reviewer, run, graph, time))
      // Closed at every moment up to it, and open at it.
      expect(takesWork(reviewer, run, graph, said as number), `at ${said}`).toBe(true)
      expect(takesWork(reviewer, run, graph, (said as number) - 1), `a second before ${said}`).toBe(false)
    }
    expect(closedMoments).toBeGreaterThan(500)
  })
})

describe('openSeconds: how long a shape was open from the start of the run to a moment', () => {
  const graphOf = (spec: CaseSpec) => factory(spec.shapes, spec.connectors, spec.inner)

  it('counts the office’s hours for a shape that keeps them, all of the time for one that is always open, none for one that is closed', () => {
    const { graph, run, reviewer } = overAWeekend()
    const tickets = graph.stations.get('tickets') as Station
    // Friday 15:00 to Monday 15:00: two hours on Friday and six on Monday.
    expect(run.ended).toBe(3 * DAY)
    expect(openSeconds(reviewer, run, graph, run.ended)).toBe(8 * HOUR)
    expect(openSeconds(tickets, run, graph, run.ended)).toBe(3 * DAY)
    // Moment by moment: Friday 16:00, Friday 17:00, Sunday noon, Monday 09:00, Monday 10:30.
    expect([HOUR, 2 * HOUR, 45 * HOUR, 66 * HOUR, 67.5 * HOUR].map((to) => openSeconds(reviewer, run, graph, to))).toEqual([HOUR, 2 * HOUR, 2 * HOUR, 2 * HOUR, 3.5 * HOUR])
    // Nothing before the run begins, and no moment that is not one.
    expect([0, -HOUR, NaN].map((to) => openSeconds(reviewer, run, graph, to))).toEqual([0, 0, 0])
    // Past the end of the run it goes on by the same hours: to Monday 17:00, and to the Friday after at 15:00 (a whole week: forty hours).
    expect(openSeconds(reviewer, run, graph, 74 * HOUR)).toBe(10 * HOUR)
    expect(openSeconds(reviewer, run, graph, 7 * DAY)).toBe(40 * HOUR)
    const shut = factory(
      [
        { id: 'tickets', role: 'source', by: 'system', makes: 'task' },
        { id: 'shut', by: 'code', workers: 1, takes: 60, hours: 'closed' },
      ],
      [{ id: 'to-shut', from: 'tickets', to: 'shut' }],
    )
    const stalled = simulate(shut, scenario({ clock: { lasts: DAY } }))
    expect(openSeconds(shut.stations.get('shut') as Station, stalled, shut, DAY)).toBe(0)
  })

  it('five working days of office hours are forty hours: what "for each hour it was open" is counted over', () => {
    const graph = graphOf(lineWithReviewer())
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 5 * DAY } }))
    const reviewer = graph.stations.get('reviewer') as Station
    // Monday 09:00 to Saturday 09:00.
    expect(openSeconds(reviewer, run, graph, run.ended)).toBe(40 * HOUR)
    expect(openSeconds(graph.stations.get('agent') as Station, run, graph, run.ended)).toBe(5 * DAY)
    // The reviewer reads for twenty minutes: three an hour at the most, and all of the forty hours at work.
    expect(run.stations.reviewer.finished / (openSeconds(reviewer, run, graph, run.ended) / HOUR)).toBeCloseTo(3, 0)
  })

  it('follows the changes in force, each for as long as it holds', () => {
    const spec = closedByChange()
    const graph = graphOf(spec)
    const gate = graph.stations.get('gate') as Station
    const run = simulate(graph, scenario(spec.scenario))
    // Always open but for the 900 s it is closed by the change, from 100 s to 1,000 s.
    expect([50, 100, 500, 1000, 1120, 5000].map((to) => openSeconds(gate, run, graph, to))).toEqual([50, 100, 100, 100, 220, 4100])
    // A reviewer who works all hours from Friday 17:00 to Saturday 01:00 and is away on Monday morning until noon.
    const changed = weekendRun({
      changes: [
        { target: { node: 'reviewer' }, set: { hours: 'always', workers: 3 }, from: 2 * HOUR, until: 10 * HOUR },
        { target: { node: 'reviewer' }, set: { hours: 'closed' }, from: 60 * HOUR, until: 69 * HOUR },
        { target: { node: 'reviewer' }, set: { budget: 40 }, from: 4 * HOUR },
      ],
    })
    // Friday 15:00 to 17:00 by the office, eight hours by the change, then Monday 12:00 to 15:00 by the office.
    expect(openSeconds(changed.reviewer, changed.run, changed.graph, changed.run.ended)).toBe((2 + 8 + 3) * HOUR)
    expect(openSeconds(changed.reviewer, changed.run, changed.graph, 6 * HOUR)).toBe(6 * HOUR)
    // As drawn the changes do not count; with a what-if they do, for the whole run.
    const asDrawn = simulate(changed.graph, changed.told, { asDrawn: true })
    expect(openSeconds(changed.reviewer, asDrawn, changed.graph, asDrawn.ended)).toBe(8 * HOUR)
    const tried = weekendRun({ whatIfs: [{ id: 'all-hours', name: 'Works all hours', about: '', changes: [{ target: { node: 'reviewer' }, set: { hours: 'always' } }] }] })
    const withIt = simulate(tried.graph, tried.told, { whatIf: 'all-hours' })
    expect(openSeconds(tried.reviewer, withIt, tried.graph, withIt.ended)).toBe(3 * DAY)
  })

  it('is what `busy` is counted over: the time worked, over those at work times the time the shape was open', () => {
    for (const [spec, ids] of [
      [lineWithReviewer(), ['agent', 'model', 'reviewer']],
      [batchWithInbox(), ['step', 'reviewer']],
    ] as const) {
      const graph = graphOf(spec)
      const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 5 * DAY } }))
      for (const id of ids) {
        const station = graph.stations.get(id) as Station
        const row = run.stations[id]
        expect(row.busy, id).not.toBeNull()
        expect(row.busy as number, id).toBeCloseTo(Math.min(1, row.worked / (station.workers * openSeconds(station, run, graph, run.ended))), 12)
      }
    }
  })

  it('agrees with a count of the open minutes, with changes of hours on the way', () => {
    const { graph, run, reviewer } = weekendRun({
      lasts: 6 * DAY,
      changes: [
        { target: { node: 'reviewer' }, set: { hours: 'always' }, from: 20 * HOUR + 900, until: 26 * HOUR },
        { target: { node: 'reviewer' }, set: { hours: 'closed' }, from: 66 * HOUR + 1800, until: 71 * HOUR },
        { target: { node: 'reviewer' }, set: { hours: 'closed' }, from: 100 * HOUR, until: 120 * HOUR + 2700 },
      ],
    })
    for (const to of [DAY, 2 * DAY + 1234, 70 * HOUR, 5 * DAY, run.ended]) {
      let minutes = 0
      for (let minute = 0; minute + 60 <= to; minute += 60) if (takesWork(reviewer, run, graph, minute + 30)) minutes++
      // The last minute may be cut by the moment asked about.
      const told = openSeconds(reviewer, run, graph, to)
      expect(Math.abs(told - minutes * 60), `to ${to}`).toBeLessThanOrEqual(60)
    }
  })
})

describe('openCost: what the run spent on work that was not finished', () => {
  const graphOf = (spec: CaseSpec) => factory(spec.shapes, spec.connectors, spec.inner)
  /** The same sum from the items alone: what every item of a piece of work cost, for the pieces of work whose last item has not ended. */
  const fromItems = (run: FactoryRun): { open: number; ended: number } => {
    const out = { open: 0, ended: 0 }
    for (const root of casesOf(run)) {
      let last = root
      for (let hops = 0; hops < 1000 && last.fate === 'merged' && last.into !== null; hops++) last = run.items[last.into]
      const cost = run.items.filter((item) => item.case === root.case).reduce((sum, item) => sum + item.cost, 0)
      if (last.ended === null) out.open += cost
      else out.ended += cost
    }
    return out
  }

  it('is nothing where all that started has ended, whatever it cost and however it ended', () => {
    const line = graphOf(lineWithReviewer())
    const one = simulate(line, scenario())
    expect(one.totals).toMatchObject({ started: 1, done: 1, open: 0 })
    expect(one.totals.cost).toBeGreaterThan(0.9)
    expect(openCost(one, line, readRun(one, line))).toBe(0)
    // Three done and three ended over budget: failed work has ended, and what it cost is not open.
    const spec = budgetSpent()
    const graph = graphOf(spec)
    const run = simulate(graph, scenario(spec.scenario))
    expect(run.totals).toMatchObject({ done: 3, failed: 3, open: 0, cost: 6 })
    expect(openCost(run, graph, readRun(run, graph))).toBe(0)
  })

  it('is the cost of every piece of work still open when the record ends, its calls included, and with the rest adds up to what the run cost', () => {
    const graph = graphOf(lineWithReviewer())
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 5 * DAY } }))
    const reader = readRun(run, graph)
    const open = openCost(run, graph, reader)
    // Most of the week's tickets are still in line for the reviewer: each has cost an agent's visit and three calls of the model.
    expect(run.totals.open).toBeGreaterThan(run.totals.done)
    expect(open).toBeGreaterThan(run.totals.cost / 2)
    expect(open).toBeLessThan(run.totals.cost)
    const sums = fromItems(run)
    expect(open).toBeCloseTo(sums.open, 9)
    expect(open + sums.ended).toBeCloseTo(run.totals.cost, 9)
    // The calls are in it: the open pieces of work that have left the agent cost $0.99 each, 0.90 for the visit and three calls at 0.03.
    const waiting = reader.cases().filter((one) => one.fate === 'open' && one.at === 'reviewer')
    expect(waiting.length).toBeGreaterThan(100)
    for (const one of waiting) expect(one.cost).toBeCloseTo(0.99, 9)
    expect(open).toBeGreaterThanOrEqual(waiting.length * 0.99 - 1e-9)
  })

  it('reads a light record as a full one, and a record cut short at any moment', () => {
    const graph = graphOf(batchWithInbox())
    for (const detail of ['full', 'light'] as const) {
      for (const lasts of [3 * HOUR, DAY, 5 * DAY]) {
        const run = simulate(graph, scenario({ load: 'stream', clock: { lasts } }), { detail })
        const open = openCost(run, graph, readRun(run, graph))
        const sums = fromItems(run)
        expect(open, `${detail} ${lasts}`).toBeCloseTo(sums.open, 9)
        expect(open + sums.ended, `${detail} ${lasts}`).toBeCloseTo(run.totals.cost, 9)
      }
    }
    // The two records tell one sum, call by call or added to the visit.
    const full = simulate(graph, scenario({ load: 'stream', clock: { lasts: DAY } }))
    const light = simulate(graph, scenario({ load: 'stream', clock: { lasts: DAY } }), { detail: 'light' })
    expect(openCost(light, graph, readRun(light, graph))).toBeCloseTo(openCost(full, graph, readRun(full, graph)), 9)
  })

  it('counts a machine’s hours and a batch with the piece of work they belong to', () => {
    // A computer that costs $36 an hour (a cent a second), used for 100 s by each of three tasks; the run is cut at 150 s.
    const spec = waitForMachine()
    spec.shapes = spec.shapes.map((shape) => (shape.id === 'computer' ? { ...shape, costPerHour: 36 } : shape))
    const graph = graphOf(spec)
    const run = simulate(graph, scenario({ ...spec.scenario, clock: { lasts: 150 } }))
    // The first is done and has paid its computer; the second has it and pays when it gives it back; the third is held.
    expect(run.totals).toMatchObject({ done: 1, open: 2 })
    expect(run.totals.cost).toBeCloseTo(1, 9)
    expect(openCost(run, graph, readRun(run, graph))).toBe(0)
    const whole = simulate(graph, scenario(spec.scenario))
    expect(whole.totals.cost).toBeCloseTo(3, 9)
    expect(openCost(whole, graph, readRun(whole, graph))).toBe(0)
    // Three orders that cost $2 each to take in, held for a fourth that has not come when the record ends.
    const batch = waitForBatch()
    batch.shapes = [batch.shapes[0], { id: 'intake', label: 'Intake', by: 'code', takes: 5, cost: 2 }, ...batch.shapes.slice(1)]
    batch.connectors = [
      { id: 'a', from: 'src', to: 'intake' },
      { id: 'a2', from: 'intake', to: 'pack' },
      { id: 'b', from: 'pack', to: 'out' },
    ]
    const packer = graphOf(batch)
    const cut = simulate(packer, scenario({ ...batch.scenario, clock: { lasts: 300 } }))
    expect(cut.totals).toMatchObject({ started: 3, open: 3, cost: 6 })
    expect(openCost(cut, packer, readRun(cut, packer))).toBe(6)
    // Whole: the four go on as one and are done.
    const done = simulate(packer, scenario(batch.scenario))
    expect(done.totals).toMatchObject({ started: 4, done: 4, open: 0, cost: 8 })
    expect(openCost(done, packer, readRun(done, packer))).toBe(0)
  })
})
