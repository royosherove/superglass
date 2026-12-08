import type { ID, StationId } from '../../model/types'
import type { ViewIcon, ViewLens } from './vocabulary'

/**
 * The content of a view that was added to the app: contract 1 of the kind `view` (the plan of "extend", sections
 * 1 and 3). A view of this kind is DATA: a description that one host (src/ui/factory/added) turns into a row of
 * the strip and the four places every view has, with blocks the app owns. No code of an extension ever runs.
 *
 * `ViewContent` is what the check answers (check.ts): every field read one at a time into fresh objects, every
 * absent choice filled in. `Filled` is what `fill` answers for a run (fill.ts): plain data that the host's
 * components draw and that text.ts says in words for the agent, so what the agent reads back is what a person sees.
 */

/** Which part of the scenario plays when the view opens: its lead, everything it sends, or whatever is on the stage. */
export type ViewPlays = 'lead' | 'load' | 'keep'

/** What a table and the plates take their rows from. */
export type RowsOf = 'shapes' | 'work'

/** The largest first, or the least first. */
export type ViewOrder = 'most' | 'least'

export interface ViewFact {
  name: string
  /** A sentence with places. */
  value: string
}

export interface ViewCard {
  /** One sentence with places: what the view says of the run. */
  say: string
  facts: ViewFact[]
}

export interface FactsBlock {
  block: 'facts'
  title?: string
  facts: ViewFact[]
}

/** Which rows a table keeps: those whose field is over or under a number, or is a text or a number. */
export interface ViewWhere {
  field: string
  is: 'over' | 'under' | 'is'
  value: number | string
}

export interface TableBlock {
  block: 'table'
  title?: string
  of: RowsOf
  /** One to eight fields of `of`. */
  columns: string[]
  /** The field the table is sorted by when it opens. Absent: its first column. */
  sort?: string
  order?: ViewOrder
  /** How many rows at the most. */
  top?: number
  where?: ViewWhere
}

/** A block this build draws. The contract names three more (a list, a chart, a board): the check refuses each until it is built. */
export type ViewBlock = FactsBlock | TableBlock

/** The rule of the plates: the first few shapes by a field, each with a line. Their shapes are lit. */
export interface ViewPlates {
  of: 'shapes'
  by: string
  order: ViewOrder
  top: number
  line: string
}

export interface ViewContent {
  icon: ViewIcon
  plays: ViewPlays
  lens: ViewLens
  /** One sentence for the status bar while the view is open. */
  hint?: string
  card: ViewCard
  dock?: { title?: string; open: boolean; blocks: ViewBlock[] }
  panel?: { blocks: ViewBlock[] }
  plates?: ViewPlates
}

/* ------------------------------------------------------------------ what `fill` answers */

/** How a person sorted a table: by a field, the largest first or not. */
export interface TableSort {
  by: string
  descending: boolean
}

export interface FilledColumn {
  field: string
  /** The column's name at its head. */
  label: string
  /** What the column holds, for its tooltip. */
  about: string
  number: boolean
  /** How the column sorts at a first click on its head: the largest first (true), or from A or the least (false). */
  descendingFirst: boolean
}

export interface FilledRow {
  /** The row's own id: a shape's id in the run, or "work:<number>". */
  id: string
  /** The shape of the run the row stands for; null for a row that is no shape's. */
  station: StationId | null
  /** That shape in its own diagram. */
  node: ID | null
  /** How many rows it is listed under: 0 for a row of the main diagram. */
  depth: number
  /** The row it is listed under; null for none. */
  under: string | null
  /** How many rows are listed under it, however deep. */
  holds: number
  /** Where a shape inside another is: "inside Coding agent". */
  inside?: string
  /** Each column as the table writes it. */
  cells: string[]
}

export interface FilledTable {
  block: 'table'
  /** The block's place in the view: "dock.0", "panel.2". How it was sorted and what is unfolded is kept under it. */
  key: string
  title: string | null
  of: RowsOf
  columns: FilledColumn[]
  rows: FilledRow[]
  sort: TableSort
  /**
   * How many rows the table has: those that passed `where`, as far as the description's own `top`. More than
   * `rows` only for a table with no `top` that is cut at the 200 rows a table draws at the most.
   */
  count: number
  /** How it is sorted, in words: "sorted by Cost". */
  sorted: string
}

export interface FilledFacts {
  block: 'facts'
  key: string
  title: string | null
  facts: ViewFact[]
}

export type FilledBlock = FilledTable | FilledFacts

export interface FilledPlate {
  /** The shape of the run the plate is about. */
  station: StationId
  /** The shape of the diagram on the stage it stands on, which is lit: the shape itself, or the one it is inside. */
  node: ID
  /** That shape of the stage, by name. */
  on: string
  /** The plate's heading: the shape's name; for a shape inside another "AGENT, inside: Agent loop". */
  title: string
  text: string
}

export interface Filled {
  /**
   * Null when there is a run and something took part in it. Else why there is nothing to read, in the words the
   * five views use: the card says it, the tables are empty, nothing throws.
   */
  empty: { title: string; hint: string } | null
  /** The scenario in hand, by name. */
  scenario: string
  card: ViewCard
  dock: { title: string | null; blocks: FilledBlock[] } | null
  panel: { blocks: FilledBlock[] } | null
  plates: FilledPlate[]
}
