import { describe, expect, it } from 'vitest'
import type { FactoryRun } from '../../model/types'
import { callsMade } from './mapEntries.testkit'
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

describe('the names in the list of all work', () => {
  it('makes the capital of a kind\'s name once, however many pieces of work ended as that kind', () => {
    const run = flowing(300)
    const reader = readRun(run, line)
    const made = callsMade(String.prototype, 'toUpperCase', () => reader.cases())
    expect(reader.cases().length).toBeGreaterThanOrEqual(290)
    expect(made).toBe(new Set(reader.cases().map((one) => one.endedAs)).size)
  })

  it('names a piece of work by the kind it ended as, with a capital, and its number in the order of entering', () => {
    const run = flowing(40)
    const cases = readRun(run, line).cases()
    expect(cases.length).toBeGreaterThanOrEqual(39)
    cases.forEach((one, at) => {
      const said = line.kinds.get(one.endedAs)?.name ?? one.endedAs
      expect([one.number, one.name, one.born]).toEqual([at + 1, `${said.charAt(0).toUpperCase()}${said.slice(1)} ${at + 1}`, run.items.find((item) => item.id === one.case)?.born])
    })
  })
})
