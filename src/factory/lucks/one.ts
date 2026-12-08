import type { FactoryRun, Scenario } from '../../model/types'
import { readRun, simulate } from '../engine'
import type { FactoryGraph, RunReader, SimulateOptions } from '../engine'
import { verdict } from '../simulate'
import type { LuckSummary } from './types'

/**
 * One luck (the owner's feature "lucks"): a run worked out, read and summed up, and the record let go. Pure.
 */

/** A wait of a minute: with none anywhere in the run, nothing waits (10.3). */
const MINUTE = 60

/**
 * What a record came to, as a summary. The one maker of a summary: the verdict reads the spans and the pieces of
 * work, so it is made where the record is.
 */
export function summaryFrom(run: FactoryRun, graph: FactoryGraph, reader: RunReader): LuckSummary {
  const said = verdict(run, graph, reader)
  const at = run.totals.bottleneck
  const row = at === null ? undefined : run.stations[at]
  let some = false
  for (const station of Object.values(run.stations)) {
    if (station.longestWait >= MINUTE) {
      some = true
      break
    }
  }
  return {
    seed: run.seed,
    id: run.id,
    stopped: run.stopped,
    ended: run.ended,
    detail: run.detail ?? 'full',
    verdict: { kind: said.kind, tone: said.tone, at: said.at ?? null, ...(said.more !== undefined ? { more: true as const } : {}) },
    totals: run.totals,
    checks: run.checks.map((check) => ({ value: check.value, passed: check.passed })),
    waits: { at, longestLine: row?.longestLine ?? 0, longestWait: row?.longestWait ?? 0, some },
  }
}

/** One luck: the run of these options worked out to its end, summed up, and the record let go. The luck is `options.seed`. */
export function summaryOf(graph: FactoryGraph, scenario: Scenario, options: SimulateOptions): LuckSummary {
  const run = simulate(graph, scenario, options)
  return summaryFrom(run, graph, readRun(run, graph))
}
