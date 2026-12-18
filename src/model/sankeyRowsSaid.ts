/**
 * What is said of a table that became a Sankey: how many of its rows were read, that the text outside it was
 * left out, and which of its lines were left out, with why. The app says it after a paste and the command line
 * after `sankey`: the words stand here once. No word of the table stands in a sentence: a line is named by its
 * number. No import: the file is words.
 */

/** A count with what is counted: "1 row", "2,000 rows". */
export const counted = (count: number, one: string): string => `${count.toLocaleString('en')} ${count === 1 ? one : `${one}s`}`

/** Why a line of a table was left out, as a sentence ends with it: a reason for each that the reader of a table gives. */
export const WHY_LEFT_OUT = {
  cells: 'too few cells',
  name: 'no name',
  number: 'no amount',
  below: 'an amount below 0',
  large: 'an amount that is too large',
  itself: 'from a bar to itself',
  total: 'a total',
} as const

/** A line of a table that was left out, and why: what the reader of a table says of it. */
interface LineLeftOut {
  line: number
  fault: keyof typeof WHY_LEFT_OUT
}

/** How many lines that were left out one sentence names each by its number. */
export const LINES_NAMED_AT_MOST = 3

/**
 * The lines of a table that were left out, by their numbers, and why, each reason once; past
 * `LINES_NAMED_AT_MOST`, how many and the first. Empty where none was.
 */
function leftOutSaid(leftOut: readonly LineLeftOut[]): string {
  if (leftOut.length === 0) return ''
  const lines = leftOut.map((row) => row.line)
  const whys = [...new Set(leftOut.map((row) => WHY_LEFT_OUT[row.fault]))].join(', ')
  if (lines.length === 1) return ` Line ${lines[0]} was left out: ${whys}.`
  if (lines.length > LINES_NAMED_AT_MOST) return ` ${counted(lines.length, 'line')} were left out (${whys}), the first is line ${lines[0]}.`
  return ` Lines ${lines.slice(0, -1).join(', ')} and ${lines[lines.length - 1]} were left out: ${whys}.`
}

/**
 * How a sentence that counts the rows of a table ends: that the text `outside` the table was left out where
 * the table was taken from inside a longer text, and the lines that were left out, with why.
 */
export const rowsEnd = (leftOut: readonly LineLeftOut[], outside = false): string => `${outside ? '; the text outside the table was left out' : ''}.${leftOutSaid(leftOut)}`

/** After a table became a Sankey: how many rows of the table it was made from (two rows of one pair are two), and how that sentence ends (`rowsEnd`). */
export const madeFromRows = (rows: number, leftOut: readonly LineLeftOut[] = [], outside = false): string => `Made a Sankey from ${counted(rows, 'row')}${rowsEnd(leftOut, outside)}`
