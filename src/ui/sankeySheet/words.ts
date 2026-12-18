import { A_BAR } from '../../commands/defs/sankeyWords'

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
