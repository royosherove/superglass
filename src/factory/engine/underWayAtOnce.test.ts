import { describe, expect, it } from 'vitest'
import type { FactoryRun } from '../../model/types'
import { ENGINE_LIMITS, simulate, startSimulation } from './simulate'
import { DAY, factory, mostUnderWay, recordFaults, scenario } from './testkit'
import type { ConnectorSpec, ShapeSpec } from './testkit'
import type { FactoryGraph } from './types'

/**
 * Work that piles up: a run ends as too big once more pieces of work and calls are under way at one moment than
 * a run takes (`ENGINE_LIMITS.alive`), and says so. Work that waits is few stretches of time a piece, so the
 * limits of the record's size answer long after it.
 */

const MOST = ENGINE_LIMITS.alive
const SAID = `This run is too big to work out whole: it has more than ${MOST.toLocaleString('en-US')} pieces of work and calls under way at once`

const flow = (id: string, from: string, to: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, ...more })
const day = scenario({ load: 'stream', clock: { lasts: DAY } })
const lastSaid = (run: FactoryRun): string => run.marks[run.marks.length - 1].say

/** A source that sends `every` seconds, two shapes that take their time with four at once, and an end. */
const line = (every: number): FactoryGraph =>
  factory(
    [{ id: 'in', role: 'source', every }, { id: 'a', takes: 30, workers: 4 }, { id: 'b', takes: 10, workers: 4 }, { id: 'end' }],
    [flow('e1', 'in', 'a'), flow('e2', 'a', 'b'), flow('e3', 'b', 'end')],
  )

/** Ended at the count of work under way, with the record whole up to there. */
function expectEndedPiledUp(run: FactoryRun, graph: FactoryGraph): void {
  expect([run.stopped, lastSaid(run).startsWith(SAID)]).toEqual(['tooBig', true])
  expect(mostUnderWay(run)).toBe(MOST)
  expect(run.ended).toBeLessThan(DAY)
  expect(recordFaults(run, graph)).toEqual([])
}

describe('work under way at once', () => {
  it('holds its number', () => {
    expect(MOST).toBe(125_000)
  })

  it('ends a day of a source that sends far more often than its line can take, long before the record is large', () => {
    const graph = line(0.0864)
    const run = simulate(graph, day)
    expectEndedPiledUp(run, graph)
    expect(run.items.length).toBeLessThan(MOST + 2_000)
    expect(run.spans.length).toBeLessThan(4 * MOST)
  })

  it('ends the same run in slices, as the stage works it out', () => {
    const graph = line(0.0864)
    const simulation = startSimulation(graph, day)
    let slices = 0
    while (!simulation.done && slices++ < 1_000) simulation.advance(Infinity, 2_000)
    expectEndedPiledUp(simulation.run, graph)
  })

  it('leaves the same drawing with a lighter source as it is worked out with no such count', () => {
    const graph = line(60)
    const run = simulate(graph, day)
    expect([run.stopped, run.totals.started]).toEqual(['timeUp', DAY / 60 + 1])
    expect(run).toEqual(simulate(graph, day, { limits: { alive: Infinity } }))
  })

  it('ends a day of many sources that send into one slow shape', () => {
    const sources = Array.from({ length: 200 }, (_, index): ShapeSpec => ({ id: `in${index}`, role: 'source', every: 20 }))
    const graph = factory([...sources, { id: 'slow', takes: 600, workers: 2 }], sources.map((source, index) => flow(`e${index}`, source.id, 'slow')))
    expectEndedPiledUp(simulate(graph, day), graph)
  })

  it('ends a day of work that comes back to a shape lap after lap while more arrives', () => {
    const graph = factory(
      [{ id: 'in', role: 'source', every: 0.5 }, { id: 'try', takes: 5, workers: 3, laps: 1_000 }, { id: 'look', takes: 1, workers: 3, outcomes: { again: 0.99, done: 0.01 } }, { id: 'end' }],
      [flow('e1', 'in', 'try'), flow('e2', 'try', 'look'), flow('back', 'look', 'try', { on: 'again' }), flow('e3', 'look', 'end', { on: 'done' })],
    )
    expectEndedPiledUp(simulate(graph, day), graph)
  })

  it('ends a day of work that waits three diagrams deep', () => {
    const inside = (next: string | undefined): { shapes: ShapeSpec[]; connectors: ConnectorSpec[] } => ({
      shapes: [{ id: 'first' }, { id: 'room', takes: 120, workers: 1, ...(next ? { inside: next } : {}) }],
      connectors: [flow('in', 'first', 'room')],
    })
    const graph = factory(
      [{ id: 'in', role: 'source', every: 0.2 }, { id: 'outer', inside: 'one' }, { id: 'end' }],
      [flow('e1', 'in', 'outer'), flow('e2', 'outer', 'end')],
      { one: inside('two'), two: inside('three'), three: inside(undefined) },
    )
    expectEndedPiledUp(simulate(graph, day), graph)
  })

  it('says at which shape most of the work waits, how much, and what to try there', () => {
    const run = simulate(line(0.0864), day, { limits: { alive: 500 } })
    expect(lastSaid(run)).toBe('This run is too big to work out whole: it has more than 500 pieces of work and calls under way at once, most of them waiting at a (496). It stopped here. Try a shorter time, fewer arrivals, or more at once at a.')
  })

  it('says the longest line where no one shape holds most of the work', () => {
    const sources = ['one', 'two', 'three'].flatMap((name): ShapeSpec[] => [{ id: `in-${name}`, role: 'source', every: 1 }, { id: name, takes: 600, workers: 1 }])
    const graph = factory(sources, ['one', 'two', 'three'].map((name) => flow(`e-${name}`, `in-${name}`, name)))
    expect(lastSaid(simulate(graph, day, { limits: { alive: 500 } }))).toBe(
      'This run is too big to work out whole: it has more than 500 pieces of work and calls under way at once, the longest line of them waiting at one (167). It stopped here. Try a shorter time, fewer arrivals, or more at once at one.',
    )
  })

  it('names no shape where the work under way waits at none', () => {
    const graph = factory([{ id: 'in', role: 'source', every: 1 }, { id: 'long', takes: DAY }], [flow('e1', 'in', 'long')])
    expect(lastSaid(simulate(graph, day, { limits: { alive: 500 } }))).toBe('This run is too big to work out whole: it has more than 500 pieces of work and calls under way at once. It stopped here. Try a shorter time, or fewer arrivals.')
  })

  it('counts the calls a piece of work makes with the work', () => {
    const graph = factory(
      [{ id: 'in', role: 'source', by: 'system' }, { id: 'agent', takes: 60 }, { id: 'model', takes: 600, workers: 1 }],
      [flow('e1', 'in', 'agent'), { id: 'ask', from: 'agent', to: 'model', role: 'call', carries: 'tool-call' }],
    )
    const all = scenario({ load: 'stream', starts: [{ at: { node: 'in' }, when: 0, count: MOST / 2 + 1 }] })
    const run = simulate(graph, all)
    expect([run.stopped, lastSaid(run).startsWith(SAID)]).toEqual(['tooBig', true])
    expect(simulate(graph, { ...all, starts: [{ at: { node: 'in' }, when: 0, count: 50 }] }).stopped).not.toBe('tooBig')
  })
})
