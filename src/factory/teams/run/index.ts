import type { FactoryRun, Seconds } from '../../../model/types'
import type { FactoryGraph } from '../../engine'
import { betweenOfRun } from './inRun'
import type { BetweenInRun } from './types'

/**
 * What a run says of the hand-offs between teams: how often work crossed from one team to another, at which
 * shape, and how long it waited there for the receiving team to begin (./inRun.ts has the rules). The lens
 * "Teams" asks it for its legend (`../lens.ts`), the lens's badge for one shape (./badge.ts), Observe's look
 * "Hand-offs between teams" (./look.ts) and the texts (./runWords.ts). Every sentence is ./runWords.ts.
 */
export type { BetweenInRun, PairInRun } from './types'

/** The hand-offs between teams of a run, up to the moment `until` (the whole run when it is left out); null with no run. */
export function betweenInRun(run: FactoryRun | null, graph: FactoryGraph, until?: Seconds): BetweenInRun | null {
  return run ? betweenOfRun(run, graph, until) : null
}
