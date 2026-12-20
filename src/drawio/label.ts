import { labelSigns } from '../import/labelSigns'
import { cleanText } from '../model/line'
import { DRAWIO_LIMITS } from './limits'

/** What a reference in an HTML label is read as: the five of XML and the blank that does not break. */
const REFERENCES: ReadonlyArray<readonly [name: string, read: string]> = [
  ['lt;', '<'],
  ['gt;', '>'],
  ['amp;', '&'],
  ['quot;', '"'],
  ['apos;', "'"],
  ['nbsp;', ' '],
]

const OPENS_A_TAG = /[a-z/!?]/i

/** The tags that begin and end a line of a label. */
const BLOCKS: ReadonlySet<string> = new Set(['p', 'div', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'tr', 'blockquote', 'pre', 'hr'])

/** The cells of a table row, which stand side by side on its line. */
const CELLS: ReadonlySet<string> = new Set(['td', 'th'])

/** The tag of a table row. */
const ROW = 'tr'

/** The tags whose text is no word of the label. */
const NOT_WORDS: ReadonlySet<string> = new Set(['script', 'style'])

/** The next-line control, which ends a line as a line feed does. */
const NEXT_LINE = String.fromCharCode(133)

const isLetterOrDigit = (code: number): boolean => (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122)

/** The name of a tag in small letters: the letters and digits from a place on. */
function nameAt(html: string, from: number): string {
  let to = from
  while (isLetterOrDigit(html.charCodeAt(to))) to++
  return html.slice(from, to).toLowerCase()
}

/** The place after the first end tag of a name from a place on: the end of the text where there is none. */
function afterEndTag(html: string, name: string, from: number): number {
  for (let at = html.indexOf('</', from); at >= 0; at = html.indexOf('</', at + 2)) {
    if (nameAt(html, at + 2) !== name) continue
    const close = html.indexOf('>', at)
    return close < 0 ? html.length : close + 1
  }
  return html.length
}

/**
 * The lines of a label as its words are laid: a run of blanks is one blank, a line break is laid before the
 * next word alone, and so no line begins or ends with a blank and the label begins and ends with no line break.
 */
function linesOfWords() {
  const laid: string[] = []
  let letters = 0
  const lay = (text: string): void => {
    laid.push(text)
    letters += text.length
  }
  let holdsWords = false
  let blankOwed = false
  let breaksOwed = 0
  const lineBreak = (): void => {
    breaksOwed++
    holdsWords = false
  }
  return {
    words(text: string): void {
      if (text === '') return
      if (holdsWords && blankOwed) lay(' ')
      if (!holdsWords && laid.length > 0) lay('\n'.repeat(breaksOwed))
      lay(text)
      holdsWords = true
      blankOwed = false
      breaksOwed = 0
    },
    blank(): void {
      blankOwed = holdsWords
    },
    lineBreak,
    /** The start or the end of a block: the line ends where it holds words. */
    blockEdge(): void {
      if (holdsWords) lineBreak()
    },
    /** How many characters are laid. */
    laid: (): number => letters,
    whole: (): string => laid.join(''),
  }
}

/** Where a cell of a table row begins in the words of a label: the row of the label that it is of, and how many characters were laid before it. */
interface CellStart {
  row: number
  from: number
}

/**
 * The words of a label as they were laid, before they are cleaned, and where the cells of its table rows begin in
 * them: as many as are told apart, and one more of a label that has more.
 */
export interface TableRead {
  words: string
  starts: CellStart[]
}

export const newTable = (): TableRead => ({ words: '', starts: [] })

/**
 * The words of an HTML label on the lines that it had. A block and a list item stand on a line of their own, the
 * cells of a table row side by side, a `br` and a line feed are a line break each. Every other tag is dropped
 * with its attributes; a script, a style and a comment are dropped with what stands in them, to the end of the
 * label where they have no end. A reference is read once (words that spell a tag after that stay words). One
 * pass: any other tag that never closes stays words, and is looked for no further. `starts`: where each cell of a
 * table row begins in those words is added to it, in the same pass.
 */
export function wordsOfHtml(html: string, starts?: CellStart[]): string {
  const lastClose = html.lastIndexOf('>')
  const lines = linesOfWords()
  let row = 0
  let from = 0
  let at = 0
  /** Lays the words up to here and reads on from a later place. */
  const readOnFrom = (next: number): void => {
    lines.words(html.slice(from, at))
    from = at = next
  }
  while (at < html.length) {
    const mark = html[at]
    if (mark === '&') {
      const reference = REFERENCES.find(([name]) => html.startsWith(name, at + 1))
      if (!reference) at++
      else {
        readOnFrom(at + 1 + reference[0].length)
        if (reference[1] === ' ') lines.blank()
        else lines.words(reference[1])
      }
    } else if (mark === '<') {
      const ends = html[at + 1] === '/'
      const name = nameAt(html, at + (ends ? 2 : 1))
      if (html.startsWith('<!--', at)) {
        const close = html.indexOf('-->', at + 2)
        readOnFrom(close < 0 ? html.length : close + 3)
      } else if (!ends && NOT_WORDS.has(name)) {
        readOnFrom(at < lastClose ? afterEndTag(html, name, html.indexOf('>', at) + 1) : html.length)
      } else if (at < lastClose && OPENS_A_TAG.test(html.charAt(at + 1))) {
        readOnFrom(html.indexOf('>', at) + 1)
        if (!ends && name === ROW) row++
        if (BLOCKS.has(name)) lines.blockEdge()
        else if (!ends && name === 'br') lines.lineBreak()
        else if (!ends && CELLS.has(name)) {
          lines.blank()
          if (starts && starts.length <= DRAWIO_LIMITS.tableCells) starts.push({ row, from: lines.laid() })
        }
      } else at++
    } else if (mark === ' ' || mark === '\t') {
      readOnFrom(at + 1)
      lines.blank()
    } else if (mark === '\n' || mark === '\r' || mark === NEXT_LINE) {
      readOnFrom(at + (mark === '\r' && html[at + 1] === '\n' ? 2 : 1))
      lines.lineBreak()
    } else at++
  }
  readOnFrom(at)
  return lines.whole()
}

/**
 * A label as a diagram keeps it: the words of an HTML label or the value as it is, with the signs that draw
 * nothing read as a label of a file of another format keeps them, cleaned as every text of a diagram is. `table`: what the one pass over an HTML label says of its table rows is kept in it.
 */
export function labelOf(value: string, html: boolean, table?: TableRead): string {
  const words = html ? wordsOfHtml(value, table?.starts) : value
  if (table) table.words = words
  return cleanText(labelSigns(words), 'label')
}

/** Words of a label on one line, cleaned as a label is: every end of a line in them is a blank, a separator of lines too. */
const onOneLine = (words: string): string => cleanText(labelSigns(words), 'line').trim()

/**
 * The words of the cells of the table rows of a label, a list for each row: each cell from where it begins up to
 * the next, the last to the end of the label, cleaned as a label is and on one line, so that a cell keeps what a
 * label keeps. Words before the first cell are a row of their own. None of a label with no cell, and none of one with more cells than are told apart.
 */
export function rowsOf({ words, starts }: TableRead): string[][] {
  if (starts.length === 0 || starts.length > DRAWIO_LIMITS.tableCells) return []
  const piece = (from: number, to?: number): string => onOneLine(words.slice(from, to))
  const before = piece(0, starts[0].from)
  const rows: string[][] = before ? [[before]] : []
  starts.forEach(({ row, from }, at) => {
    const cell = piece(from, starts[at + 1]?.from)
    if (at > 0 && starts[at - 1].row === row) rows[rows.length - 1].push(cell)
    else rows.push([cell])
  })
  return rows
}
