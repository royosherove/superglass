/**
 * The other ways in which a table of from, to and amount is written: on a page, in an answer of an agent, in a
 * terminal. Each form writes the text anew as rows between tabs, a row a line, for the one reader of rows
 * (`./sankeyTable.ts`): a heading, an amount, a name and a bound are read there and nowhere else.
 *
 * The text is a stranger's, and its length is bounded by the caller. Every form walks it once from the left
 * and no pattern here can try one place twice. Of a text with tags nothing is kept but the words of its cells,
 * and none of it is ever handed to a page. Every cell goes through the cleaner of a line.
 */
import { cleanText, jsonOf, withSingleSpaces } from './line'

/**
 * A text written as rows between tabs. A `drawn` form says by itself that it is a table: a row of it that
 * fails is left out. Any other form is as often a sentence, a line of code or a listing: it is a table from
 * three rows on, and no row of it may fail.
 */
export interface TableWritten {
  lines: string[]
  drawn: boolean
}

/** The cells of one row that are read, and the rows that are made before the reader counts them. */
const MOST_CELLS = 16
const MOST_ROWS = 4_000

const TAB = '\t'
const QUOTE = 0x22
const BACKSLASH = 0x5c
const PIPE = 0x7c
const GREATER = 0x3e
/** The upright lines of a box: light, heavy and double. */
const BOX_UPRIGHTS: ReadonlySet<number> = new Set([0x2502, 0x2503, 0x2551])
const BOX_FIRST = 0x2500
const BOX_LAST = 0x257f
/** What a rule of a drawn table is made of beside box lines, and what makes it a rule: a minus or an equal sign. */
const RULE_MARKS: ReadonlySet<string> = new Set(['+', '-', '=', ':', '|'])
const RULE_LINES: ReadonlySet<string> = new Set(['-', '='])
/** The arrows of one letter: to the right, light, double, long and heavy. */
const ARROWS: ReadonlySet<number> = new Set([0x2192, 0x21d2, 0x27f6, 0x2794, 0x279c, 0x27a1])
/** What stands before a row of a list. */
const BULLETS: ReadonlySet<string> = new Set(['-', '*', '•', '·'])
const BEGINS_A_NUMBER = /^[\d.+\-−\p{Sc}]/u

/** White space inside a line, as `trim` takes it. */
export function isBlank(code: number): boolean {
  if (code === 0x20 || code === 0x09 || code === 0xa0) return true
  return code === 0x1680 || (code >= 0x2000 && code <= 0x200a) || code === 0x2028 || code === 0x2029 || code === 0x202f || code === 0x205f || code === 0x3000
}

/** A cell on one line; in quotes where it begins with one, so that the reader of rows gives it back as it is. */
export function cellWritten(cell: string): string {
  const line = cleanText(cell, 'line').trim()
  return line.charCodeAt(0) === QUOTE ? `"${line.replaceAll('"', '""')}"` : line
}

const rowWritten = (cells: readonly string[]): string => cells.map(cellWritten).join(TAB)

/**
 * The names that a heading or a key gives each of the three columns, in small letters. A start and an end are
 * not among them: they are times as often as bars.
 */
const COLUMNS = {
  from: ['from', 'source', 'src', 'origin', 'sender'],
  to: ['to', 'target', 'destination', 'dest', 'recipient'],
  amount: ['amount', 'value', 'flow', 'weight', 'count', 'quantity', 'qty', 'size', 'volume', 'total', 'sum'],
} as const
export type Column = keyof typeof COLUMNS
const COLUMN_OF: ReadonlyMap<string, Column> = new Map(Object.entries(COLUMNS).flatMap(([column, names]) => names.map((name) => [name, column as Column])))

/**
 * The column that a cell of a heading or a key of an object names by its first word, whatever its capitals:
 * "Amount (USD)" and "from_account" name theirs.
 */
export const columnNamed = (said: string): Column | undefined => COLUMN_OF.get(said.trim().toLowerCase().split(/[^a-z]/, 1)[0])

/** The marks that an answer writes round a word to make it strong or code, one pair at each end. */
const EMPHASIS = ['**', '__', '*', '_', '`'] as const

/** A cell without the marks that make its words strong, as an answer writes them between pipes: a total is often written so. */
export function withoutEmphasis(cell: string): string {
  const mark = EMPHASIS.find((pair) => cell.length > 2 * pair.length && cell.startsWith(pair) && cell.endsWith(pair))
  return mark === undefined ? cell : cell.slice(mark.length, -mark.length).trim()
}

/* ------------------------------------------------ pipes and box lines */

const isBoxLine = (code: number): boolean => code >= BOX_FIRST && code <= BOX_LAST

/** A line of a drawn table that holds no cell: only the marks of a rule, and one that draws a line among them. */
function isRule(line: string): boolean {
  let lined = false
  for (let at = 0; at < line.length; at += 1) {
    const code = line.charCodeAt(at)
    const mark = line.charAt(at)
    if (isBoxLine(code) ? !BOX_UPRIGHTS.has(code) : RULE_LINES.has(mark)) lined = true
    else if (!isBlank(code) && !BOX_UPRIGHTS.has(code) && !RULE_MARKS.has(mark)) return false
  }
  return lined
}

function holdsBoxUpright(line: string): boolean {
  for (let at = 0; at < line.length; at += 1) if (BOX_UPRIGHTS.has(line.charCodeAt(at))) return true
  return false
}

/**
 * The cells of a row between uprights: box lines where the row holds one, else pipes; a pipe behind a
 * backslash is a pipe of its cell, and the marks of strong letters come off a cell between pipes. An upright
 * at either end of the row holds no cell. Nothing where the row holds no upright.
 */
function cellsBetweenUprights(line: string): string[] | undefined {
  const box = holdsBoxUpright(line)
  const cells: string[] = []
  let cell = ''
  let from = 0
  for (let at = 0; at < line.length && cells.length <= MOST_CELLS; at += 1) {
    const code = line.charCodeAt(at)
    if (!(box ? BOX_UPRIGHTS.has(code) : code === PIPE)) continue
    const escaped = !box && line.charCodeAt(at - 1) === BACKSLASH
    cell += line.slice(from, escaped ? at - 1 : at)
    from = escaped ? at : at + 1
    if (escaped) continue
    cells.push(cell)
    cell = ''
  }
  if (cells.length === 0) return undefined
  cells.push(cell + line.slice(from))
  if (cells[0].trim() === '') cells.shift()
  if (cells.at(-1)?.trim() === '') cells.pop()
  return cells.map((text) => (box ? text.trim() : withoutEmphasis(text.trim())))
}

/**
 * A table drawn with pipes or with box lines, as a terminal, a page of notes or an answer writes it: its rules
 * (signs, box lines, the dashes and colons under a heading) hold no row, and the words round it are no part of it.
 * A rule or a box line draws the table; pipes alone part the commands of a terminal as often as cells.
 */
function drawnRows(text: string): TableWritten | undefined {
  let rows = 0
  let drawn = false
  const lines = text.split('\n').map((given) => {
    const line = given.trim()
    const rule = line !== '' && isRule(line)
    drawn ||= rule || holdsBoxUpright(line)
    const cells = line === '' || rule ? undefined : cellsBetweenUprights(line)
    if (cells === undefined || rows > MOST_ROWS) return ''
    rows += 1
    return rowWritten(cells)
  })
  return rows === 0 ? undefined : { lines, drawn }
}

/* ------------------------------------------------------ a text of tags */

const SAYS_A_TABLE = /<t(?:able|r|d|h)[\s>]/i
const CELL_TAGS: ReadonlySet<string> = new Set(['td', 'th'])
/** The tags whose text is no word of a cell. */
const NOT_WORDS: ReadonlySet<string> = new Set(['script', 'style', 'head', 'title', 'template'])
/** The tags that part no two words. */
const INSIDE_A_WORD: ReadonlySet<string> = new Set(['a', 'b', 'i', 'u', 's', 'em', 'strong', 'span', 'code', 'sub', 'sup', 'small', 'mark', 'font', 'abbr'])
const NAMED_MARKS: ReadonlyMap<string, string> = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
  ['nbsp', ' '],
])
/** The longest name or number of a mark between `&` and `;`. */
const MOST_MARK = 8
const MOST_CODE_POINT = 0x10ffff

const isTagLetter = (code: number): boolean => (code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a)

interface Tag {
  name: string
  closes: boolean
  end: number
}

/** The place behind the `>` that ends a tag; a `>` inside quotes of an attribute ends none. */
function tagEnds(text: string, from: number): number {
  for (let at = from; at < text.length; at += 1) {
    const code = text.charCodeAt(at)
    if (code === GREATER) return at + 1
    if (code !== QUOTE && code !== 0x27) continue
    const close = text.indexOf(text.charAt(at), at + 1)
    if (close < 0) break
    at = close
  }
  return text.length
}

/** The place behind the tag that closes `name`, whatever its capitals. */
function closedAt(text: string, name: string, from: number): number {
  for (let at = text.indexOf('</', from); at >= 0; at = text.indexOf('</', at + 2)) {
    if (text.slice(at + 2, at + 2 + name.length).toLowerCase() === name) return tagEnds(text, at)
  }
  return text.length
}

/** The tag that opens at `at`, or a comment as a tag with no name; nothing where the `<` begins no tag. */
function tagAt(text: string, at: number): Tag | undefined {
  if (text.startsWith('<!--', at)) {
    const close = text.indexOf('-->', at + 4)
    return { name: '', closes: false, end: close < 0 ? text.length : close + 3 }
  }
  const closes = text.charAt(at + 1) === '/'
  const begin = at + (closes ? 2 : 1)
  let end = begin
  while (isTagLetter(text.charCodeAt(end))) end += 1
  if (end === begin) return undefined
  const name = text.slice(begin, end).toLowerCase()
  const after = tagEnds(text, end)
  return { name, closes, end: !closes && NOT_WORDS.has(name) ? closedAt(text, name, after) : after }
}

/** The letter that a mark between `&` and `;` says, or nothing where it is none. */
function markSaid(mark: string): string | undefined {
  if (mark.charAt(0) !== '#') return NAMED_MARKS.get(mark)
  const hex = mark.charAt(1) === 'x' || mark.charAt(1) === 'X'
  const digits = mark.slice(hex ? 2 : 1)
  if (!(hex ? /^[0-9a-f]+$/i : /^[0-9]+$/).test(digits)) return undefined
  const code = Number.parseInt(digits, hex ? 16 : 10)
  return code > MOST_CODE_POINT ? undefined : String.fromCodePoint(code)
}

/** The words of a cell with each mark (`&amp;`, `&#38;`) as the letter that it says. */
function withMarksSaid(words: string): string {
  let said = ''
  let from = 0
  for (let at = words.indexOf('&'); at >= 0; at = words.indexOf('&', at + 1)) {
    const mark = words.slice(at + 1, at + 2 + MOST_MARK)
    const length = mark.indexOf(';')
    const letter = length < 0 ? undefined : markSaid(mark.slice(0, length))
    if (letter === undefined) continue
    said += words.slice(from, at) + letter
    at += length + 1
    from = at + 1
  }
  return said + words.slice(from)
}

/** The rows of a text of tags while they are gathered: the row and the cell that stand open. */
interface Gathering {
  rows: string[][]
  row?: string[]
  cell?: string
}

function cellEnds(table: Gathering): void {
  if (table.cell !== undefined && table.row !== undefined && table.row.length < MOST_CELLS) table.row.push(withSingleSpaces(withMarksSaid(table.cell)))
  table.cell = undefined
}

function rowEnds(table: Gathering): void {
  cellEnds(table)
  if (table.row !== undefined && table.row.length > 0) table.rows.push(table.row)
  table.row = undefined
}

/** What a tag does to the table: a row or a cell opens or ends; any other tag parts two words of a cell, or none. */
function tagTaken(table: Gathering, tag: Tag): void {
  if (tag.name === 'tr' || tag.name === 'table') {
    rowEnds(table)
    if (tag.name === 'tr' && !tag.closes) table.row = []
  } else if (CELL_TAGS.has(tag.name)) {
    cellEnds(table)
    table.row ??= []
    if (!tag.closes) table.cell = ''
  } else if (table.cell !== undefined && tag.name !== '' && !INSIDE_A_WORD.has(tag.name)) table.cell += ' '
}

/**
 * A table of tags (`table`, `tr`, `td`, `th`), as a page writes it and as a browser copies it: the words of
 * its cells, row by row. The tags are walked as text and nothing of them is kept: no attribute, no script, no
 * style, no comment.
 */
export function tagRows(text: string): TableWritten | undefined {
  if (!SAYS_A_TABLE.test(text)) return undefined
  const table: Gathering = { rows: [] }
  let at = 0
  while (at < text.length && table.rows.length <= MOST_ROWS) {
    const open = text.indexOf('<', at)
    const tag = open < 0 ? undefined : tagAt(text, open)
    const wordsEnd = open < 0 ? text.length : tag === undefined ? open + 1 : open
    if (table.cell !== undefined) table.cell += text.slice(at, wordsEnd)
    if (tag !== undefined) tagTaken(table, tag)
    at = tag?.end ?? wordsEnd
  }
  rowEnds(table)
  return table.rows.length === 0 ? undefined : { lines: table.rows.map(rowWritten), drawn: true }
}

/* ---------------------------------------------------- a list of objects */

/** The text as JSON: a list, or an object a line; nothing where it is neither. */
function jsonSaid(text: string): unknown {
  try {
    return jsonOf(text)
  } catch {
    if (text.charAt(0) !== '{') return undefined
  }
  const rows = text.split('\n').flatMap((given) => {
    const line = given.trim()
    return line === '' ? [] : [line.endsWith(',') ? line.slice(0, -1) : line]
  })
  try {
    return jsonOf(`[${rows.join(',')}]`)
  } catch {
    return undefined
  }
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

/** The list itself, or the first list that an object holds (`{"links": [...]}`). */
function listOf(said: unknown): unknown[] | undefined {
  if (Array.isArray(said)) return said
  return isObject(said) ? Object.values(said).find((value): value is unknown[] => Array.isArray(value)) : undefined
}

function cellOfJson(value: unknown): string {
  if (typeof value === 'string') return value
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : ''
}

/** Whether an item is a short list that names a bar by a text: lists of numbers alone are points or a grid, no flow. */
const namesABar = (item: unknown): boolean => Array.isArray(item) && (typeof item[0] === 'string' || typeof item[1] === 'string')

/**
 * An item of the list as from, to and amount: a short list in that order where the lists of the text are
 * `listsRead`, or an object by the names of its keys.
 */
function rowOfJson(item: unknown, listsRead: boolean): string {
  if (Array.isArray(item)) return listsRead ? rowWritten(item.slice(0, MOST_CELLS).map(cellOfJson)) : ''
  if (!isObject(item)) return ''
  const cells: Record<Column, string> = { from: '', to: '', amount: '' }
  for (const [key, value] of Object.entries(item).slice(0, MOST_CELLS)) {
    const column = columnNamed(key)
    if (column !== undefined && cells[column] === '') cells[column] = cellOfJson(value)
  }
  return rowWritten([cells.from, cells.to, cells.amount])
}

/**
 * A list of JSON objects with a from, a to and an amount under their common names, or of lists of three of
 * which one at least names a bar by a text.
 */
function jsonRows(text: string): TableWritten | undefined {
  const trimmed = text.trim()
  if (trimmed.charAt(0) !== '[' && trimmed.charAt(0) !== '{') return undefined
  const list = listOf(jsonSaid(trimmed))?.slice(0, MOST_ROWS)
  if (list === undefined || list.length === 0) return undefined
  const listsRead = list.some(namesABar)
  return { lines: list.map((item) => rowOfJson(item, listsRead)), drawn: true }
}

/* ------------------------------------------------ rows that are no table */

/** A line without the mark of a list before it. */
function withoutBullet(line: string): string {
  return BULLETS.has(line.charAt(0)) && isBlank(line.charCodeAt(1)) ? line.slice(2).trim() : line
}

/** Every line that says something as a row of three cells, a rule under a heading as none; nothing where one line is no row of the form. */
function rowsOfLines(text: string, cellsOf: (line: string) => string[] | undefined): TableWritten | undefined {
  const lines: string[] = []
  for (const given of text.split('\n')) {
    const line = withoutBullet(given.trim())
    const cells = line === '' || isRule(line) ? [] : cellsOf(line)
    if (cells === undefined) return undefined
    lines.push(rowWritten(cells))
  }
  return { lines, drawn: false }
}

/** Where an arrow stands in a line and where it ends: one letter, or minus or equal signs before a greater-than sign. */
function arrowAt(line: string): { at: number; end: number } | undefined {
  for (let at = 0; at < line.length; at += 1) {
    const code = line.charCodeAt(at)
    if (ARROWS.has(code)) return { at, end: at + 1 }
    if (!RULE_LINES.has(line.charAt(at))) continue
    let end = at
    while (line.charCodeAt(end) === code) end += 1
    if (line.charCodeAt(end) === GREATER) return { at, end: end + 1 }
    at = end - 1
  }
  return undefined
}

/** Where the amount begins that ends a line: at its last word that begins as a number does. */
function amountBegins(words: string): number {
  for (let at = words.length - 1; at > 0; at -= 1) {
    if (isBlank(words.charCodeAt(at - 1)) && BEGINS_A_NUMBER.test(words.slice(at, at + 2))) return at
  }
  return -1
}

/** "Salary -> Budget: 5000": the amount stands behind the last colon, or is the last word that begins as a number. */
function cellsByArrow(line: string): string[] | undefined {
  const arrow = arrowAt(line)
  if (arrow === undefined) return undefined
  const rest = line.slice(arrow.end).trim()
  const colon = rest.lastIndexOf(':')
  const amount = colon >= 0 ? colon + 1 : amountBegins(rest)
  if (amount < 0) return undefined
  return [line.slice(0, arrow.at), rest.slice(0, colon >= 0 ? colon : amount), rest.slice(amount)]
}

/** "Salary [5000] Budget": the amount between the two names, in square brackets. A line of a comment (`//`) says nothing. */
function cellsByBrackets(line: string): string[] | undefined {
  if (line.startsWith('//')) return []
  const open = line.indexOf('[')
  const close = line.indexOf(']', open + 1)
  return open < 0 || close < 0 ? undefined : [line.slice(0, open), line.slice(close + 1), line.slice(open + 1, close)]
}

/** Cells in columns, as a terminal writes them: two and more blanks part two cells, one blank is part of a name. */
function cellsByBlanks(line: string): string[] | undefined {
  const cells: string[] = []
  let from = 0
  for (let at = 0; at < line.length && cells.length < MOST_CELLS; at += 1) {
    if (!isBlank(line.charCodeAt(at)) || !isBlank(line.charCodeAt(at + 1))) continue
    cells.push(line.slice(from, at))
    while (isBlank(line.charCodeAt(at + 1))) at += 1
    from = at + 1
  }
  return cells.length === 0 ? undefined : [...cells, line.slice(from)]
}

/**
 * The forms, in the order in which a text is tried as one: tags, JSON, a table of pipes or box lines, amounts
 * in square brackets, arrows, columns of blanks.
 */
export const TABLE_FORMS: readonly ((text: string) => TableWritten | undefined)[] = [
  tagRows,
  jsonRows,
  drawnRows,
  (text) => rowsOfLines(text, cellsByBrackets),
  (text) => rowsOfLines(text, cellsByArrow),
  (text) => rowsOfLines(text, cellsByBlanks),
]
