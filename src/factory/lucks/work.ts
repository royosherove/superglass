import type { Scenario } from '../../model/types'
import { readRun, startSimulation } from '../engine'
import type { FactoryGraph } from '../engine'
import { summaryFrom } from './one'
import type { LuckSummary, RunAsk, RunKey } from './types'

/**
 * Many runs, one at a time (the owner's feature "lucks"): the one loop the worker, the page with no worker, a
 * test and the server all call, each with its own pause. Pure: no page, no store, no timer of its own.
 */

/** How many events of the engine one slice of a run is: about 15 ms of the heaviest shipped load. */
export const SLICE_EVENTS = 2000

export interface CountHow {
  /** Once a run: its key and what it came to; null where the engine could not work the run out. */
  each: (key: RunKey, summary: LuckSummary | null) => void
  /** Awaited between two slices and between two runs: where the caller gives way to whatever else waits. */
  pause?: () => Promise<void> | void
  /** Asked between two slices: true lets the run in hand go and ends the work. */
  dropped?: () => boolean
  /** How many events a slice is; `SLICE_EVENTS` when not said. */
  slice?: number
}

/**
 * Works these runs out, one at a time and each in slices, and answers each with its summary; a record is let go
 * the moment it is summed up. Answers true when every run was worked out, false when the work was dropped.
 */
export async function countRuns(graph: FactoryGraph, scenario: Scenario, asks: readonly RunAsk[], how: CountHow): Promise<boolean> {
  const slice = how.slice ?? SLICE_EVENTS
  for (const ask of asks) {
    if (how.dropped?.()) return false
    let summary: LuckSummary | null = null
    try {
      const simulation = startSimulation(graph, scenario, ask.options)
      for (;;) {
        simulation.advance(Infinity, slice)
        if (simulation.done) break
        if (how.pause) await how.pause()
        if (how.dropped?.()) return false
      }
      summary = summaryFrom(simulation.run, graph, readRun(simulation.run, graph))
    } catch {
      // A run the engine cannot work out has no summary: whoever asked decides what that means.
      summary = null
    }
    how.each(ask.key, summary)
    if (how.pause) await how.pause()
  }
  return !how.dropped?.()
}
