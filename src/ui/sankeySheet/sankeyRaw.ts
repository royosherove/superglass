import { readSankeys } from '../../model/sankey'
import { barKey } from '../../model/sankeyMade'
import { readSankeyTable, writeSankeyTableTyped } from '../../model/sankeyTable'
import type { RowLeftOut, SankeyTableRow, SankeyTableRows } from '../../model/sankeyTable'
import type { ID } from '../../model/types'
import { sheetOf } from './rows'
import type { SheetSubject, Tables } from './rows'

/**
 * THE WHOLE SANKEY AS ONE TABLE OF TEXT: the text that the raw view shows, what the one reader of tables makes
 * of a text that a person typed or pasted there, and what laying that table onto the Sankey would change.
 * Pure: no window, no store. Nothing here reads a row by itself: every text goes through `readSankeyTable`.
 */

/** A table as the raw view holds it: its rows, and the unit where every amount says the same one. */
export interface RawTable {
  rows: readonly SankeyTableRow[]
  unit?: string
}

/**
 * What a typed text is: a `table` (with the lines of its rows of totals, which are left out), the lines of it
 * that do not read as rows (`faults`), a text past a bound of the reader (too `long`, too many `rows`),
 * `outside`: rows among lines that are no rows, which the reader does not tell by their numbers, or `none`:
 * nothing in it reads as a row.
 */
export type RawRead = { is: 'table'; table: RawTable; totals: readonly number[] } | { is: 'faults'; faults: readonly RowLeftOut[] } | { is: 'long' | 'rows' | 'outside' | 'none' }

/** The first line of a text that says it is a Sankey: under it the reader tells every line that fails, and takes one row for a table. */
const SURE = 'sankey'

/** The text read under the line `SURE`, its lines told by their numbers in the text itself; nothing where it is no table so either. */
function readSure(text: string): SankeyTableRows | undefined {
  const read = readSankeyTable(`${SURE}\n${text}`)
  return read.ok ? { ...read, leftOut: read.leftOut.map(({ line, fault }) => ({ line: line - 1, fault })) } : undefined
}

/**
 * A typed text as the reader of tables reads it. Where the reader stops at a line that fails, finds too few
 * rows, or takes its table from among lines that say something else, the same reader is asked again under a
 * first line that says the text is a Sankey: so every line that is no row is told, not the first alone, and
 * one row is a table. No line that says something is left out without a word: a text is a table only where
 * each of its lines is a row, a heading, a row of totals or empty.
 */
export function readRaw(text: string): RawRead {
  const first = readSankeyTable(text)
  const again = first.ok ? first.outside === true : first.why === 'row' || first.why === 'few'
  const read = again ? (readSure(text) ?? first) : first
  if (!read.ok) {
    if (read.why === 'long' || read.why === 'rows') return { is: read.why }
    return read.why === 'row' ? { is: 'faults', faults: [{ line: read.line, fault: read.fault }] } : { is: 'none' }
  }
  const faults = read.leftOut.filter((line) => line.fault !== 'total')
  if (faults.length > 0) return { is: 'faults', faults }
  if (read.outside) return { is: 'outside' }
  if (read.rows.length === 0) return { is: 'none' }
  return { is: 'table', table: { rows: read.rows, ...(read.unit !== undefined && { unit: read.unit }) }, totals: read.leftOut.map((line) => line.line) }
}

/** The Sankey that the raw view is of, with its own text and that text as a table; `own` is null where the Sankey does not fit a table. */
export interface RawOf {
  sankey: ID
  own: { text: string; table: RawTable } | null
}

/**
 * The whole Sankey that a bar or a band is of, as the text of the raw view: a row a band in the order of the
 * picture, as the sheet of the whole Sankey stands. Null where the subject is of no Sankey. The Sankey does not
 * fit a table where its text would not read back to it: two bars of one name, a bar without a name or with a
 * name that a table does not keep to the letter, two bands from one bar to the same bar.
 */
export function rawOf(tables: Tables, subject: SheetSubject): RawOf | null {
  const sheet = sheetOf(tables, subject, { reach: 'whole' })
  if (!sheet) return null
  const rows = sheet.lines.flatMap((line) => (line.kind === 'band' ? [{ from: line.names[0], to: line.names[1], value: line.value }] : []))
  const text = writeSankeyTableTyped(rows, sheet.unit)
  const read = readRaw(text)
  if (read.is !== 'table' || read.totals.length > 0 || read.table.rows.length !== rows.length) return { sankey: sheet.sankey, own: null }
  // Every bar is found again by the name that the table gives it, and by no other bar's.
  const bars = readSankeys(tables).barsOf(sheet.sankey)
  const named = names(read.table)
  const fits = named.size === bars.length && bars.every((bar) => named.has(barKey(bar.label)))
  return { sankey: sheet.sankey, own: fits ? { text, table: read.table } : null }
}

/** The names of a table, each as it is first spelled, by what makes two names one bar. */
function names(table: RawTable): Map<string, string> {
  const spelled = new Map<string, string>()
  for (const row of table.rows) {
    for (const name of [row.from, row.to]) if (!spelled.has(barKey(name))) spelled.set(barKey(name), name)
  }
  return spelled
}

/** Two keys of bars as the key of the band from the first to the second: no key holds a turn of the line. */
export const pairOf = (from: string, to: string): string => `${from}\n${to}`

/** What stands for a bar whose name went or came, in the pairs of another such bar: no key holds a tab. */
const UNKNOWN = '\t'

/**
 * For each of the `open` names of a table, the pairs that it stands in: the side it is on and the bar at the
 * other end, an open name there said as unknown. Two names of two tables that say the same stand in the same
 * place of the Sankey.
 */
function placesOf(table: RawTable, open: ReadonlySet<string>): Map<string, string> {
  const pairs = new Map<string, Set<string>>()
  const note = (name: string, pair: string): void => {
    if (!open.has(name)) return
    const mine = pairs.get(name)
    if (mine) mine.add(pair)
    else pairs.set(name, new Set([pair]))
  }
  for (const row of table.rows) {
    const [from, to] = [barKey(row.from), barKey(row.to)]
    note(from, pairOf('', open.has(to) ? UNKNOWN : to))
    note(to, pairOf(open.has(from) ? UNKNOWN : from, ''))
  }
  return new Map([...pairs].map(([name, mine]) => [name, [...mine].sort().join('\n\n')]))
}

/** The names of one table by the place that each stands in. */
function byPlace(places: ReadonlyMap<string, string>): Map<string, string[]> {
  const found = new Map<string, string[]>()
  for (const [name, place] of places) found.set(place, [...(found.get(place) ?? []), name])
  return found
}

/**
 * The names that went which are the names that came: a bar renamed. A name that went and a name that came are
 * one bar where both stand in the same place and no other name of either table stands there.
 */
function renamesOf(was: RawTable, now: RawTable, went: readonly string[], came: readonly string[]): Map<string, string> {
  const renames = new Map<string, string>()
  if (went.length === 0 || came.length === 0) return renames
  const cameAt = byPlace(placesOf(now, new Set(came)))
  for (const [place, old] of byPlace(placesOf(was, new Set(went)))) {
    const fresh = cameAt.get(place)
    if (old.length === 1 && fresh?.length === 1) renames.set(old[0], fresh[0])
  }
  return renames
}

/** The amount of each pair of a table, by the keys of its two bars; a bar of `renamed` under its new key. */
export function amountsOf(table: RawTable, renamed: ReadonlyMap<string, string> = new Map()): Map<string, number> {
  const key = (name: string): string => renamed.get(barKey(name)) ?? barKey(name)
  return new Map(table.rows.map((row) => [pairOf(key(row.from), key(row.to)), row.value]))
}

/** How many of something come, and how many go. */
interface BarsAndBands {
  bars: number
  bands: number
}

/** What laying a typed table onto its Sankey changes. */
export interface RawPlan {
  /** The bars that get another name, each by the key of the name it has: a name typed anew in every row, or another spelling of its name. */
  names: ReadonlyMap<string, string>
  added: BarsAndBands
  gone: BarsAndBands
  /** The bars that go, each by the key of its name: no row names them, and none of them is a bar renamed. */
  goes: readonly string[]
  /** How many bands that stay get another amount. */
  amounts: number
  /** The table says a unit, and not the one of the Sankey. A table that says none keeps the unit. */
  unit: boolean
}

/** What laying the table `now` onto a Sankey whose own table is `was` changes. */
export function rawPlan(was: RawTable, now: RawTable): RawPlan {
  const [wasNames, nowNames] = [names(was), names(now)]
  const went = [...wasNames.keys()].filter((name) => !nowNames.has(name))
  const came = [...nowNames.keys()].filter((name) => !wasNames.has(name))
  const renames = renamesOf(was, now, went, came)
  const named = new Map<string, string>()
  for (const [name, spelled] of wasNames) {
    const typed = nowNames.get(renames.get(name) ?? name)
    if (typed !== undefined && typed !== spelled) named.set(name, typed)
  }
  const [before, after] = [amountsOf(was, renames), amountsOf(now)]
  let amounts = 0
  let stay = 0
  for (const [pair, value] of after) {
    if (!before.has(pair)) continue
    stay += 1
    if (before.get(pair) !== value) amounts += 1
  }
  const goes = went.filter((name) => !renames.has(name))
  return {
    names: named,
    added: { bars: came.length - renames.size, bands: after.size - stay },
    gone: { bars: goes.length, bands: before.size - stay },
    goes,
    amounts,
    unit: now.unit !== undefined && now.unit !== was.unit,
  }
}

/**
 * How many connectors of a drawing go with the bars that a plan takes away from a Sankey: those at such a bar
 * that are no bands of the Sankey. A connector at a shape that goes always goes with it.
 */
export function othersGone(tables: Tables, sankey: ID, plan: RawPlan): number {
  if (plan.goes.length === 0) return 0
  const read = readSankeys(tables)
  const keys = new Set(plan.goes)
  const bars = new Set(read.barsOf(sankey).flatMap((bar) => (keys.has(barKey(bar.label)) ? [bar.id] : [])))
  const bands = new Set(read.bandsOf(sankey).map((band) => band.id))
  return Object.values(tables.edges ?? {}).filter((edge) => !bands.has(edge.id) && (bars.has(edge.source.nodeId) || bars.has(edge.target.nodeId))).length
}

/** Whether a plan changes anything of the Sankey. */
export function changes(plan: RawPlan): boolean {
  return plan.names.size > 0 || plan.amounts > 0 || plan.unit || [plan.added, plan.gone].some((part) => part.bars > 0 || part.bands > 0)
}
