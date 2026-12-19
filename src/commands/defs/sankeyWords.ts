/**
 * What a person reads of a Sankey. The file is words; a number in a sentence is handed in by whoever holds its
 * bound. No word of a pasted text or of a file stands in a sentence: a row is named by the number of its line.
 * Its one import is the sentence of the rows of a table, which the command line says too.
 */

/** After a pasted table became a Sankey: how many of its rows it was made from, what was left out, and why. */
export { madeFromRows } from '../../model/sankeyRowsSaid.ts'

const counted = (count: number, one: string): string => `${count.toLocaleString('en')} ${count === 1 ? one : `${one}s`}`

/** A pasted table that has more rows or more characters than a Sankey takes, and was pasted as text. */
export const tableTooLong = (most: number, of: 'rows' | 'characters'): string => `This table is too long for a Sankey (${most.toLocaleString('en')} ${of} at the most), so it was pasted as text.`

/** A table pasted into a drawing that holds as many Sankeys as it can, and was pasted as text. */
export const drawingFullOfSankeys = (most: number): string => `This drawing holds ${most.toLocaleString('en')} Sankeys, the most it can, so the table was pasted as text.`

/** Why “Paste as text instead” is greyed: the drawing does not stand as a paste that made a Sankey left it. */
export const NO_PASTED_SANKEY = 'For a table that was just pasted as a Sankey'

/**
 * Why a pasted table whose rows read stayed a text, as a sentence begins with it. The first row of such a
 * table may be a heading of other words or a row whose amount does not read: the sentence is true of both.
 */
const WHY_KEPT_A_TEXT = {
  heading: 'The first row of this table has no amount and names no From, To and Amount, so the table',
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
 * What keeps a bar under a hand from going further, as the line says it while the bar is held: `“Budget” feeds
 * “Rent”: it stays left of it.` for a bar that would stand nearer to a bar that it feeds, or that feeds it,
 * than a band keeps clear; `Further and the band to “Rent” would be drawn thinner than $30.` for a band of the
 * bar (`leaves`: the band leaves the bar in hand) that could not keep its width; and where the bar is as far
 * from its Sankey as a bar goes.
 */
export const stopFeeds = (from: string | null, to: string | null): string => `${from ?? A_BAR.head} feeds ${to ?? A_BAR.inside}: it stays left of it.`
export const stopThinner = (leaves: boolean, other: string | null, amount: string): string => `Further and the band ${leaves ? 'to' : 'from'} ${other ?? A_BAR.inside} would be drawn thinner than ${amount}.`
export const STOP_FAR = 'This is as far from its Sankey as a bar goes.'

/** After a bar was let go over another bar: `“Rent” was put beside “Food”.` */
export const putBeside = (bar: string | null, other: string | null): string => `${bar ?? A_BAR.head} was put beside ${other ?? A_BAR.inside}.`

/**
 * After the amounts of a picked bar that stands by hand: `By hand: 90 along, 70 across.` The two numbers are
 * those of the record: how far the bar stands from its laid place along the flow and across it. One that is
 * nought is left out.
 */
export function byHandSaid(along: number, across: number): string {
  const steps = [along !== 0 && `${along.toLocaleString('en')} along`, across !== 0 && `${across.toLocaleString('en')} across`].filter((step) => step !== false)
  return `By hand: ${steps.join(', ')}.`
}

/**
 * After the amounts of a picked bar whose place by hand the drawing does not follow: `Set by hand, not followed
 * now: “Food” stands there.` The cause is one of `NOT_FOLLOWED`.
 */
export const notFollowedSaid = (cause: string): string => `Set by hand, not followed now: ${cause}`
export const NOT_FOLLOWED = {
  beside: (other: string | null): string => `${other ?? A_BAR.head} stands there.`,
  feeds: (from: string | null, to: string | null): string => `${from ?? A_BAR.inside} feeds ${to ?? A_BAR.inside}.`,
  far: 'it is too far from its Sankey.',
  many: 'too many bars by hand stand over one another.',
} as const

/**
 * A whole picked Sankey in the status line: `Sankey: 9 bars, 8 bands, $100 in all. 3 bands are thinner than a
 * line.` `inAll` is what enters it, as the writer of an amount writes it; `thin` counts its bands that carry an
 * amount and are drawn as a line.
 */
export function pickedSankey(bars: number, bands: number, inAll: string, thin: number): string {
  const thinner = thin === 0 ? '' : ` ${thin === 1 ? '1 band is' : `${counted(thin, 'band')} are`} thinner than a line.`
  return `${SANKEY}: ${counted(bars, 'bar')}, ${counted(bands, 'band')}, ${inAll} in all.${thinner}`
}
