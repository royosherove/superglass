import { othersAtSaid } from '../../api/sankeySaid'
import { A_BAR } from '../../commands/defs/sankeyWords'
import { SANKEY_LIMITS } from '../../model/sankey'
import { counted, LINES_NAMED_AT_MOST, WHY_LEFT_OUT } from '../../model/sankeyRowsSaid'
import type { RawPlan, RawRead } from './sankeyRaw'

/**
 * What a person reads in the sheet of amounts of a Sankey. The sentence of the sums, the sentence under a text
 * that is no amount and a bar without a name are the status line's and the field in place's own
 * (src/commands/defs/sankeyWords.ts): the sheet reads them there.
 */

/** The tab of the options of a bar and of a band that holds their amounts. */
export const AMOUNTS = 'Amounts'

/** Over the bands that reach a bar, and over those that leave it. */
export const SIDE = { in: 'Comes in', out: 'Goes out' } as const

/** The heads of the columns: the amount (with the unit of the Sankey where it has one) and the share of a band. */
export const amountHead = (unit: string | undefined): string => (unit === undefined ? 'Amount' : `Amount (${unit})`)
export const SHARE_HEAD = 'Share'

/** After the name of a row whose band goes back against the flow. */
const GOES_BACK = 'goes back'
const withBack = (named: string, back: boolean): string => (back ? `${named}, ${GOES_BACK}` : named)

/** The name of a bar as a row or a head begins with it; a bar without a name is said as one. */
export const barNamed = (name: string): string => (name.trim() === '' ? A_BAR.head : name.trim())

/**
 * What a row is called. Among the bands of a bar it is the bar at the other end; the one row of a band, and a
 * row of the whole Sankey to a screen reader, is both its bars.
 */
export const rowName = (names: readonly string[], back: boolean): string => withBack(names.map(barNamed).join(' to '), back)

/** What a row of the whole Sankey shows under the head of the bar that its band leaves: the bar that it reaches. */
export const rowUnder = (to: string, back: boolean): string => withBack(`to ${to.trim() === '' ? A_BAR.inside : to.trim()}`, back)

/** The switch of the sheet: the bar or the band that the options are about, or the whole Sankey that it is of; and what a screen reader calls the switch. */
export const ONE = { bar: 'This bar', band: 'This band' } as const
export const WHOLE = 'Whole Sankey'
export const REACH = 'Amounts of'

/** The field of what the Sankey counts, and the sentence of a unit that is too long to keep. */
export const UNIT = 'Unit'
export const unitTooLong = (most: number): string => `A unit is ${most} characters at the most, like $ or TWh.`

/** The field over a long sheet that shows the rows of the bars with the typed letters, and how many it shows. */
export const FIND = 'Find a bar'
export const showing = (shown: number, of: number): string => `Showing ${shown.toLocaleString('en')} of ${of.toLocaleString('en')} bands.`

/** What the field of an amount is called to a screen reader: by its row. */
export const amountOf = (row: string): string => `Amount, ${row}`

/** What a row is, after a sentence of a text that does not read. */
const A_ROW = 'A row is a from, a to and an amount, like Rent, Bills, 40.'

/** A text that is no table: past a bound of the reader, with the bound, with rows among lines that are none, or with nothing in it that reads as a row. */
const NO_TABLE = {
  long: `A table is ${SANKEY_LIMITS.tableCharacters.toLocaleString('en')} characters at the most.`,
  rows: `A table is ${SANKEY_LIMITS.tableRows.toLocaleString('en')} rows at the most.`,
  outside: `Some lines here are not rows. ${A_ROW}`,
  none: `This does not read as a table yet. ${A_ROW}`,
} as const

/** Several things in one sentence: "a", "a and b", "a, b and c". */
const listed = (parts: readonly string[]): string => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`)

/** The bars and the bands that a verb is about: "2 bars and 1 band"; nothing where it is about none. */
const barsAndBands = (verb: string, { bars, bands }: { bars: number; bands: number }): string[] => {
  const what = [...(bars > 0 ? [counted(bars, 'bar')] : []), ...(bands > 0 ? [counted(bands, 'band')] : [])]
  return what.length === 0 ? [] : [`${verb} ${what.join(' and ')}`]
}

/** What Apply does, each part that happens once, the `others` that go said after the bars that they go with; nothing where it changes nothing. */
function applySaid(plan: RawPlan, others: number): string {
  const parts = [
    ...barsAndBands('adds', plan.added),
    ...(plan.names.size > 0 ? [`renames ${counted(plan.names.size, 'bar')}`] : []),
    ...barsAndBands('takes away', plan.gone).map((gone) => `${gone}${othersAtSaid(plan.gone.bars, others)}`),
    ...(plan.amounts > 0 ? [`changes ${counted(plan.amounts, 'amount')}`] : []),
    ...(plan.unit ? ['changes the unit'] : []),
  ]
  return parts.length === 0 ? '' : ` Apply ${listed(parts)}.`
}

/** The rows of totals of a typed table, by their lines: they are left out. */
function totalsSaid(totals: readonly number[]): string {
  if (totals.length === 0) return ''
  return totals.length === 1 ? ` Line ${totals[0]} is a total and is left out.` : ` ${counted(totals.length, 'line')} are totals and are left out.`
}

/**
 * The line under the field of the raw table: what the reader makes of the text as it stands. A table says how
 * many rows it has and what Apply would do (`plan`; left out, or a plan that changes nothing: the rows are
 * those of the Sankey), with the `others`: the connectors of the drawing that go with the bars that go. A text
 * that does not read says its first lines that fail, each by its number and why, then how many more, then what
 * a row is. No word of the text stands in the line.
 */
export function rawSaid(read: RawRead, plan: RawPlan | undefined, others = 0): string {
  if (read.is === 'faults') {
    const named = read.faults.slice(0, LINES_NAMED_AT_MOST).map(({ line, fault }) => `Line ${line} does not read: ${WHY_LEFT_OUT[fault]}.`)
    const more = read.faults.length - named.length
    return [...named, ...(more > 0 ? [`And ${counted(more, 'more line')} do${more === 1 ? 'es' : ''} not read.`] : []), A_ROW].join(' ')
  }
  if (read.is !== 'table') return NO_TABLE[read.is]
  const rows = counted(read.table.rows.length, 'row')
  const apply = plan ? applySaid(plan, others) : ''
  return `${apply === '' ? `${rows}, the same as the Sankey.` : `Reads as ${rows}.${apply}`}${totalsSaid(read.totals)}`
}
