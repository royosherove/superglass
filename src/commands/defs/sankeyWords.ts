/**
 * What a person reads of a Sankey. No import: the file is words; a number in a sentence is handed in by whoever
 * holds its bound. No word of a pasted text or of a file stands in a sentence: a row is named by the number of
 * its line.
 */

const counted = (count: number, one: string): string => `${count.toLocaleString('en')} ${count === 1 ? one : `${one}s`}`

/** Why a line of a pasted table was left out, as a sentence ends with it. */
const WHY_LEFT_OUT = {
  cells: 'too few cells',
  name: 'no name',
  number: 'no amount',
  below: 'an amount below 0',
  large: 'an amount that is too large',
  itself: 'from a bar to itself',
  total: 'a total',
} as const

/** A line of a pasted table that was left out, and why. */
export interface LineLeftOut {
  line: number
  fault: keyof typeof WHY_LEFT_OUT
}

/**
 * The lines of a pasted table that were left out, by their numbers, and why, each reason once; past three,
 * how many and the first. Empty where none was.
 */
function leftOutSaid(leftOut: readonly LineLeftOut[]): string {
  if (leftOut.length === 0) return ''
  const lines = leftOut.map((row) => row.line)
  const whys = [...new Set(leftOut.map((row) => WHY_LEFT_OUT[row.fault]))].join(', ')
  if (lines.length === 1) return ` Line ${lines[0]} was left out: ${whys}.`
  if (lines.length > 3) return ` ${counted(lines.length, 'line')} were left out (${whys}), the first is line ${lines[0]}.`
  return ` Lines ${lines.slice(0, -1).join(', ')} and ${lines[lines.length - 1]} were left out: ${whys}.`
}

/** After a pasted table became a Sankey: how many rows of the table it was made from (two rows of one pair are two), and the lines that were left out, with why. */
export const madeFromRows = (rows: number, leftOut: readonly LineLeftOut[] = []): string => `Made a Sankey from ${counted(rows, 'row')}.${leftOutSaid(leftOut)}`

/** A pasted table that has more rows or more characters than a Sankey takes, and was pasted as text. */
export const tableTooLong = (most: number, of: 'rows' | 'characters'): string => `This table is too long for a Sankey (${most.toLocaleString('en')} ${of} at the most), so it was pasted as text.`

/** A table pasted into a drawing that holds as many Sankeys as it can, and was pasted as text. */
export const drawingFullOfSankeys = (most: number): string => `This drawing holds ${most.toLocaleString('en')} Sankeys, the most it can, so the table was pasted as text.`

/** Why “Paste as text instead” is greyed: the drawing does not stand as a paste that made a Sankey left it. */
export const NO_PASTED_SANKEY = 'For a table that was just pasted as a Sankey'

/** Why a pasted table whose rows read stayed a text, as a sentence begins with it. */
const WHY_KEPT_A_TEXT = {
  heading: 'The heading of this table names no From, To and Amount, so it',
  two: 'Two rows are too few for a Sankey, so the table',
} as const

/** A pasted table whose rows read and that a rule of the reader kept a text: which rule, and that it was pasted as text. */
export const tableKeptText = (why: keyof typeof WHY_KEPT_A_TEXT): string => `${WHY_KEPT_A_TEXT[why]} was pasted as text.`

/** The command that the message of such a table offers. */
export const MAKE_SANKEY_TITLE = 'Make a Sankey instead'

/** Why “Make a Sankey instead” is greyed: the drawing does not stand as the paste of such a table left it. */
export const NO_TABLE_AS_TEXT = 'For a table that was just pasted as text'

/** The Sankey that “Add a Sankey” lays where the clipboard holds no table: one bar that splits into three, 100 in all. */
export const SANKEY_STARTER = {
  from: 'Tickets',
  to: [
    ['Solved', 60],
    ['Handed over', 30],
    ['Closed', 10],
  ],
} as const

/** After the starter was laid: what it is, the key that changes an amount (handed in as the keyboard names it), and how a person makes one of their own. */
export const starterSaid = (enter: string): string => `A starter Sankey. Press ${enter} on a band to change its amount, or paste your own rows of from, to and amount.`

/** The command that opens the amount of the picked band in place. */
export const AMOUNT_TITLE = 'Change the amount of this band'

/** The row of that command in the right-click menu of a band. */
export const AMOUNT_ROW = 'Amount'

/** Under the field of an amount, where what was typed is no amount. */
export const NO_AMOUNT = 'An amount is a number, 0 or more.'

/**
 * In the look of a band, where the width of a line would stand: what makes a band as thick as it is (the amount
 * as its writer writes it; null where several bands say different amounts), and under it how a person changes it.
 */
export const THICKNESS = 'Thickness'
export const thicknessSaid = (amount: string | null): string => (amount === null ? 'Its amount.' : `Its amount, ${amount}.`)
export const THICKNESS_HINT = 'Change the amount to change it.'

/** At an end of several bands that do not start, or do not end, at one bar. */
export const SEVERAL_BARS = 'Several bars'


/** “Add a Sankey” in a drawing that holds as many Sankeys as it can. */
export const noRoomForSankey = (most: number): string => `This drawing holds ${most.toLocaleString('en')} Sankeys, the most it can, so none was added.`

/** The word of the thing: the row of a bar's and of a band's menu that holds what is changed of its Sankey, and the row that adds one to the empty drawing. */
export const SANKEY = 'Sankey'

/** The row that holds the styles, and the name of each style by its word in the file. */
export const STYLE_ROW = 'Style'
export const STYLE_NAMES = { ribbons: 'Ribbons', paper: 'Paper', outline: 'Outline', labelled: 'Labelled' } as const

/** The command that gives a style to the picked Sankeys, and the words that find it in the list of commands. */
export const styleTitle = (name: string): string => `Sankey style: ${name}`
export const STYLE_KEYWORDS = 'look bands flow'

/** The row that holds the colours, and the name of each set of colours by its word in the file. */
export const COLOURS_ROW = 'Colours'
export const COLOUR_NAMES = { drawing: 'Drawing colours', pastel: 'Pastel', meaning: 'By meaning', one: 'One colour' } as const

/** The command that gives colours to the picked Sankeys, and the words that find it in the list of commands. */
export const coloursTitle = (name: string): string => `Sankey colours: ${name}`
export const COLOURS_KEYWORDS = 'palette hues look'

/** After colours were chosen that replaced colours of a person's own: how many, and the way back with its key (“ (⌘Z)”, or nothing where it has none). */
export const coloursReplaced = (name: string, own: number, undoKey: string): string =>
  `${coloursTitle(name)}. ${own.toLocaleString('en')} ${own === 1 ? 'colour of your own was' : 'colours of your own were'} replaced. Undo${undoKey} takes ${own === 1 ? 'it' : 'them'} back.`

/** Under a word of a style or of colours that this build does not draw: where it comes from, and what is drawn in its place. */
export const fromNewer = (drawnAs: string): string => `From a newer version. Drawn as ${drawnAs}.`

/** The row, ticked while every column stands one step lower than the one before it in the 3D view; its command, what it does and the words that find it. */
export const STEPS_ROW = 'Steps down in 3D'
export const STEPS_TITLE = 'Sankey: steps down in 3D'
export const STEPS_HINT = 'Each column stands one step lower than the one before it'
export const STEPS_KEYWORDS = 'staircase stairs flat fall columns flow'

/** Why a command of a Sankey is greyed: nothing of a Sankey is picked. */
export const NO_SANKEY_PICKED = 'For a bar or a band of a Sankey'

/** A bar that has no name, at the head of a sentence and inside one. */
export const A_BAR = { head: 'A bar', inside: 'a bar', again: 'that bar' } as const

/** What a bar sends on, as a sentence of it and the head of its group in the sheet of amounts say it. */
export const sendsOnSaid = (amount: string): string => `sends on ${amount}`

/**
 * A part of a whole in percent, as a sentence says it: a whole number; "under 1%" and "over 99%" where it would
 * round to nothing or to all. Null where there is nothing to say a share of: no part, or no whole.
 */
export function shareSaid(part: number, whole: number): string | null {
  if (!(part > 0) || !(whole > 0)) return null
  const percent = Math.round((part / whole) * 100)
  if (percent === 0) return 'under 1%'
  return percent >= 100 && part < whole ? 'over 99%' : `${Math.min(percent, 100)}%`
}

/**
 * A picked band in the status line: `“Salary” to “Budget”: $80, 80% of what “Budget” takes in. Enter changes
 * the amount.` The names come in their marks (null: a bar without a name), the amount as its writer writes it,
 * the share from `shareSaid` (null: no share is said), and `key` is the key that changes the amount, written
 * out; without one the last sentence is left out.
 */
export function pickedBand(from: string | null, to: string | null, amount: string, share: string | null, key: string | undefined): string {
  const of = share === null ? '' : `, ${share} of what ${to ?? A_BAR.again} takes in`
  return `${from ?? A_BAR.head} to ${to ?? A_BAR.inside}: ${amount}${of}.${key ? ` ${key} changes the amount.` : ''}`
}

/**
 * A picked bar in the status line: `“Budget”: takes in $100, sends on $80. $20 goes no further.` A first bar
 * only sends on and a last bar only takes in; a bar that sends on more than it takes in says what starts there.
 * `said` writes an amount. Without `apartSaid` the last sentence is left out: it is the two amounts apart, for a
 * line that has more to say and no room.
 */
export function pickedBar(name: string | null, takesIn: number, sendsOn: number, said: (amount: number) => string, apartSaid = true): string {
  const both = takesIn > 0 && sendsOn > 0
  const flows = both ? `takes in ${said(takesIn)}, ${sendsOnSaid(said(sendsOn))}` : sendsOn > 0 ? sendsOnSaid(said(sendsOn)) : `takes in ${said(takesIn)}`
  // To the hundredth, as an amount is written: sums of amounts differ by less than that without meaning it.
  const apart = Math.round(Math.abs(takesIn - sendsOn) * 100) / 100
  const rest = apartSaid && both && apart > 0 ? ` ${said(apart)} ${takesIn > sendsOn ? 'goes no further' : 'starts here'}.` : ''
  return `${name ?? A_BAR.head}: ${flows}.${rest}`
}

/**
 * A whole picked Sankey in the status line: `Sankey: 9 bars, 8 bands, $100 in all. 3 bands are thinner than a
 * line.` `inAll` is what enters it, as the writer of an amount writes it; `thin` counts its bands that carry an
 * amount and are drawn as a line.
 */
export function pickedSankey(bars: number, bands: number, inAll: string, thin: number): string {
  const thinner = thin === 0 ? '' : ` ${thin === 1 ? '1 band is' : `${counted(thin, 'band')} are`} thinner than a line.`
  return `${SANKEY}: ${counted(bars, 'bar')}, ${counted(bands, 'band')}, ${inAll} in all.${thinner}`
}
