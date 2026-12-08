import { formatCount } from '../../../factory'
import type { PlacedHow, PlacingRow, SayOptions, SpanWhat } from '../../../factory/traces'
import { runsLike } from '../../../model/defaults'

/**
 * The words and the order of the table of names (docs/traces.md): pure, so that they are tested without a page.
 * A row is one NAME of the trace, never one span.
 */

/** How a name came to its shape, in the table's last column. */
export const HOW_WORDS: Record<PlacedHow, string> = {
  kept: 'kept with the diagram',
  name: 'by its name',
  service: "by its service's name",
  aws: 'by its AWS service',
  provider: 'by who serves it',
  kind: 'by its kind',
  you: 'by you',
  trace: "by the trace's own word",
  none: 'not placed',
}

export const WHAT_WORDS: Record<SpanWhat, string> = { agent: 'agent', model: 'model', tool: 'tool', step: 'step' }

/** The catalogue's family a name of this kind usually stands on: its shapes come first in the choice. */
export const FITTING: Partial<Record<SpanWhat, string>> = { agent: 'Agents', model: 'Models' }

/**
 * The concepts a tool call lands on: "Tool or MCP server" and "Tool gateway". The catalogue shelves them under
 * "Extensions" (with skills, hooks and rules, which no tool call lands on); its family "Tools" holds the work
 * queue, the traces, the sandbox and the stage, which are no tool of an agent.
 */
export const TOOL_CONCEPTS: ReadonlySet<string> = new Set(['mcp-server', 'tool-gateway'])

/** What the choice of shapes knows of a shape. */
export interface Fitted {
  label: string
  family?: string
  concept?: string
}

/** Whether a shape is of the fitting family for a name of this kind: an AWS service counts as the concept it runs as. */
export function fits(what: SpanWhat, shape: Pick<Fitted, 'family' | 'concept'>): boolean {
  if (what === 'tool') return shape.concept !== undefined && TOOL_CONCEPTS.has(runsLike(shape.concept))
  const family = FITTING[what]
  return family !== undefined && shape.family === family
}

/** The shapes a name can be placed on, in the choice's order: those of the fitting family first, each part by its text. */
export function offered<T extends Fitted>(what: SpanWhat, shapes: readonly T[]): T[] {
  const byText = [...shapes].sort((a, b) => a.label.localeCompare(b.label))
  return [...byText.filter((shape) => fits(what, shape)), ...byText.filter((shape) => !fits(what, shape))]
}

/** Past this many rows the table draws only the rows in view. */
export const WINDOW_PAST = 200

/** Where a row stands in the table: 0 with no shape, 1 placed by a guess, 2 sure. */
export function rankOf(row: PlacingRow): 0 | 1 | 2 {
  return row.shape === null ? 0 : row.guess ? 1 : 2
}

/**
 * The rows in the table's order: no shape, then guesses, then the sure ones, which are folded. `first`: where
 * each row stood when the table opened, by its key: a row keeps that place while the table is open, so that a
 * choice does not take its row out of sight (it is still said "by you", and can be changed again).
 */
export function ordered(rows: readonly PlacingRow[], first?: ReadonlyMap<string, number>): { open: PlacingRow[]; sure: PlacingRow[] } {
  const rank = (row: PlacingRow): number => Math.min(first?.get(row.key) ?? 2, rankOf(row))
  const none = rows.filter((row) => rank(row) === 0)
  const guesses = rows.filter((row) => rank(row) === 1)
  const sure = rows.filter((row) => rank(row) === 2)
  return { open: [...none, ...guesses], sure }
}

/** "and 2 names placed by the text on a shape": what the fold of the sure rows says. */
export function foldWords(sure: readonly PlacingRow[]): string {
  const count = `${formatCount(sure.length)} ${sure.length === 1 ? 'name' : 'names'}`
  return sure.every((row) => row.how === 'name') ? `and ${count} placed by the text on a shape` : `and ${count} placed already`
}

/** The last column: how it was placed, and why not where the reader says it. */
export function howWords(row: PlacingRow): string {
  const how = HOW_WORDS[row.how]
  return row.why ? `${how}: ${row.why}` : how
}

/**
 * "1 span at POST /v1/orders/lookup is placed on Support agent by its service's name": a name a rule that guesses
 * placed, as the tab's block lists it. No full stop: it is a row of a list, like a name with no shape.
 */
export function guessWords(row: Pick<PlacingRow, 'name' | 'spans' | 'how'>, shape: string, opts?: SayOptions): string {
  const name = opts?.quote ? opts.quote(row.name) : row.name
  return `${formatCount(row.spans)} ${row.spans === 1 ? 'span' : 'spans'} at ${name} ${row.spans === 1 ? 'is' : 'are'} placed on ${shape} ${HOW_WORDS[row.how]}`
}

/** "1 span will be listed, not drawn.": what has no shape when the run is opened. "" for none. */
export function listedWords(spans: number): string {
  return spans <= 0 ? '' : `${formatCount(spans)} ${spans === 1 ? 'span' : 'spans'} will be listed, not drawn.`
}
