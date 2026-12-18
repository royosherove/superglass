/**
 * What a person reads in the sheet of amounts of a Sankey. No import: the file is words. The sentence of the
 * sums and the sentence under a text that is no amount are the status line's and the field in place's own
 * (src/commands/defs/sankeyWords.ts): the sheet reads them there.
 */

/** The tab of the options of a bar and of a band that holds their amounts. */
export const AMOUNTS = 'Amounts'

/** Over the bands that reach a bar, and over those that leave it. */
export const SIDE = { in: 'Comes in', out: 'Goes out' } as const

/** The heads of the columns: the amount (with the unit of the Sankey where it has one) and the share of a band. */
export const amountHead = (unit: string | undefined): string => (unit === undefined ? 'Amount' : `Amount (${unit})`)
export const SHARE_HEAD = 'Share'

/** A bar that has no name, where a row is named by it. */
const A_BAR = 'A bar'

/** After the name of a row whose band goes back against the flow. */
const GOES_BACK = 'goes back'

/**
 * What a row is called. Among the bands of a bar it is the bar at the other end; the one row of a band is both
 * its bars. An empty name is a bar without one.
 */
export function rowName(names: readonly string[], back: boolean): string {
  const named = names.map((name) => (name.trim() === '' ? A_BAR : name.trim())).join(' to ')
  return back ? `${named}, ${GOES_BACK}` : named
}

/** What the field of an amount is called to a screen reader: by its row. */
export const amountOf = (row: string): string => `Amount, ${row}`
