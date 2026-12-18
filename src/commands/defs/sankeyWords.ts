/**
 * What a person reads of a Sankey. No import: the file is words; a number in a sentence is handed in by whoever
 * holds its bound. No word of a pasted text or of a file stands in a sentence: a row is named by the number of
 * its line.
 */

const counted = (count: number, one: string): string => `${count.toLocaleString('en')} ${count === 1 ? one : `${one}s`}`

/** The lines of a pasted table that were left out, by their numbers; past three, how many and the first. Empty where none was. */
function leftOutSaid(lines: readonly number[]): string {
  if (lines.length === 0) return ''
  if (lines.length === 1) return ` Line ${lines[0]} was left out.`
  if (lines.length > 3) return ` ${counted(lines.length, 'line')} were left out, the first is line ${lines[0]}.`
  return ` Lines ${lines.slice(0, -1).join(', ')} and ${lines[lines.length - 1]} were left out.`
}

/** After a pasted table became a Sankey: how many rows of the table it was made from (two rows of one pair are two), and the lines that were left out. */
export const madeFromRows = (rows: number, leftOut: readonly number[] = []): string => `Made a Sankey from ${counted(rows, 'row')}.${leftOutSaid(leftOut)}`

/** A pasted table that has more rows or more characters than a Sankey takes, and was pasted as text. */
export const tableTooLong = (most: number, of: 'rows' | 'characters'): string => `This table is too long for a Sankey (${most.toLocaleString('en')} ${of} at the most), so it was pasted as text.`

/** A table pasted into a drawing that holds as many Sankeys as it can, and was pasted as text. */
export const drawingFullOfSankeys = (most: number): string => `This drawing holds ${most.toLocaleString('en')} Sankeys, the most it can, so the table was pasted as text.`

/** Why “Paste as text instead” is greyed: the drawing does not stand as a paste that made a Sankey left it. */
export const NO_PASTED_SANKEY = 'For a table that was just pasted as a Sankey'

/** The Sankey that “Add a Sankey” lays where the clipboard holds no table: one bar that splits into three, 100 in all. */
export const SANKEY_STARTER = {
  from: 'Tickets',
  to: [
    ['Solved', 60],
    ['Handed over', 30],
    ['Closed', 10],
  ],
} as const

/** After the starter was laid: what it is, and how a person makes one of their own. */
export const STARTER_SAID = 'A starter Sankey. Paste rows of from, to and amount to make one from your own numbers.'

/** “Add a Sankey” in a drawing that holds as many Sankeys as it can. */
export const noRoomForSankey = (most: number): string => `This drawing holds ${most.toLocaleString('en')} Sankeys, the most it can, so none was added.`
