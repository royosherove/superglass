import type { Tried } from '../../../../factory/bottleneck'
import { MEASURES } from '../../../../factory/engine'
import type { FactoryGraph } from '../../../../factory/engine'
import type { Constraint } from '../../../../factory/waits'
import { formatCount, formatMeasure, formatShare } from '../../../../factory/words'
import type { FactoryRun, ID, RunTotals, StationId } from '../../../../model/types'
import { markOf } from '../panel/model'

/**
 * The dock "Tried" as data (ai-factory-toc.md, T3.5): the product's one table of runs. Its rows are the view's
 * pure half's (`triedRows`: "No what-if", every what-if of the scenario with the numbers the runtime's trail
 * has for it, the trials of "Prove it", the rounds before); this file says each row's cells, each compared with
 * "No what-if", and sorts the rows into the table's three parts. Pure: no React, no store. Every number goes
 * through `src/factory/words/`, a measure's name is `MEASURES`', and what counts as better is the one rule of a
 * gain (`gained`).
 */

/** The table's title (T3.5), and what stands beside it. */
export const TRIED_TITLE = 'Tried'
export const TRIED_COMPARED = 'each compared with no what-if'
/** A row whose what-if has no whole record in the trail yet. */
export const NOT_RUN_YET = 'not run yet in this session'
/** The fold of the trials of "Prove it" that are in no file. */
export const TRIALS_TITLE = 'Trials'
/** The last column where no bottleneck was named in that run. */
export const NO_BOTTLENECK = 'none'

/** The columns, in their order: "Tried", five measures by their own names, "Bottleneck". */
export const COLUMNS: readonly string[] = [TRIED_TITLE, MEASURES.done.name, MEASURES.leadTime.name, MEASURES.open.name, MEASURES.cost.name, MEASURES.escaped.name, 'Bottleneck']

export type Gain = 'more' | 'same' | 'less'

/** The cells of a row that has numbers. */
export interface Cells {
  /** "108", "97 of 150" when what started differs from "No what-if", "· 31 failed" when any failed. */
  done: string
  leadTime: string
  open: string
  cost: string
  /** A count, and with any its share of what was done: "5, 4.6%". */
  escaped: string
  /** Where the bottleneck was in that run: "Reviewers", "still Reviewers", "moved to Coding agents", "none". Empty: not read. */
  bottleneck: string
}

export interface DockRow {
  /** Unique in the table. */
  key: string
  /** The what-if of the file a press puts on the stage; null for "No what-if" and for a trial. */
  whatIf: ID | null
  /** "No what-if" itself: a press puts it on the stage too. */
  none: boolean
  name: string
  agent: boolean
  /** This row's run is the one on the stage. */
  staged: boolean
  /** Null: "not run yet in this session". */
  cells: Cells | null
  /** Better or worse than "No what-if" by the one rule; null: the row it is compared with, or nothing to compare. */
  gain: Gain | null
  /**
   * Which cell carries the triangle: the number that went the way the triangle says (`markOf`). Done where a
   * bottleneck limits what gets done; Lead time where the run keeps up, and there Done for a row that is worse
   * because it finished a smaller share of its work while its lead time did not rise, and Still open for one
   * that is worse because it falls behind where "No what-if" kept up.
   */
  on: 'done' | 'leadTime' | 'open'
  /**
   * Which way that cell's number went beside "No what-if": the triangle points that way, as the mark beside "was"
   * on the card does (10.3), and its tone says better or worse. Null: nothing to compare, or the same number.
   */
  went: 'up' | 'down' | null
}

export interface DockTable {
  /**
   * How many rows this round's table has, "No what-if" and the trials among them: what stands beside the title.
   * T3.2 draws "Tried 5" as the view opens on the example with four what-ifs, when only "No what-if" has numbers.
   */
  count: number
  now: readonly DockRow[]
  /** The trials of "Prove it" of this round: under the fold "Trials". */
  trials: readonly DockRow[]
  /** The rounds before, the one just before first: each under the line that names its ground. */
  before: ReadonlyArray<{ say: string; rows: readonly DockRow[] }>
}

function nameOf(run: Pick<FactoryRun, 'names'> | null, graph: FactoryGraph, id: StationId): string {
  const station = graph.stations.get(id)
  if (station) return station.label.trim() || station.concept || station.nodeId
  return run?.names?.[id]?.trim() || 'a shape that is no longer in the drawing'
}

/** The shape a run's bottleneck is at; null where none limits what gets done. */
function at(c: Constraint | null): StationId | null {
  return c && c.none === null ? c.at : null
}

/**
 * Where the bottleneck was in a run, beside the run it is compared with (T3.5): the shape's name for the run
 * everything is compared with; "still Reviewers" and "moved to Coding agents" for the others; "none" where no
 * bottleneck limits what gets done. Empty while that run's bottleneck was not read.
 */
export function bottleneckWords(c: Constraint | null, base: Constraint | null, isBase: boolean, graph: FactoryGraph, run: Pick<FactoryRun, 'names'> | null): string {
  if (c === null) return ''
  const here = at(c)
  if (here === null) return NO_BOTTLENECK
  const name = nameOf(run, graph, here)
  if (isBase || base === null) return name
  const was = at(base)
  if (was === null) return name
  return was === here ? `still ${name}` : `moved to ${name}`
}

/** What a run got done, as the column says it (T3.5). */
export function doneWords(totals: RunTotals, base: RunTotals | null): string {
  const done = base !== null && base.started !== totals.started ? `${formatCount(totals.done)} of ${formatCount(totals.started)}` : formatCount(totals.done)
  return totals.failed > 0 ? `${done} · ${formatCount(totals.failed)} failed` : done
}

/** What escaped, as a count and as a share of what was done (T4.3: never the one without the other). */
export function escapedWords(totals: RunTotals): string {
  if (totals.escaped <= 0 || totals.done <= 0) return formatCount(totals.escaped)
  return `${formatCount(totals.escaped)}, ${formatShare(totals.escaped / totals.done)}`
}

function cellsOf(row: Tried, base: Tried | null, graph: FactoryGraph, run: Pick<FactoryRun, 'names'> | null): Cells | null {
  const totals = row.totals
  if (totals === null) return null
  const isBase = row === base
  return {
    done: doneWords(totals, isBase ? null : (base?.totals ?? null)),
    // No time to say where nothing was done: the cell stands empty rather than show a made-up number.
    leadTime: totals.leadTime === null ? '' : formatMeasure('leadTime', totals.leadTime.typical),
    open: formatMeasure('open', totals.open),
    cost: formatMeasure('cost', totals.cost),
    escaped: escapedWords(totals),
    bottleneck: bottleneckWords(row.constraint, base?.constraint ?? null, isBase, graph, run),
  }
}

/**
 * The table (T3.5). `rows` are `triedRows`' in its order; `staged` the what-if on the stage (null: "No what-if").
 * Each round's rows are compared with that round's own "No what-if".
 */
export function dockOf(rows: readonly Tried[], staged: ID | null, graph: FactoryGraph, run: Pick<FactoryRun, 'names'> | null): DockTable {
  const baseOf = (before: string | null): Tried | null => rows.find((row) => row.before === before && row.whatIf === null && !row.trial && row.totals !== null) ?? null
  const make = (row: Tried, index: number): DockRow => {
    const base = baseOf(row.before)
    const none = row.whatIf === null && !row.trial
    const limits = base?.constraint?.limits ?? 'done'
    const compared = base !== null && base !== row && row.totals !== null && base.totals !== null
    // Better or worse, the number the triangle stands beside and which way that number went: one reading for the
    // dock's row and the tab's result (`markOf`), handed the row's own bottleneck as the one rule of a gain reads
    // it. Where the run keeps up and a row is worse for the share of its work it
    // finished, the triangle stands on Done, never beside a lead time that fell; where it is worse
    // because it falls behind, on Still open.
    const mark = compared ? markOf(row.totals!, base.totals!, limits, row.constraint) : null
    return {
      key: `${row.before ?? ''}\u0001${row.trial ? 'trial' : (row.whatIf ?? 'none')}\u0001${row.name}\u0001${index}`,
      whatIf: row.trial ? null : row.whatIf,
      none,
      name: row.name,
      agent: row.by === 'agent',
      staged: row.before === null && !row.trial && row.whatIf === staged,
      cells: cellsOf(row, base, graph, run),
      gain: mark?.gain ?? null,
      on: mark?.on ?? (limits === 'leadTime' ? 'leadTime' : 'done'),
      went: mark?.went ?? null,
    }
  }
  const made = rows.map((row, index) => ({ row, view: make(row, index) }))
  const before: Array<{ say: string; rows: DockRow[] }> = []
  for (const { row, view } of made) {
    if (row.before === null) continue
    let group = before.find((one) => one.say === row.before)
    if (!group) before.push((group = { say: row.before, rows: [] }))
    group.rows.push(view)
  }
  const now = made.filter(({ row }) => row.before === null && !row.trial).map(({ view }) => view)
  const trials = made.filter(({ row }) => row.before === null && row.trial).map(({ view }) => view)
  return { count: now.length + trials.length, now, trials, before }
}
