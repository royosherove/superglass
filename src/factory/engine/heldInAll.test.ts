import { describe, expect, it } from 'vitest'
import type { FactoryRun } from '../../model/types'
import { ENGINE_LIMITS, simulate, startSimulation } from './simulate'
import { DAY, factory, recordFaults, scenario, spansOf } from './testkit'
import type { ConnectorSpec } from './testkit'
import type { FactoryGraph } from './types'

/**
 * Work that is held: a run ends as too big once it has held more pieces of work than a run takes
 * (`ENGINE_LIMITS.held`) to gather a batch or to wait for their other parts, and says at which shape.
 */

const MOST = ENGINE_LIMITS.held
const WHAT = 'pieces of work held to gather a batch or to wait for their other parts'
const SAID = `This run is too big to work out whole: it has more than ${MOST.toLocaleString('en-US')} ${WHAT}`

const flow = (id: string, from: string, to: string): ConnectorSpec => ({ id, from, to })
const day = scenario({ load: 'stream', clock: { lasts: DAY } })
const lastSaid = (run: FactoryRun): string => run.marks[run.marks.length - 1].say
const heldAt = (run: FactoryRun, at: string): number => spansOf(run, { at, kind: 'hold' }).length

/** A source that sends `every` seconds into a shape that gathers `gathers`, a second shape, and an end. */
const batches = (every: number, gathers: number): FactoryGraph =>
  factory(
    [{ id: 'in', role: 'source', every }, { id: 'a', takes: 30, workers: 2_000, gathers }, { id: 'b', takes: 10, workers: 2_000 }, { id: 'end' }],
    [flow('e1', 'in', 'a'), flow('e2', 'a', 'b'), flow('e3', 'b', 'end')],
  )

/** A source whose work goes two ways at once and is one piece of work again at `join`. */
const parts = (every: number): FactoryGraph =>
  factory(
    [{ id: 'in', role: 'source', every }, { id: 'both', sends: 'all' }, { id: 'quick', takes: 1, workers: 2_000 }, { id: 'slow', takes: 20, workers: 2_000 }, { id: 'join', joins: true }, { id: 'end' }],
    [flow('e1', 'in', 'both'), flow('e2', 'both', 'quick'), flow('e3', 'both', 'slow'), flow('e4', 'quick', 'join'), flow('e5', 'slow', 'join'), flow('e6', 'join', 'end')],
  )

/** Ended at the count of held work, with the record whole up to there and smaller than its own limits. */
function expectEndedHeld(run: FactoryRun, graph: FactoryGraph): void {
  expect([run.stopped, lastSaid(run).startsWith(SAID)]).toEqual(['tooBig', true])
  expect(run.ended).toBeLessThan(DAY)
  expect(run.items.length).toBeLessThan(2 * MOST + 4_000)
  expect(run.spans.length).toBeLessThan(8 * MOST)
  expect(recordFaults(run, graph)).toEqual([])
}

describe('work held in all', () => {
  it('holds its number', () => {
    expect(MOST).toBe(250_000)
  })

  it('ends a day of fifty arrivals a second at a shape that gathers the most a file may', () => {
    const graph = batches(0.02, 100_000)
    const run = simulate(graph, day)
    expectEndedHeld(run, graph)
    // The piece of work that fills a batch is held for no time, which leaves no stretch of time in the record.
    expect(heldAt(run, 'a')).toBe(MOST - Math.floor(MOST / 100_000))
  })

  it('ends the same day at a shape that gathers an everyday batch', () => {
    const graph = batches(0.02, 10_000)
    expectEndedHeld(simulate(graph, day), graph)
  })

  it('ends the same run in slices, as a server works it out', () => {
    const graph = batches(0.02, 100_000)
    const simulation = startSimulation(graph, day)
    let slices = 0
    while (!simulation.done && slices++ < 1_000) simulation.advance(Infinity, 2_000)
    expectEndedHeld(simulation.run, graph)
  })

  it('ends a day of work that waits for its other part at a join', () => {
    const graph = parts(0.02)
    const run = simulate(graph, day, { limits: { held: 2_000 } })
    expect([run.stopped, recordFaults(run, graph)]).toEqual(['tooBig', []])
    expect(lastSaid(run)).toBe(`This run is too big to work out whole: it has more than 2,000 ${WHAT}, most of them at join (2,000). It stopped here. Try a shorter time, or fewer arrivals at join.`)
  })

  it('leaves the largest batch a file may ask for as it is worked out with no such count', () => {
    const graph = factory([{ id: 'in', role: 'source', by: 'system' }, { id: 'a', takes: 30, gathers: 100_000 }, { id: 'end' }], [flow('e1', 'in', 'a'), flow('e2', 'a', 'end')])
    const all = scenario({ load: 'stream', starts: [{ at: { node: 'in' }, when: 0, count: 100_000 }] })
    const run = simulate(graph, all)
    expect([run.stopped, run.totals.done]).toEqual(['finished', 100_000])
    expect(run).toEqual(simulate(graph, all, { limits: { held: Infinity } }))
  })

  it('leaves a day of everyday batches as it is worked out with no such count', () => {
    const graph = batches(60, 20)
    const run = simulate(graph, day)
    expect([run.stopped, run.totals.started]).toEqual(['timeUp', DAY / 60 + 1])
    expect(run).toEqual(simulate(graph, day, { limits: { held: Infinity } }))
  })

  it('says at which shape most of the work was held, how much, and what to try', () => {
    expect(lastSaid(simulate(batches(1, 50), day, { limits: { held: 500 } }))).toBe(`This run is too big to work out whole: it has more than 500 ${WHAT}, most of them at a (500). It stopped here. Try a shorter time, or fewer arrivals at a.`)
  })

  it('says the shape that held the most where no one shape held most of the work', () => {
    const lines = ['one', 'two', 'three']
    const graph = factory(
      lines.flatMap((name) => [{ id: `in-${name}`, role: 'source' as const, every: 1 }, { id: name, takes: 5, workers: 100, gathers: 50 }]),
      lines.map((name) => flow(`e-${name}`, `in-${name}`, name)),
    )
    expect(lastSaid(simulate(graph, day, { limits: { held: 500 } }))).toBe(`This run is too big to work out whole: it has more than 500 ${WHAT}, the most of them at one (168). It stopped here. Try a shorter time, or fewer arrivals at one.`)
  })
})
