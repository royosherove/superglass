import { describe, expect, it } from 'vitest'
import { tooLarge } from '../../testing/tooLarge'
import { readFactory, readRun, simulate } from '../engine'
import { scenario } from '../engine/testkit'
import { findingsOf } from './findings'

const stream = scenario({ load: 'stream', clock: { lasts: 3600 } })
const found = (opening: number): string[] => {
  const graph = readFactory(tooLarge(opening))
  const run = simulate(graph, stream)
  return findingsOf(run, graph, readRun(run, graph)).map((finding) => finding.code)
}

describe('the findings of a run, of a drawing too large to run', () => {
  it('do not say that the run grew too big: nothing was run', () => {
    expect(found(300)).toEqual([])
  })

  it('are as they were with one shape fewer opening the diagram', () => {
    expect(found(299)).toEqual([])
  })
})
