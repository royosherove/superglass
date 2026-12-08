import { FACTORY_LENS_IDS } from '../../api/view'
import type { UiFactoryLens } from '../../api/view'
import { MEASURES } from '../../factory/engine'
import type { MeasureId } from '../../model/types'
import { SHAPE_COLUMNS } from '../../factory/simulate/shapeRows'
import type { ShapeColumn } from '../../factory/simulate/shapeRows'
import type { RowsOf } from './types'

/**
 * The words a view's description is written in: contract 1 of the kind `view`. Every list here is closed, and the
 * check (check.ts) holds a description to them word for word; what a list does not name, a view cannot say.
 * Pure: no React, no DOM, no store, so the server and the command line read the same lists.
 */

/** The number of this contract. An app reads every contract it ever published. */
export const VIEW_CONTRACT = 1

/**
 * The icons a view may wear on its tab: twenty-four names of lucide icons, chosen for what a view of a factory is
 * about (money, time, load, people, safety, the parts of a drawing, lists, work, models, memory). The host
 * imports each by its name, never the whole library. The first is the one a view with no icon wears.
 */
export const VIEW_ICONS = [
  'puzzle', 'coins', 'clock', 'gauge', 'users', 'shield', 'layers', 'list', 'table', 'flag', 'timer', 'hourglass',
  'activity', 'bot', 'brain', 'cpu', 'database', 'inbox', 'wallet', 'receipt', 'target', 'zap', 'scale', 'eye',
] as const
export type ViewIcon = (typeof VIEW_ICONS)[number]

/** The lenses, as the server's own list has them (src/api/view.ts). */
export const VIEW_LENSES: readonly UiFactoryLens[] = FACTORY_LENS_IDS
export type ViewLens = UiFactoryLens

/**
 * The two of the eighteen measures that belong to a shape: a whole run has none of them (the engine's `measure`
 * answers null), so a place `{measure.line}` could never say anything. Each with the field of shapes that says
 * it, which the check names in its refusal. A test holds the list to the engine.
 */
export const SHAPE_MEASURES: Readonly<Partial<Record<MeasureId, string>>> = { line: 'longestLine', busy: 'busy' }

/** The measures a whole run has, in the order `MEASURES` has them: the places `{measure.<id>}`. */
export const VIEW_MEASURES = (Object.keys(MEASURES) as MeasureId[]).filter((id) => !Object.hasOwn(SHAPE_MEASURES, id))

/** Every block the contract has a word for. */
export const VIEW_BLOCKS = ['facts', 'table', 'list', 'chart', 'board'] as const
export type ViewBlockId = (typeof VIEW_BLOCKS)[number]

/**
 * What this build draws of the contract's words. A description that asks for a block or for rows that are not
 * here yet is refused in a sentence that says so and lists what there is, so that nothing is added to the strip
 * that would show a hole. The second sitting adds to these two lists and to nothing else of the check.
 */
export const BLOCKS_BUILT: readonly ViewBlockId[] = ['facts', 'table']
export const ROWS_BUILT: readonly RowsOf[] = ['shapes']

/** The bounds of contract 1. */
export const VIEW_LIMITS = {
  /** The whole content, as text. */
  characters: 20_000,
  say: 200,
  facts: 6,
  factName: 24,
  factValue: 60,
  hint: 120,
  title: 40,
  line: 120,
  dockBlocks: 3,
  panelBlocks: 6,
  columns: 8,
  /** What a table draws at the most. */
  rows: 200,
  platesTop: 5,
  /** How many faults the check says of one description before it stops looking. */
  faults: 40,
} as const

/**
 * What a field that holds a number counts in. A table writes "4.1 min", "71%" and "$22.60"; a `where` compares
 * the number behind it, so whoever writes one must know that a time is seconds and a share runs from 0 to 1.
 */
export type FieldUnit = 'count' | 'seconds' | 'share' | 'dollars'

/** Each unit as the contract's text says it beside a field. */
export const UNIT_WORDS: Readonly<Record<FieldUnit, string>> = {
  count: 'a count',
  seconds: 'a time, in seconds',
  share: 'a share, from 0 to 1',
  dollars: 'a sum, in dollars',
}

export interface FieldInfo {
  id: string
  /** The field's one name at a column's head. */
  label: string
  /** What it holds, for the head's tooltip. */
  about: string
  /** True for a field that holds a number: it sorts by it, the largest first, and `over` and `under` compare it. */
  number: boolean
  /** What a field of shapes that holds a number counts in. */
  unit?: FieldUnit
  /** The column of Simulate's table "Shapes" this field is: its label, tooltip, figure and order are that table's. */
  column?: ShapeColumn
}

/** What each column of Simulate's table that holds a number counts in: the one thing of a column that table does not say. */
const COLUMN_UNITS: Readonly<Partial<Record<ShapeColumn, FieldUnit>>> = {
  arrived: 'count',
  finished: 'count',
  longestLine: 'count',
  longestWait: 'seconds',
  waited: 'seconds',
  waitedClosed: 'seconds',
  busy: 'share',
  cost: 'dollars',
  caught: 'count',
}

/** A field of shapes that Simulate's table has: its name and its tooltip are read from that table, never written again. */
function ofShapes(id: ShapeColumn): FieldInfo {
  const column = SHAPE_COLUMNS.find((one) => one.id === id)
  if (!column) throw new Error(`The table of shapes has no column "${id}"`)
  const unit = COLUMN_UNITS[id]
  return { id, label: column.label, about: column.about, number: column.number, column: id, ...(unit === undefined ? {} : { unit }) }
}

/**
 * The fields of `shapes`: a row for every shape that takes part in the run. Eleven are the columns of Simulate's
 * table "Shapes", the product's one table of shapes (the specification's 10.4); six are new here: `kind`, `by`,
 * `layer`, `worked`, `tokens` and `share`.
 */
export const SHAPE_FIELDS: readonly FieldInfo[] = [
  ofShapes('name'),
  { id: 'kind', label: 'Kind', about: 'What the shape is: its concept, by name', number: false },
  { id: 'by', label: 'By', about: 'Who does the work there: agent, code, person or system', number: false },
  { id: 'layer', label: 'Layer', about: 'The layer the shape is on', number: false },
  ofShapes('arrived'),
  ofShapes('finished'),
  ofShapes('longestLine'),
  ofShapes('longestWait'),
  ofShapes('waited'),
  ofShapes('waitedClosed'),
  { id: 'worked', label: 'Worked', about: 'The time spent working there, added up', number: true, unit: 'seconds' },
  ofShapes('busy'),
  ofShapes('cost'),
  { id: 'tokens', label: 'Tokens', about: 'The tokens the work there used', number: true, unit: 'count' },
  ofShapes('caught'),
  { id: 'share', label: 'Share', about: "Its cost as a share of the run's", number: true, unit: 'share' },
  ofShapes('ended'),
]

/** The fields of shapes that no column of Simulate's table has. */
export const NEW_SHAPE_FIELDS: readonly string[] = SHAPE_FIELDS.filter((field) => field.column === undefined).map((field) => field.id)

/** The fields of `work`: a row for every piece of work. Named by the contract; their rows are the second sitting's. */
export const WORK_FIELDS: readonly FieldInfo[] = [
  { id: 'name', label: 'Work', about: 'The piece of work, by name', number: false },
  { id: 'kind', label: 'Kind', about: 'What it entered as', number: false },
  { id: 'endedAs', label: 'Ended as', about: 'What it had become when it ended', number: false },
  { id: 'fate', label: 'Fate', about: 'Done, failed, dropped or still open', number: false },
  { id: 'outcome', label: 'Outcome', about: 'How its last visit ended', number: false },
  { id: 'at', label: 'At', about: 'Where it ended, or where it is', number: false },
  { id: 'born', label: 'Entered', about: 'When it entered', number: true },
  { id: 'ended', label: 'Ended', about: 'When it ended', number: true },
  { id: 'leadTime', label: 'Lead time', about: 'From entering to its end', number: true },
  { id: 'waited', label: 'Waited', about: 'The time it waited, added up', number: true },
  { id: 'worked', label: 'Worked', about: 'The time it was worked on, added up', number: true },
  { id: 'cost', label: 'Cost', about: 'What it cost', number: true },
  { id: 'tokens', label: 'Tokens', about: 'The tokens it used', number: true },
  { id: 'touches', label: 'Touches', about: 'How many times a person was needed', number: true },
  { id: 'laps', label: 'Rework', about: 'Visits after the first to the same shape', number: true },
  { id: 'flawed', label: 'Flawed', about: 'Whether it carried a flaw', number: false },
]

/** The fields of a source of rows. */
export function fieldsOf(of: RowsOf): readonly FieldInfo[] {
  return of === 'shapes' ? SHAPE_FIELDS : WORK_FIELDS
}

/** A field of a source by its id; undefined for a word that is none. Own names only: "constructor" is no field. */
export function fieldOf(of: RowsOf, id: string): FieldInfo | undefined {
  return fieldsOf(of).find((field) => field.id === id)
}

/**
 * A place of a sentence as it is written: braces that hold no brace. The check and the fill read a sentence's
 * places with this one pattern. Asked with `matchAll` and `replace` alone, which keep nothing between two calls.
 */
export const PLACE = /\{([^{}]*)\}/g

/** The places a sentence may hold outside a row's line, as the refusals list them. */
export const PLACES = ['{measure.<id>}', '{scenario}', '{count}', '{top.<field>}'] as const

/** What a view of contract 1 cannot be, each a later contract: said to the agent with what to answer then, and to the owner. */
export const CANNOT_BE_YET: readonly string[] = [
  'anything drawn on the stage but plates, the light on their shapes and its lens',
  'a button that changes the drawing or the scenario',
  'commands and keys of its own',
  'a what-if',
  'arithmetic in a sentence: no sums, no conditions',
  'rows of connectors or of findings',
  'two runs compared',
  'a camera of its own',
  'suggestions for the chat',
  'a view for Basic',
]

/** What the contract names and this build does not draw yet (the second sitting): each is refused in a sentence. */
export const NOT_BUILT_YET: readonly string[] = [
  'a table of work',
  'a list',
  'a chart',
  'a board',
  'blocks in the side tab other than facts and a table of shapes',
  'sums by a group ("what does each layer cost")',
  'lead time over the day',
]
