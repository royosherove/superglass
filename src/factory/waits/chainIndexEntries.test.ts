import { describe, expect, it } from 'vitest'
import type { FactoryRun } from '../../model/types'
import { readRun, simulate } from '../engine'
import type { FactoryGraph } from '../engine'
import { entriesMade } from '../engine/mapEntries.testkit'
import { factory, scenario } from '../engine/testkit'
import { heldLongest, waitingAt } from './chain'

/** A source that sends a piece of work every minute to a shape that takes two minutes for each with one worker: its line grows. */
const slow: FactoryGraph = factory(
  [{ id: 'in', role: 'source', every: 60 }, { id: 'a', takes: 120, workers: 1 }, { id: 'end' }],
  [
    { id: 'e1', from: 'in', to: 'a' },
    { id: 'e2', from: 'a', to: 'end' },
  ],
)
const piling = (pieces: number): FactoryRun => simulate(slow, scenario({ load: 'stream', clock: { lasts: pieces * 60 } }))

describe('what the index of the waits lays out', () => {
  it('makes no entry of a Map for a piece of work', () => {
    const [few, many] = [piling(300), piling(900)]
    const more = many.items.length - few.items.length
    expect(more).toBeGreaterThanOrEqual(590)
    // Asked of the first second, where one piece of work is under way: what is counted is the index of the whole record.
    const made = (run: FactoryRun): number => {
      const reader = readRun(run, slow)
      return entriesMade(() => waitingAt(run, slow, reader, 1))
    }
    expect(made(many) - made(few)).toBeLessThan(more / 8)
  })

  it('tells the same waits of a piece of work as the spans of the record have', () => {
    const run = piling(60)
    const reader = readRun(run, slow)
    for (const caseId of [3, 30, 58]) {
      const waits = run.spans.filter((span) => span.case === caseId && span.kind === 'wait' && span.end - span.start > 0)
      const told = heldLongest(run, slow, reader, caseId, 4)
      expect(waits.length).toBe(1)
      expect(told.map((wait) => [wait.at, wait.cases])).toEqual([['a', [caseId]]])
    }
    expect(heldLongest(run, slow, reader, 4_000, 4)).toEqual([])
    const midway = waitingAt(run, slow, reader, run.ended / 2)
    expect(midway.waits.map((wait) => wait.at)).toEqual(['a'])
    expect(midway.waits[0].cases.length).toBeGreaterThan(5)
  })
})
