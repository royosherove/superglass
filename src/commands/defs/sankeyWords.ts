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
