import type { ID, Seconds, StationId, WorkKindId } from '../../../model/types'

/** Work handed from one team to another at one shape, in a run. */
export interface PairInRun {
  /** The two teams, by their keys (`teamOf`). */
  from: string
  to: string
  /** The shape of the receiving team the work arrives at. */
  at: StationId
  /** The connectors the work took. */
  connectors: ID[]
  /** How many pieces crossed, and how many of them came the same way again. */
  times: number
  cameBack: number
  /** The wait until the receiving team begins: the typical one, the slow one, and all of them added up. */
  typical: Seconds
  slow: Seconds
  waitedInAll: Seconds
  /** The kinds of work that crossed, the kind of most pieces first. */
  kinds: WorkKindId[]
  /** The calls between the two teams and the typical time to an answer; left out in a run that keeps no calls. */
  asks?: number
  answeredIn?: Seconds
}

export interface BetweenInRun {
  pairs: PairInRun[]
  /** How many pieces crossed between teams in all, and how long they waited in all. */
  crossed: number
  waited: Seconds
  /** True for a run that keeps no calls: `asks` is then left out of every pair. */
  light: boolean
}
