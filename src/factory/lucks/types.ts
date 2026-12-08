import type { Tone } from '../../model/factory'
import type { FactoryRun, ID, RunTotals, Seconds, StationId } from '../../model/types'
import type { SimulateOptions } from '../engine'

/**
 * Many lucks at once (the feature "lucks"): the load of a scenario worked out
 * under forty runs beside the stage, so that a verdict can say how often it holds. These are the types of the
 * pure half: what one luck came to, what was asked, and the count of many. Pure: the server imports them.
 */

/** How many lucks are counted: always the same forty, the scenario's own luck and the 39 after it. */
export const LUCKS = 40

/**
 * What one luck came to: ids and numbers, never a sentence and never the record (a shape's name can change
 * without the run changing, and a record is up to 2.8 MB). Under 2 KB as JSON.
 */
export interface LuckSummary {
  /** The luck: the seed the run was worked out with. */
  seed: number
  /**
   * The record's id. It is a hash of what was ASKED (the scenario's whole text included), so equal ids prove
   * the same run and unequal ids prove nothing: the proof is what the run came to.
   */
  id: ID
  stopped: FactoryRun['stopped']
  /** How long the run went on: the length the verdict says ("done in 3.3 days"). */
  ended: Seconds
  detail: 'full' | 'light'
  /**
   * The verdict of this luck: which sentence of 10.5 it is, its tone and the shape it names. Never its words.
   * `more`: it has a second sentence under its first ("2 an hour arrive there, 1.4 an hour leave."), which is
   * a line more on the card; not there where it has none.
   */
  verdict: { kind: string; tone: Tone; at: StationId | null; more?: true }
  totals: RunTotals
  /** What each expectation of the scenario got, in the scenario's order. `passed` null: the measure cannot be said. */
  checks: Array<{ value: number | null; passed: boolean | null }>
  /**
   * What the row "Waits most" reads: the shape work waited at for longest in total, the longest its line got,
   * its longest single wait, and whether any wait anywhere in the run reached a minute (with none, "nothing waits").
   */
  waits: { at: StationId | null; longestLine: number; longestWait: Seconds; some: boolean }
}

/** What names one run of a list: a luck's key is its seed. */
export type RunKey = number | string

/** One run to work out: the options the engine is asked with, under a key of the asker's. */
export interface RunAsk {
  key: RunKey
  options: SimulateOptions
}

/**
 * The groups a count is said in, from the worst standing to the best. One group is one clause of the sentence:
 * "keeps up" holds the lucks that keep up and those that keep up with little to spare.
 */
export type LuckGroupId =
  | 'cannotSay'        // the run outgrew a limit of the engine
  | 'stalled'          // stops moving
  | 'nothingFinished'  // nothing finishes
  | 'mostFails'        // most of the work fails
  | 'fallsBehind'      // falls behind
  | 'timeUp'           // not done in time
  | 'nothingArrives'   // nothing arrives
  | 'tooShort'         // is too short to tell
  | 'other'            // a kind of verdict this table does not name: ends another way
  | 'someFails'        // everything ended, and some of it failed
  | 'keepsUp'          // keeps up, with little to spare or not
  | 'allDone'          // everything is done

/** The lucks of one group, and what its clause says of them. */
export interface LuckGroup {
  id: LuckGroupId
  /** Its lucks, by number. */
  seeds: number[]
  /** The shapes the verdicts of its lucks name, the most common first (of two alike, the one first met by number). Empty where its words name none. */
  shapes: Array<{ at: StationId; seeds: number[] }>
  /** How many of its lucks keep up with little to spare (the group "keeps up" alone; 0 elsewhere). */
  little: number
}

/** One expectation over the lucks: on which it is met, on which not, and on which it cannot be said. */
export interface LuckCheck {
  met: number[]
  notMet: number[]
  unknown: number[]
}

/** The least, the most and the middle of one number over the lucks that have it (the middle: the twentieth of forty in that number's own order). */
export interface LuckRange {
  least: number
  most: number
  middle: number
  /** How many lucks have the number. */
  count: number
}

/** The numbers of the card's rows a tally keeps the range of. */
export type LuckRangeId = 'ended' | 'started' | 'done' | 'failed' | 'open' | 'leadTypical' | 'leadSlow' | 'peopleTime' | 'costPerDone' | 'cost' | 'tokens' | 'escaped'

/** The count of many lucks of one load. */
export interface LuckTally {
  /** How many lucks are counted (a run in which nothing takes part is no luck's doing and is not counted). */
  of: number
  /** The first luck and the last, by number: "runs 1 to 40". */
  first: number
  last: number
  /** True when every luck came to the same totals: nothing here is left to chance, and nothing is said. */
  same: boolean
  /** The groups that have a luck, from the worst standing to the best. */
  groups: LuckGroup[]
  /** Each expectation of the scenario, in its order. */
  checks: LuckCheck[]
  ranges: Record<LuckRangeId, LuckRange | null>
  /** The lucks in the one order of the product, the worst first. */
  order: number[]
  /** What each luck came to, in the order of the seeds. */
  summaries: LuckSummary[]
}

/** Where one luck stands among those counted. */
export type LuckStanding =
  | { place: 'worst' | 'typical' | 'best' }
  /** Better than so many of the lucks counted. */
  | { place: 'betterThan'; n: number }
  /** Not one of the lucks counted. */
  | { place: 'none' }

/**
 * Which number a what-if is set against "No what-if" by: the first of six that holds. `ground`: the what-if
 * sends more work, or the most common verdict's count is another, so what "No what-if" came to is said instead
 * of a number. `same`: on no luck does any of the four numbers differ. Then the four numbers, in this order:
 * how much of what gets done is flawed, how much gets done, the cost for each one done, the lead time.
 */
export type PairRow = 'ground' | 'same' | 'flawed' | 'done' | 'cost' | 'leadTime'

/**
 * A what-if beside "No what-if" over the same lucks, counted luck by luck: on one luck the run with the what-if
 * has the arrivals, the failures and the times of the run without it, so "more", "less" and "the same" are of a
 * luck against itself, never two counts set side by side.
 */
export interface LuckPair {
  /** How many lucks both counts have. */
  of: number
  row: PairRow
  /**
   * The lucks on which the row's number is more with the what-if than with none, less, the same, and on which
   * it cannot be said (nothing was done in one of the two runs). All empty for `ground`.
   */
  more: number[]
  less: number[]
  same: number[]
  unknown: number[]
}

/** Why no count is made of a run in which luck plays a part. */
export type LucksWhy =
  | 'fault'     // a fault was dropped in by hand
  | 'alone'     // the diagram inside, run by itself
  | 'unproven'  // the run could not be worked out again as it stands
