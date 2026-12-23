/**
 * A table of from, to and amount, as a person copies it from a sheet or types it: read into the rows of a
 * Sankey, and written again for a sheet.
 *
 * The text is a stranger's. It is bounded before anything is made of it, every walk goes once from the left, a
 * name is a key of a `Map` and never of an object, and what is answered of a text that is no table holds a
 * line number and a word of this file, never a word of the text. No sentence is said here: a caller says a
 * fault in its own words.
 *
 * Rows between tabs, commas or semicolons are read here. A table in another form (drawn with pipes or box
 * lines, written with tags, as JSON, as arrows) is written as rows between tabs by `./sankeyTableForms.ts`
 * and read here too: one place reads a heading, an amount and a name.
 */
import { labelSigns } from '../import/labelSigns'
import { cleanText, cutTo, withoutLoneHalves, withSingleSpaces } from './line'
import { SANKEY_LIMITS } from './sankey'
import { cellWritten, columnNamed, isBlank, TABLE_FORMS, tagRows, withoutEmphasis } from './sankeyTableForms'
import type { Column, TableWritten } from './sankeyTableForms'
import { LIMITS } from './validate'

/** The longest text and the most rows that are read as a table. */
export const SANKEY_TABLE_LIMITS = { characters: SANKEY_LIMITS.tableCharacters, rows: SANKEY_LIMITS.tableRows } as const

/** A row of the table: the names of two bars and what flows from the first to the second. */
export interface SankeyTableRow {
  from: string
  to: string
  value: number
}

/**
 * Why a row is no row: fewer than three cells or a quote left open, a name left empty, an amount that is no
 * number, below nought or past the largest, or a row from a bar to itself.
 */
export type RowFault = 'cells' | 'name' | 'number' | 'below' | 'large' | 'itself'

/** Why a row was left out of a table that was read: a fault of the row, or the row is a `total` of the rows above it. */
export type LeftOutWhy = RowFault | 'total'

/**
 * A row that was left out, by its line of the text as it was given (the first line is 1); of a text of tags
 * or of JSON, by the place of the row in its table.
 */
export interface RowLeftOut {
  line: number
  fault: LeftOutWhy
}

/**
 * A table as it was read: its rows (two rows of one pair added), how many lines were read as rows (two rows of
 * one pair are two lines), the unit where every row says the same one, the rows left out, how many rows had
 * cells after the third, and whether the text itself says that it is a Sankey. Where the table was taken from
 * inside a longer text and a line `outside` it says something, the answer says so.
 */
export interface SankeyTableRows {
  ok: true
  rows: SankeyTableRow[]
  lines: number
  unit?: string
  leftOut: RowLeftOut[]
  moreCells: number
  sure: boolean
  outside?: true
}

/**
 * A table in another form that a rule of the forms keeps a text though its rows read: its first row holds no
 * amount and names no from, to and amount (`heading`: a heading of other words, or a row whose amount does
 * not read), or it holds `two` rows under its heading where its form asks three. `table` is what it would be
 * read as, that first row left out.
 */
export interface SankeyTableKept {
  why: 'heading' | 'two'
  table: SankeyTableRows
}

/**
 * What a text was read as. A table, or no table: too `long`, too many `rows`, no `separator`, too `few` rows,
 * or a `row` that fails; and with it, where a form `kept` a table that reads a text, that table.
 */
export type SankeyTableRead =
  | SankeyTableRows
  | { ok: false; why: 'long' | 'rows' | 'separator' | 'few'; kept?: SankeyTableKept }
  | { ok: false; why: 'row'; line: number; fault: RowFault; kept?: SankeyTableKept }

/** An amount as it was typed: the number and the unit written with it, or why it is none. */
export type AmountRead = { ok: true; value: number; unit?: string } | { ok: false; fault: 'number' | 'below' | 'large' }

const TAB = 0x09
const QUOTE = 0x22
const PLUS = 0x2b
const COMMA = 0x2c
const MINUS = 0x2d
const SEMICOLON = 0x3b
const FULL_STOP = 0x2e
const ZERO = 0x30
const NINE = 0x39
const SMALL_E = 0x65
const CAPITAL_E = 0x45
const MINUS_SIGN = 0x2212
const BACKTICK = 0x60

/** The three separators, the one that wins first. */
const SEPARATORS = ['\t', ',', ';'] as const
type Separator = (typeof SEPARATORS)[number]

/** A row of three cells between semicolons holds this many of them. */
const SEMICOLONS_OF_A_ROW = 2

/** How a number is written: the mark that parts its groups of three and the mark that stands before its decimals. */
interface Writing {
  group: number
  decimal: number
}
const WITH_POINT: Writing = { group: COMMA, decimal: FULL_STOP }
const WITH_COMMA: Writing = { group: FULL_STOP, decimal: COMMA }

/** The letters that multiply right after the digits, each with the zeros it adds. */
const ZEROS_OF = new Map([
  ['k', 3],
  ['M', 6],
  ['B', 9],
])

/** No power of ten of an amount in range is past this, so a longer one is read as this one. */
const MOST_POWER = 400
const MOST_UNIT = 12
const MONEY_SIGN = /^\p{Sc}$/u
const BEGINS_A_UNIT = /^[\p{L}\p{Sc}%\u2030\u00b0]/u

/** The first lines that say that the text under them is a Sankey, and what stands round them. */
const SAYS_SANKEY: ReadonlySet<string> = new Set(['sankey', 'sankey-beta'])
const SETTINGS_FENCE = '---'
const COMMENT = '%%'

const isDigit = (code: number): boolean => code >= ZERO && code <= NINE

/** The place of the first character from `from` on that is no blank; the separator `but` is none. */
function afterBlanks(text: string, from: number, but = -1): number {
  let at = from
  while (at < text.length && text.charCodeAt(at) !== but && isBlank(text.charCodeAt(at))) at += 1
  return at
}

function afterDigits(text: string, from: number): number {
  let at = from
  while (isDigit(text.charCodeAt(at))) at += 1
  return at
}

/** The blanks that part groups of three digits: a space, the space that never breaks, the thin one and the narrow one. */
const GROUP_BLANKS: ReadonlySet<number> = new Set([0x20, 0xa0, 0x2009, 0x202f])

/**
 * The mark of a group, or a blank, with exactly three digits behind it: one more group of a number written
 * in thousands ("5,000", "5 000"). A cell holds one amount, so a blank between its digits parts no two numbers.
 */
function isGroupAt(text: string, at: number, mark: number): boolean {
  const code = text.charCodeAt(at)
  return (code === mark || GROUP_BLANKS.has(code)) && afterDigits(text, at + 1) === at + 4
}

/**
 * The digits of a number from `from` on, written without its groups, the power of ten that follows them, and
 * where the number ends. The mark of a group is read only between groups of three; the other mark stands
 * before the decimals; `e` with digits is the power, as a sheet writes a large number.
 */
function numberAt(text: string, from: number, writing: Writing): { digits: string; power: number; end: number } | undefined {
  let at = afterDigits(text, from)
  const whole = at - from
  let digits = text.slice(from, at)
  if (whole > 0 && whole <= 3) {
    for (; isGroupAt(text, at, writing.group); at += 4) digits += text.slice(at + 1, at + 4)
  }
  if (text.charCodeAt(at) === writing.decimal) {
    const end = afterDigits(text, at + 1)
    if (whole === 0 && end === at + 1) return undefined
    digits += `.${text.slice(at + 1, end)}`
    at = end
  } else if (whole === 0) return undefined
  const power = powerAt(text, at)
  return power === undefined ? { digits, power: 0, end: at } : { digits, power: power.value, end: power.end }
}

function powerAt(text: string, at: number): { value: number; end: number } | undefined {
  const letter = text.charCodeAt(at)
  if (letter !== SMALL_E && letter !== CAPITAL_E) return undefined
  const sign = text.charCodeAt(at + 1)
  const from = sign === PLUS || sign === MINUS ? at + 2 : at + 1
  const end = afterDigits(text, from)
  if (end === from) return undefined
  const value = Math.min(MOST_POWER, Number(text.slice(from, end)))
  return { value: sign === MINUS ? -value : value, end }
}

/** What stands before the digits: a sign and a money sign, in either order, with blanks between. */
function leadOf(typed: string): { below: boolean; money?: string; end: number } {
  let below: boolean | undefined
  let money: string | undefined
  let at = 0
  for (;;) {
    at = afterBlanks(typed, at)
    const code = typed.charCodeAt(at)
    const sign = below === undefined && (code === MINUS || code === MINUS_SIGN || code === PLUS)
    const coin = money === undefined && at < typed.length ? String.fromCodePoint(typed.codePointAt(at) ?? 0) : ''
    if (sign) {
      below = code !== PLUS
      at += 1
    } else if (MONEY_SIGN.test(coin)) {
      money = coin
      at += coin.length
    } else return { below: below === true, money, end: at }
  }
}

/** The words that make a time of day of the number before them, whatever their capitals: no unit of an amount. */
const TIMES_OF_DAY: ReadonlySet<string> = new Set(['am', 'pm', 'a.m.', 'p.m.'])
/** The endings of a place in an order, right behind its digits: "1st", "3rd". */
const ORDER_ENDINGS: ReadonlySet<string> = new Set(['st', 'nd', 'rd', 'th'])
/** How the rest of a number begins that code writes in another base, right behind a lone nought: "0x10", "0b101", "0o17". */
const IN_ANOTHER_BASE = /^(?:x[0-9a-f]|b[01]|o[0-7])/i

/** One short word that can stand after a number as its unit: "TWh", "%", "m2". A time of day ("pm") is none. */
function isUnitWord(word: string): boolean {
  if (word.length === 0 || word.length > MOST_UNIT || !BEGINS_A_UNIT.test(word) || TIMES_OF_DAY.has(word.toLowerCase())) return false
  for (let at = 0; at < word.length; at += 1) if (isBlank(word.charCodeAt(at))) return false
  return true
}

/**
 * Whether a unit word right behind the digits makes of them something that is no amount: a place in an order
 * ("3rd"), a number of code in another base ("0x10") or a power of ten that has no digits ("1e").
 */
function endsNoAmount(digits: string, word: string): boolean {
  const small = word.toLowerCase()
  return ORDER_ENDINGS.has(small) || small === 'e' || (digits === '0' && IN_ANOTHER_BASE.test(word))
}

const NO_NUMBER: AmountRead = { ok: false, fault: 'number' }

/** A word as a label keeps it: without the signs that show nothing, but for a joiner or a break that its script needs. */
const wordShown = (word: string): string => cleanText(labelSigns(word), 'label')

/** Whether a text is another with some of its characters taken out and none written anew. */
function isLeftOf(left: string, whole: string): boolean {
  let at = 0
  for (let from = 0; from < whole.length && at < left.length; from += 1) if (whole.charCodeAt(from) === left.charCodeAt(at)) at += 1
  return at === left.length
}

/**
 * What stands behind a number with each of its words as a label keeps it, the blanks between them as they are.
 * Nothing where a word is written anew and not only shortened, as one that holds a carriage return is.
 */
function wordsShown(behind: string): string | undefined {
  let shown = ''
  for (let at = 0; at < behind.length; ) {
    const from = afterBlanks(behind, at)
    let end = from
    while (end < behind.length && !isBlank(behind.charCodeAt(end))) end += 1
    const word = behind.slice(from, end)
    const kept = wordShown(word)
    if (!isLeftOf(kept, word)) return undefined
    shown += behind.slice(at, from) + kept
    at = end
  }
  return shown
}

/**
 * How many characters at the start of a cell show nothing, so that its number begins behind them. Nothing
 * where its first word is written anew.
 */
function unseenBefore(cell: string): number | undefined {
  let end = 0
  while (end < cell.length && !isBlank(cell.charCodeAt(end))) end += 1
  const word = cell.slice(0, end)
  const kept = wordShown(word)
  if (!isLeftOf(kept, word)) return undefined
  return kept === '' ? end : word.indexOf(kept.charAt(0))
}

/**
 * A cell as a person sees it: without the signs that show nothing before its number and behind it, so that the
 * amount reads as it shows. Nothing where a sign parts the number itself, which would be another number
 * without it ("1e" and "3", "5" and "0"), and where a word is written anew.
 */
function withoutUnseenSigns(cell: string, writing: Writing): string | undefined {
  if (wordShown(cell) === cell) return cell
  const before = unseenBefore(cell)
  if (before === undefined) return undefined
  const typed = cell.slice(before)
  const from = leadOf(typed).end
  const number = numberAt(typed, from, writing)
  if (number === undefined) return typed
  const behind = wordsShown(typed.slice(number.end))
  if (behind === undefined) return undefined
  const seen = typed.slice(0, number.end) + behind
  return numberAt(seen, from, writing)?.end === number.end ? seen : undefined
}

/**
 * An amount as a person types it into a band or a cell: "45", "45.5", "1,250", "1.2M", "$45", "80 TWh", "45%".
 * A money sign before the number or one short word after it is its unit; `k`, `M` and `B` right after the
 * digits multiply. A number below nought is told as such and never read as the number above nought. The
 * decimals stand behind a full stop: one amount has no table that says otherwise. A time of day ("5pm"), a
 * place in an order ("3rd") and a number as code writes it ("0x10") are no amounts; a bare whole number is one.
 * A sign that shows nothing before the number, behind it or in its unit is not read; one that parts the number
 * makes it no amount.
 */
export function readAmount(text: string): AmountRead {
  return amountIn(text, WITH_POINT)
}

/** An amount in the writing of its table. */
function amountIn(text: string, writing: Writing): AmountRead {
  const typed = withoutUnseenSigns(text.trim(), writing)
  if (typed === undefined) return NO_NUMBER
  const lead = leadOf(typed)
  const number = numberAt(typed, lead.end, writing)
  if (number === undefined) return NO_NUMBER
  const zeros = ZEROS_OF.get(typed.charAt(number.end))
  const after = number.end + 1
  const multiplies = zeros !== undefined && (after === typed.length || isBlank(typed.charCodeAt(after)))
  const end = multiplies ? after : number.end
  const wordAt = afterBlanks(typed, end)
  const word = typed.slice(wordAt)
  if (word !== '' && (lead.money !== undefined || !isUnitWord(word))) return NO_NUMBER
  if (wordAt === end && endsNoAmount(number.digits, word)) return NO_NUMBER
  const value = Number(`${number.digits}e${number.power + (multiplies ? zeros : 0)}`)
  if (lead.below && value > 0) return { ok: false, fault: 'below' }
  if (!(value <= SANKEY_LIMITS.amount)) return { ok: false, fault: 'large' }
  const unit = lead.money ?? word
  return unit === '' ? { ok: true, value } : { ok: true, value, unit }
}

/**
 * Which of the three separators stand in a line outside double quotes, and how many semicolons among them; a
 * quote opens only where a cell begins.
 */
function separatorsIn(line: string, seen: Set<string>): number {
  let begins = true
  let semicolons = 0
  for (let at = 0; at < line.length; at += 1) {
    const code = line.charCodeAt(at)
    if (code === QUOTE && begins) {
      const close = quoteCloses(line, at + 1)
      if (close < 0) break
      at = close
      begins = false
    } else if (code === TAB || code === COMMA || code === SEMICOLON) {
      seen.add(line.charAt(at))
      if (code === SEMICOLON) semicolons += 1
      begins = true
    } else if (!isBlank(code)) begins = false
  }
  return semicolons
}

/** The place of the quote that closes the one before `from`, two quotes in a row being a quote of the name; -1 where none closes. */
function quoteCloses(line: string, from: number): number {
  for (let at = line.indexOf('"', from); at >= 0; at = line.indexOf('"', at + 2)) {
    if (line.charCodeAt(at + 1) !== QUOTE) return at
  }
  return -1
}

/**
 * The one separator of the whole text: tabs win, then commas, then semicolons. But where no tab stands and
 * every line holds the semicolons of one row, semicolons win over commas: so a sheet that writes decimal
 * commas saves its cells.
 */
function separatorOf(lines: readonly string[]): Separator | undefined {
  const seen = new Set<string>()
  let rowsOfSemicolons = true
  for (const line of lines) {
    if (separatorsIn(line, seen) !== SEMICOLONS_OF_A_ROW) rowsOfSemicolons = false
  }
  if (rowsOfSemicolons && !seen.has('\t')) return ';'
  return SEPARATORS.find((separator) => seen.has(separator))
}

/** The cell that begins at `from`, trimmed, and the place of the separator behind it; nothing where its quote never closes. */
function cellAt(line: string, from: number, cut: Separator): { text: string; end: number } | undefined {
  const start = afterBlanks(line, from, cut.charCodeAt(0))
  let rest = from
  let quoted = ''
  if (line.charCodeAt(start) === QUOTE) {
    const close = quoteCloses(line, start + 1)
    if (close < 0) return undefined
    quoted = line.slice(start + 1, close).replaceAll('""', '"')
    rest = close + 1
  }
  const separator = line.indexOf(cut, rest)
  const end = separator < 0 ? line.length : separator
  return { text: (quoted + line.slice(rest, end)).trim(), end }
}

/** Whether anything but blanks and separators stands from `from` on: a cell after the third. */
function saysMore(line: string, from: number, cut: Separator): boolean {
  const separator = cut.charCodeAt(0)
  for (let at = from; at < line.length; at += 1) {
    const code = line.charCodeAt(at)
    if (code !== separator && !isBlank(code)) return true
  }
  return false
}

/** The first cells of a line, `most` at the most, and whether more follow; nothing where a quote is left open. */
function cellsOf(line: string, cut: Separator, most: number): { cells: string[]; more: boolean } | undefined {
  const cells: string[] = []
  let at = 0
  while (cells.length < most && at <= line.length) {
    const cell = cellAt(line, at, cut)
    if (cell === undefined) return undefined
    cells.push(cell.text)
    at = cell.end + 1
  }
  return { cells, more: saysMore(line, at, cut) }
}

/** The places of the three columns in a row, and how many cells of a row are read to reach them. */
interface Columns extends Record<Column, number> {
  cells: number
}
const columnsAt = (from: number, to: number, amount: number): Columns => ({ from, to, amount, cells: Math.max(from, to, amount) + 1 })
const USUAL = columnsAt(0, 1, 2)
/** The columns of a table whose rows begin with their number. */
const BEHIND_A_NUMBER = columnsAt(1, 2, 3)
const MOST_HEADING_CELLS = 8
const A_ROW_NUMBER = /^\d{1,5}[.)]?$/

/** The words under which a table says the sum of its rows. */
const TOTALS: ReadonlySet<string> = new Set(['total', 'totals', 'grand total', 'subtotal', 'sum', 'overall'])

/** A row of totals: one name says a total, in strong letters or plain, and the other is empty. */
function isTotal(from: string, to: string): boolean {
  if (from !== '' && to !== '') return false
  const name = barKey(withoutEmphasis(from === '' ? to : from))
  return TOTALS.has(name.endsWith(':') ? name.slice(0, -1) : name)
}

interface RowRead extends SankeyTableRow {
  unit?: string
  more: boolean
}

/** A line as a row, or why it is none. The amount is asked first, so that a heading is told by it alone. */
function rowOf(line: string, cut: Separator, writing: Writing, columns: Columns): RowRead | LeftOutWhy {
  const read = cellsOf(line, cut, columns.cells)
  if (read === undefined || read.cells.length < columns.cells) return 'cells'
  // A mark of tags or of JSON may say half of a pair of surrogates: no name keeps one.
  const from = withoutLoneHalves(read.cells[columns.from])
  const to = withoutLoneHalves(read.cells[columns.to])
  const amount = amountIn(read.cells[columns.amount], writing)
  if (!amount.ok) return amount.fault
  if (isTotal(from, to)) return 'total'
  if (from === '' || to === '') return 'name'
  return { from: cutTo(from, LIMITS.label), to: cutTo(to, LIMITS.label), value: amount.value, unit: amount.unit, more: read.more }
}

/** Two names are one bar where they differ only in capitals or blanks. */
const barKey = (name: string): string => withSingleSpaces(name).toLowerCase()

/** The rows gathered so far: each pair once, and each bar in the spelling that was read first. */
interface Gathered {
  rows: SankeyTableRow[]
  pairs: Map<string, Map<string, SankeyTableRow>>
  spellings: Map<string, string>
}

function spellingOf(spellings: Map<string, string>, key: string, name: string): string {
  const first = spellings.get(key)
  if (first === undefined) spellings.set(key, name)
  return first ?? name
}

/** The row added to the rows of its pair, or why it stays out. */
function added(gathered: Gathered, row: SankeyTableRow): RowFault | undefined {
  const from = barKey(row.from)
  const to = barKey(row.to)
  if (from === to) return 'itself'
  const pair = gathered.pairs.get(from)?.get(to)
  if (pair !== undefined) {
    if (pair.value + row.value > SANKEY_LIMITS.amount) return 'large'
    pair.value += row.value
    return undefined
  }
  const made = { from: spellingOf(gathered.spellings, from, row.from), to: spellingOf(gathered.spellings, to, row.to), value: row.value }
  const ofFrom = gathered.pairs.get(from) ?? new Map<string, SankeyTableRow>()
  gathered.pairs.set(from, ofFrom.set(to, made))
  gathered.rows.push(made)
  return undefined
}

/** How the rows of one table are written: what parts their cells, how their amounts are written, where their columns stand. */
interface RowsWritten {
  cut: Separator
  writing: Writing
  columns: Columns
}

/** A line read as a row and added to the rows gathered, or why it is left out. */
function rowTaken(gathered: Gathered, line: string, how: RowsWritten): RowRead | LeftOutWhy {
  const row = rowOf(line, how.cut, how.writing, how.columns)
  return typeof row === 'string' ? row : (added(gathered, row) ?? row)
}

/**
 * The line under the one that says `sankey` or `sankey-beta`, or 0 where the text does not begin so. A block
 * of settings between two lines `---` and comments (`%%`) may stand before that line.
 */
function rowsBeginAt(said: readonly string[]): number {
  let at = 0
  while (at < said.length && said[at] === '') at += 1
  if (said[at] === SETTINGS_FENCE) {
    const close = said.indexOf(SETTINGS_FENCE, at + 1)
    if (close < 0) return 0
    at = close + 1
  }
  while (at < said.length && (said[at] === '' || said[at].startsWith(COMMENT))) at += 1
  return at < said.length && SAYS_SANKEY.has(said[at]) ? at + 1 : 0
}

/**
 * The lines that hold rows, by their place, counted before a row is made: nothing where there are more than
 * the bound and one (a heading may be among them).
 */
function rowLinesOf(said: readonly string[], from: number, sure: boolean): number[] | undefined {
  const rowLines: number[] = []
  for (let at = from; at < said.length; at += 1) {
    if (said[at] === '' || (sure && said[at].startsWith(COMMENT))) continue
    if (rowLines.length > SANKEY_TABLE_LIMITS.rows) return undefined
    rowLines.push(at)
  }
  return rowLines
}

const isNumber = (read: AmountRead): boolean => read.ok || read.fault !== 'number'

/** Whether a cell holds a number in either writing. */
const saysNumber = (typed: string): boolean => isNumber(amountIn(typed, WITH_POINT)) || isNumber(amountIn(typed, WITH_COMMA))

/**
 * The columns that a heading names, in any order; nothing where it does not name each of the three once. A
 * first row is a heading where its third cell is no number, as it ever was: a row with an amount there is a
 * row, whatever words its cells begin with.
 */
function columnsNamed(line: string, cut: Separator): Columns | undefined {
  const cells = cellsOf(line, cut, MOST_HEADING_CELLS)?.cells ?? []
  if (saysNumber(cells[USUAL.amount] ?? '')) return undefined
  const at = new Map<Column, number>()
  for (const [place, cell] of cells.entries()) {
    const column = columnNamed(cell)
    if (column === undefined) continue
    if (at.has(column)) return undefined
    at.set(column, place)
  }
  const [from, to, amount] = [at.get('from'), at.get('to'), at.get('amount')]
  return from === undefined || to === undefined || amount === undefined ? undefined : columnsAt(from, to, amount)
}

/** Whether a row begins with its number: a whole number, two names, and the amount in the fourth cell, none in the third. */
function isNumbered(line: string | undefined, cut: Separator): boolean {
  const cells = line === undefined ? undefined : cellsOf(line, cut, BEHIND_A_NUMBER.cells)?.cells
  if (cells === undefined || cells.length < BEHIND_A_NUMBER.cells) return false
  return A_ROW_NUMBER.test(cells[0]) && !saysNumber(cells[2]) && saysNumber(cells[3])
}

/**
 * Whether a line may stand among rows that begin with their number: it begins with a whole number or with an
 * empty cell (a row of totals), and its third cell, a name there, holds no number.
 */
function mayBeNumbered(line: string, cut: Separator): boolean {
  const cells = cellsOf(line, cut, BEHIND_A_NUMBER.cells)?.cells ?? []
  return cells.length > USUAL.amount && (cells[0] === '' || A_ROW_NUMBER.test(cells[0])) && !saysNumber(cells[USUAL.amount])
}

/**
 * Where the three columns stand under a first row that does not name them: one cell further where the first
 * or the second line begins with its number and every line under the first may; else from, to and amount, in
 * that order.
 */
function columnsByPlace(lines: readonly string[], rowLines: readonly number[], cut: Separator): Columns {
  const said = isNumbered(lines[rowLines[0]], cut) || isNumbered(lines[rowLines[1]], cut)
  const numbered = said && rowLines.slice(1).every((line) => mayBeNumbered(lines[line], cut))
  return numbered ? BEHIND_A_NUMBER : USUAL
}

/** The writing that an amount says: the one that alone makes a number of it. An amount that both read, or neither, says none. */
function writingSaid(typed: string): Writing | undefined {
  const withPoint = isNumber(amountIn(typed, WITH_POINT))
  if (withPoint === isNumber(amountIn(typed, WITH_COMMA))) return undefined
  return withPoint ? WITH_POINT : WITH_COMMA
}

/**
 * The one writing of the amounts of a table, and the line of the first amount that says the other one where
 * the table holds both. Between commas a comma parts cells, so the decimals stand behind a full stop. Between
 * tabs or semicolons the first amount that only one writing explains decides for every row; where none says,
 * the full stop it is.
 */
function writingOf(lines: readonly string[], rowLines: readonly number[], cut: Separator, columns: Columns): { writing: Writing; otherAt?: number } {
  if (cut === ',') return { writing: WITH_POINT }
  let writing: Writing | undefined
  for (const line of rowLines) {
    const said = writingSaid(cellsOf(lines[line], cut, columns.cells)?.cells[columns.amount] ?? '')
    if (said === undefined) continue
    writing ??= said
    if (said !== writing) return { writing, otherAt: line + 1 }
  }
  return { writing: writing ?? WITH_POINT }
}

/** The answer of a text that holds too few rows of a flow. */
const FEW = { ok: false, why: 'few' } as const

/** The fewest rows of a table: one under a line `sankey`, three in a form that is not drawn as a table, else two. */
const fewestRows = (sure: boolean, form: Pick<TableWritten, 'drawn'> | undefined): number => (sure ? 1 : form?.drawn === false ? 3 : 2)

/**
 * Lines read as rows between one separator: as they were typed, or as a `form` wrote them. A form that is
 * `drawn` says by itself that it is a table: like the rows under a line `sankey`, a row of it that fails is
 * left out and told. Any other form is a table from three rows on. A heading of a form names a from, a to and
 * an amount: under any other heading its rows are no flow.
 *
 * Where one of those two rules alone stands between a form and a table, the answer says which and holds the
 * table (`kept`): a drawn form under another heading whose every row reads or is a total, and two rows of a
 * form that asks three under a heading that names the three columns. Two lines without such a heading are
 * a sentence or a line of code as often as a table, and hold none.
 */
function rowsRead(lines: readonly string[], form?: Pick<TableWritten, 'drawn'>): SankeyTableRead {
  const drawn = form?.drawn === true
  const said = lines.map((line) => line.trim())
  const begin = rowsBeginAt(said)
  const sure = begin > 0
  const rowLines = rowLinesOf(said, begin, sure)
  if (rowLines === undefined) return { ok: false, why: 'rows' }
  if (rowLines.length === 0) return FEW
  const cut = separatorOf(rowLines.map((line) => said[line]))
  if (cut === undefined) return { ok: false, why: 'separator' }
  const named = columnsNamed(lines[rowLines[0]], cut)
  const columns = named ?? columnsByPlace(lines, rowLines, cut)
  const { writing, otherAt } = writingOf(lines, rowLines, cut, columns)
  const how: RowsWritten = { cut, writing, columns }
  const heading = rowOf(lines[rowLines[0]], cut, writing, columns) === 'number' ? 1 : 0
  const strange = form !== undefined && heading === 1 && named === undefined
  if (strange && !drawn) return FEW
  if (rowLines.length - heading > SANKEY_TABLE_LIMITS.rows) return { ok: false, why: 'rows' }
  if (otherAt !== undefined) return { ok: false, why: 'row', line: otherAt, fault: 'number' }

  const gathered: Gathered = { rows: [], pairs: new Map(), spellings: new Map() }
  const leftOut: RowLeftOut[] = []
  const units = new Set<string | undefined>()
  let read = 0
  let moreCells = 0
  for (const line of rowLines.slice(heading)) {
    const row = rowTaken(gathered, lines[line], how)
    if (typeof row !== 'string') {
      read += 1
      units.add(row.unit)
      if (row.more) moreCells += 1
    } else if (strange && row !== 'total') return FEW
    else if (sure || drawn || row === 'total') leftOut.push({ line: line + 1, fault: row })
    else return { ok: false, why: 'row', line: line + 1, fault: row }
  }
  const [unit] = units
  const table: SankeyTableRows = { ok: true, rows: gathered.rows, lines: read, ...(units.size === 1 && unit !== undefined ? { unit } : {}), leftOut, moreCells, sure }
  const fewest = fewestRows(sure, form)
  if (read >= fewest) return strange ? { ...FEW, kept: { why: 'heading', table } } : table
  return named !== undefined && read === fewest - 1 && form?.drawn === false ? { ...FEW, kept: { why: 'two', table } } : FEW
}

/**
 * The table that the first of the `forms` reads of a text; where none reads one, the first table that a form
 * kept a text, or nothing. Each form is asked once.
 */
function readInForms(cleaned: string, forms: typeof TABLE_FORMS): SankeyTableRows | SankeyTableKept | undefined {
  let kept: SankeyTableKept | undefined
  for (const form of forms) {
    const written = form(cleaned)
    if (written === undefined) continue
    const read = rowsRead(written.lines, written)
    if (read.ok) return read
    kept ??= read.kept
  }
  return kept
}

/** The fewest backticks of a line that opens or closes a code block. */
const TICKS_OF_A_FENCE = 3

/**
 * What a line is to a code block, blanks aside: `bare` where it is three and more backticks and nothing else,
 * `worded` where something without a backtick stands behind them (csv, json: read by no rule, kept nowhere),
 * and nothing where it is any other line. The backticks are counted from the left, once.
 */
function fenceOf(line: string): 'bare' | 'worded' | undefined {
  const begin = afterBlanks(line, 0)
  let end = begin
  while (line.charCodeAt(end) === BACKTICK) end += 1
  if (end - begin < TICKS_OF_A_FENCE) return undefined
  if (afterBlanks(line, end) === line.length) return 'bare'
  return line.includes('`', end) ? undefined : 'worded'
}

/**
 * The code blocks of a text, each by the lines of its content: from the line under the one that opens it to
 * the next bare line of backticks, or to the end of the text where none follows (a copy that lost its last
 * line). One pass from the first line: a line stands in one block at the most, and a block holds no block.
 */
function codeBlocks(lines: readonly string[]): Array<{ from: number; to: number }> {
  const blocks: Array<{ from: number; to: number }> = []
  let from = -1
  for (const [at, line] of lines.entries()) {
    const fence = fenceOf(line)
    if (from < 0 && fence !== undefined) from = at + 1
    else if (from >= 0 && fence === 'bare') {
      blocks.push({ from, to: at })
      from = -1
    }
  }
  if (from >= 0) blocks.push({ from, to: lines.length })
  return blocks
}

/**
 * Lines read as a text of its own: as rows between separators, else in the other forms of a table, with the
 * table that a form kept a text where one did.
 */
function readAlone(lines: readonly string[], text = lines.join('\n')): SankeyTableRead {
  const plain = rowsRead(lines)
  if (plain.ok) return plain
  const formed = readInForms(text, TABLE_FORMS)
  if (formed === undefined) return plain
  return 'ok' in formed ? formed : { ...plain, kept: formed }
}

/**
 * The table of the first code block whose content is one, read as the same lines are read alone; nothing
 * where no block holds a table. Each block is read once. Where rows of the table are left out, it is read a
 * second time under as many empty lines as stand above it in the text, which every form passes over: so a
 * row is told by its line of the whole text.
 */
function readInCodeBlocks(lines: readonly string[]): SankeyTableRows | undefined {
  for (const { from, to } of codeBlocks(lines)) {
    const content = lines.slice(from, to)
    const read = readAlone(content)
    if (!read.ok) continue
    if (read.leftOut.length === 0) return takenFrom(lines, from, to, read)
    const placed = readAlone([...lines.slice(0, from).map(() => ''), ...content])
    return takenFrom(lines, from, to, placed.ok ? placed : read)
  }
  return undefined
}

/**
 * A table that was read of the lines `from` up to `to` of a text, with the word that something stood
 * `outside` it where a line outside those says something: one that is not empty and no line of backticks.
 */
function takenFrom(lines: readonly string[], from: number, to: number, table: SankeyTableRows): SankeyTableRows {
  const says = (line: string, at: number): boolean => (at < from || at >= to) && line.trim() !== '' && fenceOf(line) === undefined
  return lines.some(says) ? { ...table, outside: true } : table
}

/** The fewest rows of a table that stands between the sentences of a text. */
const ROWS_AMONG_WORDS = 3

/** Whether a line holds three and more cells between tabs, between commas or between semicolons, quotes read as in a row. */
function isLineOfCells(line: string): boolean {
  return SEPARATORS.some((cut) => (cellsOf(line, cut, USUAL.cells)?.cells.length ?? 0) >= USUAL.cells)
}

/**
 * The blocks of a text: each run of lines of cells with no other line between them, by its first line and the
 * line behind its last. An empty line, a line of words and a line of backticks each end a block. One pass.
 */
function blocksOfCells(lines: readonly string[]): Array<{ from: number; to: number }> {
  const blocks: Array<{ from: number; to: number }> = []
  let from = 0
  for (let at = 0; at <= lines.length; at += 1) {
    if (at < lines.length && fenceOf(lines[at]) === undefined && isLineOfCells(lines[at])) continue
    if (at > from) blocks.push({ from, to: at })
    from = at + 1
  }
  return blocks
}

/** How the rows of a block are written, told from its own lines as `rowsRead` tells it: its separator, its columns and its writing. */
function writtenIn(block: readonly string[]): RowsWritten | undefined {
  const rowLines = [...block.keys()]
  const cut = separatorOf(block.map((line) => line.trim()))
  if (cut === undefined) return undefined
  const columns = columnsNamed(block[0], cut) ?? columnsByPlace(block, rowLines, cut)
  return { cut, columns, writing: writingOf(block, rowLines, cut, columns).writing }
}

/**
 * The table that stands between the sentences of a text: the first block that, read alone as rows between
 * separators, is a table of three and more rows. Nothing where there is none, and nothing where a line
 * outside that block reads as a row of it: rows in two blocks or a row apart are no table, so that no row is
 * lost without a word. Each block is read once, and each line outside the one that answers once as a row.
 * The rows left out are told by their lines of the whole text.
 */
function readAmongWords(lines: readonly string[]): SankeyTableRows | undefined {
  for (const { from, to } of blocksOfCells(lines)) {
    if (to - from < ROWS_AMONG_WORDS) continue
    const block = lines.slice(from, to)
    const read = rowsRead(block)
    if (!read.ok || read.lines < ROWS_AMONG_WORDS) continue
    const how = writtenIn(block)
    if (how === undefined) return undefined
    const isRowOutside = (line: string, at: number): boolean => (at < from || at >= to) && typeof rowOf(line, how.cut, how.writing, how.columns) !== 'string'
    if (lines.some(isRowOutside)) return undefined
    return takenFrom(lines, from, to, { ...read, leftOut: read.leftOut.map(({ line, fault }) => ({ line: line + from, fault })) })
  }
  return undefined
}

/**
 * A text read as a table of from, to and amount.
 *
 * Rows between one separator for the whole text: tabs, else semicolons where every row holds exactly two of
 * them, else commas, else semicolons. Double quotes hold a name with a separator in it. A first row whose
 * amount is no number is a heading; where it names the three columns (From, To, Amount; Source, Target,
 * Value; and the like) the rows are read in its order, else as from, to and amount, behind the number of the
 * row where each row begins with one. A row of totals is left out and told. A text whose first line is
 * `sankey` or `sankey-beta` is a table for sure: a row of it that fails is left out and told by its line, and
 * one row is enough. Any other text is a table only where at least two rows read and none fails.
 *
 * A text that is no such table is tried in the other forms of a table (`TABLE_FORMS`), and the first that
 * reads answers; where none does, the answer is that of the rows between separators, with the table that a
 * form kept a text (`SankeyTableKept`) where one did. A form asks more than
 * rows between separators do, so that a sentence, a listing or a table of something else stays a text: a
 * heading of it names a from, a to and an amount, and a form that is not drawn as a table holds three rows.
 *
 * A text that is no table so, and not for its count of rows, may hold its table in a code block, as an answer
 * of an agent does: between a line that begins with three and more backticks and the next line of backticks
 * alone. The content of each block is read as if it had been given alone, by every rule above, and the first
 * block that is a table answers: what stands outside it is no part of the table. A row left out is told by
 * its line of the whole text.
 *
 * Where no code block answers, the table may stand between sentences: three and more rows between tabs,
 * commas or semicolons in one unbroken block, under their heading where one stands right above them. The
 * block is read as if it had been given alone, and it answers only where no line outside it reads as a row of
 * it: two rows, rows in two blocks, a block with a line of cells that does not read, and rows in another form
 * (arrows, square brackets, columns of blanks, JSON) with sentences round them stay no table. Where neither
 * a code block nor a block of rows is a table, the answer is the one of the whole text. A table of a code
 * block or of a block of rows says where a line outside it says something (`outside`): whoever lays it can
 * tell that the rest of the text was left out.
 *
 * A sheet that writes decimal commas copies its cells between tabs and saves them between semicolons: there,
 * "1.234,5" and "12,5" are numbers, and where one amount is written so, every amount of the table is read so
 * ("1,250" is one and a quarter). A table that holds both writings fails at the row of the second.
 */
export function readSankeyTable(text: string): SankeyTableRead {
  if (text.length > SANKEY_TABLE_LIMITS.characters) return { ok: false, why: 'long' }
  const cleaned = cleanText(text, 'label')
  const lines = cleaned.split('\n')
  const whole = readAlone(lines, cleaned)
  if (whole.ok || whole.why === 'rows') return whole
  return readInCodeBlocks(lines) ?? readAmongWords(lines) ?? whole
}

/**
 * The tagged flavour of a clipboard read as a table: by the tags of a table alone (`table`, `tr`, `td`,
 * `th`). Whatever else it holds between its tags is the writing of a page and is read in no other form, so
 * no letter of a whole tag ever names a bar.
 */
export function readSankeyTableOfTags(tagged: string): SankeyTableRead {
  if (tagged.length > SANKEY_TABLE_LIMITS.characters) return { ok: false, why: 'long' }
  const formed = readInForms(cleanText(tagged, 'label'), [tagRows])
  if (formed === undefined) return FEW
  return 'ok' in formed ? formed : { ...FEW, kept: formed }
}

/** An amount with its unit where `readAmount` reads the unit back: a money sign before it, any other word after it. */
function amountWritten(value: number, unit: string | undefined): string {
  if (unit === undefined || !isUnitWord(unit) || wordShown(unit) !== unit) return String(value)
  return MONEY_SIGN.test(unit) ? `${unit}${value}` : `${value} ${unit}`
}

/** The rows as a table for a sheet: a row a line, from, to and amount between tabs. `readSankeyTable` gives the rows back. */
export function writeSankeyTable(rows: readonly SankeyTableRow[], unit?: string): string {
  return rows.map((row) => [cellWritten(row.from), cellWritten(row.to), amountWritten(row.value, unit)].join('\t')).join('\n')
}

/** The heading of a table that a person types in: the three columns by the names that the reader knows them by. */
const TYPED_HEADING = 'From, To, Amount'

/** A name between commas: in quotes where it holds a comma, a semicolon or a quote, so that the reader of rows gives it back as it is. */
function cellTyped(cell: string): string {
  const line = cellWritten(cell)
  if (line.charCodeAt(0) === QUOTE || !/[,;"]/.test(line)) return line
  return `"${line.replaceAll('"', '""')}"`
}

/**
 * The rows as a table that a person types in: under a heading, a row a line, from, to and amount between
 * commas, since a tab cannot be typed into a field. The heading makes the columns sure where every name is a
 * number. `readSankeyTable` gives the rows back.
 */
export function writeSankeyTableTyped(rows: readonly SankeyTableRow[], unit?: string): string {
  return [TYPED_HEADING, ...rows.map((row) => [cellTyped(row.from), cellTyped(row.to), amountWritten(row.value, unit)].join(', '))].join('\n')
}
