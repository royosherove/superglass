import { describe, expect, it } from 'vitest'
import type { FactoryRun, Seconds } from '../../model/types'
import { countingList } from '../../testing/countingList'
import { readFactory, readRun, simulate } from '../engine'
import type { FactoryGraph } from '../engine'
import { factoryDoc, HOUR, scenario } from '../engine/testkit'
import { waitingAt } from './chain'

/**
 * The index of a record (chain.ts) on records in which thousands of pieces of work wait at once, made by the
 * product's engine: tickets arrive for two hours in front of one reviewer who is slower than they come.
 */

interface Line {
  run: FactoryRun
  graph: FactoryGraph
}

/** Tickets every `every` seconds for two hours, and one reviewer who takes `takes` seconds for each. */
function lineOf(every: Seconds, takes: Seconds): Line {
  const doc = factoryDoc(
    [
      { id: 'tickets', role: 'source', every },
      { id: 'reviewer', workers: 1, takes, hours: 'always' },
    ],
    [{ id: 'to-review', from: 'tickets', to: 'reviewer' }],
  )
  const graph = readFactory(doc)
  return { run: simulate(graph, scenario({ load: 'stream', clock: { lasts: 2 * HOUR } })), graph }
}

/** How often the index reads a span or an item of the record, and how many of them the record has: the same figures on every machine. */
function readsOfIndex({ run, graph }: Line): { reads: number; entries: number } {
  let reads = 0
  const counted: FactoryRun = { ...run, spans: countingList(run.spans, () => reads++), items: countingList(run.items, () => reads++) }
  const reader = readRun(counted, graph)
  reads = 0
  waitingAt(counted, graph, reader, 0)
  return { reads, entries: run.spans.length + run.items.length }
}

/** A reviewer who never comes to the end of a ticket within the two hours: every ticket but the first waits where the record ends. */
const NEVER_DONE = 100 * HOUR

describe('the index of a record takes steps in line with the record', () => {
  it('where work piles up and none of it ends: twice the tickets, twice the record, and at the most 2.2 times the reads', () => {
    const [once, twice] = [readsOfIndex(lineOf(0.9, NEVER_DONE)), readsOfIndex(lineOf(0.45, NEVER_DONE))]
    expect(twice.entries / once.entries).toBeCloseTo(2, 1)
    expect(twice.reads / once.reads, `${once.reads} reads for ${once.entries} entries, ${twice.reads} for ${twice.entries}`).toBeLessThanOrEqual(2.2)
  })

  it('where a line of thousands grows and is worked off: twice the tickets, twice the record, and at the most 2.2 times the reads', () => {
    const [once, twice] = [readsOfIndex(lineOf(0.9, 1.35)), readsOfIndex(lineOf(0.45, 0.675))]
    expect(twice.entries / once.entries).toBeCloseTo(2, 1)
    expect(twice.reads / once.reads, `${once.reads} reads for ${once.entries} entries, ${twice.reads} for ${twice.entries}`).toBeLessThanOrEqual(2.2)
  })
})

describe('a moment of a record in which thousands wait at once', () => {
  it('tells the tickets the record has waiting at the reviewer, at 24 moments of a line that grows and is worked off', () => {
    const { run, graph } = lineOf(0.9, 1.35)
    const reader = readRun(run, graph)
    for (let n = 0; n < 24; n++) {
      const time = (run.ended * (n + 0.5)) / 24
      const waiting = new Set(run.spans.filter((span) => span.kind === 'wait' && span.at === 'reviewer' && span.start <= time && time < span.end).map((span) => span.case))
      const told = new Set(waitingAt(run, graph, reader, time, { least: 0 }).waits.flatMap((wait) => (wait.at === 'reviewer' ? wait.cases : [])))
      expect(waiting.size, `no ticket waits at ${time}`).toBeGreaterThan(0)
      expect(told, `the tickets told as waiting at ${time}`).toEqual(waiting)
    }
  })
})
