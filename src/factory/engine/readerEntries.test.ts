import { describe, expect, it } from 'vitest'
import type { FactoryRun } from '../../model/types'
import { entriesMade } from './mapEntries.testkit'
import { readRun } from './reader'
import { simulate } from './simulate'
import { factory, scenario } from './testkit'
import type { FactoryGraph } from './types'

/** A source that sends a piece of work every minute through one shape to an end. */
const line: FactoryGraph = factory(
  [{ id: 'in', role: 'source', every: 60 }, { id: 'a', takes: 30, workers: 4 }, { id: 'end' }],
  [
    { id: 'e1', from: 'in', to: 'a' },
    { id: 'e2', from: 'a', to: 'end' },
  ],
)
const flowing = (pieces: number): FactoryRun => simulate(line, scenario({ load: 'stream', clock: { lasts: pieces * 60 } }))

describe('what reading a record lays out', () => {
  it('makes no entry of a Map for a piece of work or for a span', () => {
    const [few, many] = [flowing(300), flowing(900)]
    expect(many.items.length - few.items.length).toBeGreaterThanOrEqual(590)
    expect(many.spans.length - few.spans.length).toBeGreaterThanOrEqual(1_000)
    const made = (run: FactoryRun): number => entriesMade(() => readRun(run, line))
    expect(made(many)).toBe(made(few))
  })

  it('reads the items and the spans of one piece of work in the order of the record', () => {
    const run = flowing(40)
    const reader = readRun(run, line)
    for (const caseId of [0, 17, 39]) {
      const one = reader.caseOf(caseId)
      expect(one.items).toEqual(run.items.filter((item) => item.case === caseId))
      expect(one.spans).toEqual(run.spans.filter((span) => span.case === caseId))
      expect(one.spans.length).toBeGreaterThan(0)
    }
    expect(reader.caseOf(4_000)).toEqual({ items: [], spans: [] })
  })
})
