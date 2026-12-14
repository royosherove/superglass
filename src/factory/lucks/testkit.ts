import type { RunTotals } from '../../model/types'
import type { LuckSummary } from './types'

/**
 * For the tests of "lucks": a summary written out by hand, so that a form of a sentence no fixture of the
 * engine reaches (a made-up kind of verdict, a run that outgrew a limit) can be held. Used by tests only.
 */

/** How long a slice is reckoned to take, in ms: what ./work.ts says of `SLICE_EVENTS`, a slice of the heaviest shipped load. */
const SLICE_MS = 15

/** How many slices have room in this many ms. */
export const slicesIn = (ms: number): number => Math.floor(ms / SLICE_MS)

const TOTALS: RunTotals = {
  started: 20,
  done: 10,
  failed: 0,
  dropped: 0,
  open: 10,
  leadTime: { typical: 600, slow: 1200 },
  time: { working: 100, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 } as RunTotals['time'],
  escaped: 0,
  cost: 10,
  tokens: 1000,
  costPerDone: 1,
  peopleTime: 0,
  touches: 0,
  laps: 0,
  bottleneck: null,
}

export interface LuckSpec {
  kind: string
  at?: string | null
  tone?: LuckSummary['verdict']['tone']
  stopped?: LuckSummary['stopped']
  ended?: number
  totals?: Partial<RunTotals>
  /** What each expectation got: true met, false not met, null cannot be said. */
  passed?: Array<boolean | null>
  /** The verdict has a second sentence under its first. */
  more?: true
}

/** One luck, written out: by default it keeps up, with 10 of 20 done; the seed makes its cost its own, so no two are the same. */
export function luck(seed: number, spec: LuckSpec): LuckSummary {
  return {
    seed,
    id: `r_${seed}`,
    stopped: spec.stopped ?? 'timeUp',
    ended: spec.ended ?? 28_800,
    detail: 'full',
    verdict: { kind: spec.kind, tone: spec.tone ?? (spec.kind === 'keepsUp' || spec.kind === 'littleToSpare' || spec.kind === 'allDone' ? 'good' : 'warn'), at: spec.at ?? null, ...(spec.more ? { more: true as const } : {}) },
    totals: { ...TOTALS, cost: 10 + seed / 100, ...spec.totals },
    checks: (spec.passed ?? []).map((passed) => ({ value: passed === null ? null : 1, passed })),
    waits: { at: null, longestLine: 0, longestWait: 0, some: false },
  }
}

/** So many lucks from `first` on, each by `spec(seed)`. */
export function lucks(first: number, count: number, spec: (seed: number) => LuckSpec): LuckSummary[] {
  return Array.from({ length: count }, (_, index) => luck(first + index, spec(first + index)))
}
