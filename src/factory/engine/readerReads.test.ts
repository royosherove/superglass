import { describe, expect, it } from 'vitest'
import type { FactoryRun } from '../../model/types'
import { readRun } from './reader'
import { simulate } from './simulate'
import { factory, scenario } from './testkit'
import type { FactoryGraph } from './types'

/** A source that sends a piece of work every minute through two shapes to an end. */
const line: FactoryGraph = factory(
  [{ id: 'in', role: 'source', every: 60 }, { id: 'a', takes: 30, workers: 4 }, { id: 'b', takes: 20, workers: 4 }, { id: 'end' }],
  [
    { id: 'e1', from: 'in', to: 'a' },
    { id: 'e2', from: 'a', to: 'b' },
    { id: 'e3', from: 'b', to: 'end' },
  ],
)

/** The record with every item and span behind a counter of how often a field of it is read. */
function counted(run: FactoryRun): { run: FactoryRun; reads: Record<string, number> } {
  const reads: Record<string, number> = {}
  const behind = <T extends object>(thing: T, what: string): T =>
    new Proxy(thing, {
      get(target, key, receiver) {
        if (typeof key === 'string') reads[`${what}.${key}`] = (reads[`${what}.${key}`] ?? 0) + 1
        return Reflect.get(target, key, receiver)
      },
    })
  return { run: { ...run, items: run.items.map((item) => behind(item, 'item')), spans: run.spans.map((span) => behind(span, 'span')) }, reads }
}

describe('what indexing a record reads', () => {
  it('reads when a span starts and when an item is born once each for its index', () => {
    const made = simulate(line, scenario({ load: 'stream', clock: { lasts: 200 * 60 } }))
    expect([made.items.length >= 190, made.spans.length >= 900]).toEqual([true, true])
    const { run, reads } = counted(made)
    readRun(run, line)
    expect(reads['item.born']).toBe(made.items.length)
    // Once each for the index; the end of the record is read from its last few spans besides.
    expect(reads['span.start']).toBeGreaterThanOrEqual(made.spans.length)
    expect(reads['span.start']).toBeLessThan(made.spans.length * 1.1)
  })

  it('tells the same picture of the record behind the counters as of the record itself', () => {
    const made = simulate(line, scenario({ load: 'stream', clock: { lasts: 60 * 60 } }))
    const plain = readRun(made, line)
    const behind = readRun(counted(made).run, line)
    for (const time of [0, 600, 1_800, made.ended]) expect(behind.frameAt({ at: 'time', time, glide: 0 })).toEqual(plain.frameAt({ at: 'time', time, glide: 0 }))
    expect(behind.cases()).toEqual(plain.cases())
  })
})
