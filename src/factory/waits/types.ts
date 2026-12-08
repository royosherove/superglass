import type { FactoryRun, ID, LinkId, RunSummary, Seconds, StationId } from '../../model/types'
import type { FactoryGraph, RunReader } from '../engine'

/**
 * What work waits for (ai-factory-toc.md, T2 and T9.1): the types of the one reader of a run that says where work
 * stands still, why, and what it waits for at the end of its chain; and of the rule that names the bottleneck
 * (T4.1). The contract of that chapter: a name or a type here changes only through the lead.
 */

/** Why work stands still, at the shape where its chain ends. */
export type WaitCause = 'full' | 'closed' | 'machine' | 'answer' | 'parts' | 'batch' | 'timer' | 'crash' | 'budget'

/**
 * How a wait ends (T2.1). 'at': at `until`, which may lie after `run.ended`. 'open': the record ends first and no
 * hour says when. 'working': the run is still being worked out and the wait reaches the edge. 'never': the run
 * stalled.
 */
export type WaitEnd = 'at' | 'open' | 'working' | 'never'

/** Work that stands still at a shape for something elsewhere. */
export interface Wait {
  /** Where. */
  at: StationId
  /** Why. */
  cause: WaitCause
  /** In line (hatched), or held, its place kept through an ask included (dotted). */
  line: boolean
  /** The pieces of work, the oldest first. */
  cases: readonly number[]
  /** Since when the oldest stands here. */
  since: Seconds
  /** What it keeps meanwhile: its own place (then `at` is among them), the lender of its machine. */
  keeps: readonly StationId[]
  /** The end of the chain; null: nothing holds it but time (somebody is at work on it, a unit starts). */
  end: StationId | null
  /** The connectors on the way, in order; none: no connector ties the two. */
  via: readonly LinkId[]
  /** The shapes on the way, in order. */
  through: readonly StationId[]
  ends: WaitEnd
  /** With 'at' alone: when the first goes on. */
  until: Seconds | null
  /** With 'at' alone: where the first goes on to. */
  then: StationId | null
  /** "Probably": splits inside one another. */
  guess: boolean
  /**
   * Held for the rest of a batch: how many the shape gathers into one, at that moment. Held for the other parts:
   * how many parts the oldest piece of work is of at this join, those held here and those still to come.
   * Absent where the record does not have it.
   */
  of?: number
  /** Held for the other parts: how many parts of the oldest piece of work are still to come. */
  missing?: number
  /**
   * All the pieces of work that stand still at this shape for the same end at that moment, the bar of T2.1 aside:
   * the number that is said beside a "waits" sign and on its card. `cases` has those
   * whose wait is told. Absent where a budget stops a shape: nothing is held there.
   */
  standing?: number
  /**
   * Where the reader answered at a doorway because of `scope` and the chain ends inside the closed shape the work
   * stands in (`at` is its doorway; `end` is `at`, or null): the shape inside where it ends, of the oldest piece
   * of work. With `end` null, where somebody is at work on what it waits for (the missing part of a join inside,
   * the answer to an ask, the unit that starts): nothing on the stage says that place, so `through` cannot; else
   * the shape inside that holds it up. The card then begins "Inside:" (T2.4).
   */
  inner?: StationId
  /**
   * The front of ALL that stand here for the same end, where some of it stands under the bar of T2.1 (`standing`
   * is more than `cases` has, or an older part of work that is told stands under it and moves the front): since
   * when the oldest of them stands, and the three oldest pieces of work, the oldest first, each piece once and
   * since its oldest part: what the same wait says when it is asked with no bar. `since` and `cases` are of the
   * waits that are told, and the front of a line, which goes on soonest, is what the bar leaves out: a card that
   * says "the first for …" and three names says these. Absent where nothing stands under
   * the bar, or only what leaves the front as it is: `since` and the first three of `cases` say it.
   */
  first?: { since: Seconds; cases: readonly number[] }
}

/**
 * A shape that holds work up. `from`: the shapes whose work waits for it; `has`: the pieces of work that have its
 * places or its units. `free`: when the next place or unit comes free, where the record has that moment.
 */
export interface Stop {
  at: StationId
  cause: WaitCause
  cases: number
  from: readonly StationId[]
  has: readonly number[]
  ends: WaitEnd
  until: Seconds | null
  free: Seconds | null
  /**
   * All the pieces of work that stand still for this shape at that moment, the bar of T2.1 aside: the number that
   * is said beside a sign. `cases` counts those whose wait is told. Absent at a budget.
   */
  standing?: number
  /** The shape inside that holds the work up, where the reader answered at a doorway because of `scope`. */
  inner?: StationId
  /** A budget that is the whole drawing's (its shape stands in no zone): every shape is stopped, and none carries a sign of its own. */
  whole?: true
}

/** Everything that stands still at one moment of a run, and what holds it up. */
export interface Waiting {
  time: Seconds
  waits: readonly Wait[]
  stops: readonly Stop[]
}

/** The card of a wait: a title, and three lines at the most (T6.3). */
export interface WaitCard {
  title: string
  lines: readonly string[]
}

/** What a sentence about a wait is said from. */
export interface SayContext {
  run: FactoryRun
  graph: FactoryGraph
  reader: RunReader
}

/** What a bottleneck is, in this run's numbers (T4.1). */
export type ConstraintKind = 'hours' | 'onPurpose' | 'keepsPlace' | 'budget' | 'laps' | 'limit' | 'noWayOn' | 'tooFew' | 'burst' | 'never'

/** The bottleneck of a run, or why none is said (T4.1). */
export interface Constraint {
  /** Why no bottleneck is said (rows 1, 2, 6 and 7 of T4.1); null: one is, at `at`. */
  none: null | 'lead' | 'nothing' | 'keepsUp' | 'unknown'
  /**
   * The bottleneck: the end of the chain. With 'keepsUp': the shape most of the waiting is for, never called the
   * bottleneck; null when no wait is a tenth.
   */
  at: StationId | null
  /** Where its line is seen, when that is another shape; in row 4 the verdict's shape. */
  seenAt: StationId | null
  kind: ConstraintKind | null
  /** A rule with no shortage in it: on purpose, the budget, a cap, a limit. Never hours or a kept place (T4.1). */
  rule: boolean
  /** 'done' exactly when `none` is null. */
  limits: 'done' | 'leadTime'
  /** Of all lead time. */
  share: number
  /** Of the waiting where its line is seen. */
  closedShare: number
  /** A wait of about one size (T4.1, row 6). */
  also: { at: StationId; kind: ConstraintKind; share: number } | null
  second: StationId | null
  room: readonly StationId[]
  moment: Seconds
  usual: boolean
}

/**
 * A row of the runtime's trail (T9.4): a whole record of the scenario's load that the runtime has held since the
 * drawing last changed, with where its bottleneck was. `whatIf`: the what-if it was run with; null: none.
 * `ground`: a fingerprint of the scenario's own changes, so the rows of an earlier round can be told.
 *
 * T9.4 lists it under the run store, which keeps the trail (`useRun.tried`) and passes this type on. It is
 * declared here, in a folder with no store and no scene in it, because the view's pure half reads the trail
 * (`triedRows`) and the server compiles that half.
 */
export interface TriedRun {
  whatIf: ID | null
  name: string
  ground: string
  summary: RunSummary
  constraint: Constraint | null
  /** The shape the what-if changes, where it changes exactly one: what `sayPace`'s "Tried: … here" is looked up by. Absent: none, or more than one. */
  at?: StationId
  /** The run was a trial of "Prove it" that is taken out of the scenario again: whoever puts the trial on the stage says so, and a trial is told by this, never by its name's "Trial: ". Absent: no trial. */
  trial?: true
}
