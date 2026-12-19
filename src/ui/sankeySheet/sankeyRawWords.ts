/**
 * What a person reads round the raw table of a Sankey: the names of its switch, its field and its buttons, and
 * the sentences that stand in the place of something. No import: the file is words, and a browser case reads
 * them here. The line under the field is `rawSaid` of ./words.ts.
 */

/** The switch of the whole sheet: a row a band with a field, or the whole Sankey as one table of text; and what a screen reader calls the switch. */
export const SHOWN_AS = { rows: 'Rows', raw: 'Raw table' } as const
export const SHOW_AS = 'Show as'

/** The field of the raw table, to a screen reader and to the dialog that asks over a text it does not take. */
export const RAW_TABLE = SHOWN_AS.raw

/** The button that lays the typed table onto the Sankey, and the one that shows the table of the Sankey again. */
export const APPLY = 'Apply'
export const START_AGAIN = 'Start again'

/** In the place of the field, where the Sankey would not read back from its own table. */
export const NO_RAW_TABLE = 'This Sankey does not fit a table of from, to and amount. Give every bar a name of its own, then come back.'

/** After Apply, where the drawing took none of the table: it holds as many shapes or connectors as it can. */
export const NOT_APPLIED = 'The drawing has no room for these rows, so nothing was changed.'

/** After Apply, where the Sankey would have ended with other bands than the rows of the table. */
export const NOT_AS_READ = 'Apply would not leave the Sankey as these rows read, so nothing was changed.'
