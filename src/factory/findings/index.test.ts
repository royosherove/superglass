import { describe, expect, it } from 'vitest'
import type { FactoryRun } from '../../model/types'
import { readRun, simulate } from '../engine'
import type { FactoryGraph, RunReader } from '../engine'
import type { Constraint } from '../waits'
import { factory, scenario } from '../engine/testkit'
import { findingsOf, THRESHOLDS } from './index'
import type { RunFinding, RunFindingCode } from './index'

/**
 * The contract of the findings about a run (docs/design/ai-factory-spec.md, 10.5): the names, the signature
 * and the rules of thumb. What each code finds is tested beside the code that finds it.
 */

/** Every code of the union, once: a missing or an extra key does not compile. */
const EVERY_CODE: Record<RunFindingCode, true> = {
  endedBadly: true,
  notMet: true,
  stopped: true,
  waitsMost: true,
  stillOpen: true,
  heldMachine: true,
  wentRound: true,
  escaped: true,
  secondLine: true,
  hasRoom: true,
  keepsPlace: true,
  hourWorth: true,
  openMoney: true,
}

/** The signature of 10.5: an export that takes or gives anything else does not compile. */
const find: (run: FactoryRun, graph: FactoryGraph, reader: RunReader, opts?: { caseId?: number; constraint?: Constraint }) => RunFinding[] = findingsOf

describe('findings about a run', () => {
  it('holds the rules of thumb of 10.5, in one object, the two added for the verdict, and the eight of what work waits for', () => {
    expect(THRESHOLDS).toEqual({
      differs: 0.01,
      mostFails: 0.5,
      behindShare: 0.1,
      behindMin: 5,
      behindGrowth: 1.5,
      behindOpen: 0.5,
      busy: 0.85,
      lineShare: 0.1,
      heldMachine: 3600,
      roundShare: 0.1,
      // The eight of what work waits for and the bottleneck (ai-factory-toc.md, T9.5).
      standsStill: 60,
      ties: 5,
      signs: 24,
      hasRoom: 1 / 3,
      allThrough: 0.9,
      aboutOneSize: 2 / 3,
      catchesLittle: 0.05,
      keepsPlace: 0.5,
    })
  })

  it('has thirteen codes: the eight of 10.5, and the five about the bottleneck', () => {
    expect(Object.keys(EVERY_CODE)).toHaveLength(13)
  })

  it('takes the bottleneck of the run: of a run where nothing happened the list is the same with it and without it', () => {
    const graph = factory([], [])
    const run = simulate(graph, scenario())
    const constraint: Constraint = { none: null, at: 'a', seenAt: null, kind: 'tooFew', rule: false, limits: 'done', share: 0.5, closedShare: 0, also: null, second: 'b', room: ['c'], moment: 0, usual: false }
    expect(find(run, graph, readRun(run, graph), { constraint })).toEqual(find(run, graph, readRun(run, graph)))
    const none: RunFinding = { id: 'f', code: 'secondLine', level: 'hint', say: '', play: 'startLess' }
    expect(none.play).toBe('startLess')
  })

  it('finds nothing in a run where nothing happened', () => {
    const graph = factory([], [])
    const run = simulate(graph, scenario())
    expect(find(run, graph, readRun(run, graph))).toEqual([])
    expect(find(run, graph, readRun(run, graph), { caseId: 0 })).toEqual([])
  })
})
