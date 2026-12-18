/**
 * A table of from, to and amount, as a person copies it from a sheet or types it: read into the rows of a
 * Sankey, and written again for a sheet.
 *
 * The text is a stranger's. It is bounded before anything is made of it, every walk goes once from the left, a
 * name is a key of a `Map` and never of an object, and what is answered of a text that is no table holds a
 * line number and a word of this file, never a word of the text. No sentence is said here: a caller says a
 * fault in its own words.
 */
import { cleanText, cutTo, withSingleSpaces } from './line'
import { SANKEY_LIMITS } from './sankey'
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

/** A row that was left out, by its line of the text as it was given (the first line is 1). */
export interface RowLeftOut {
  line: number
  fault: RowFault
}

/**
 * What a text was read as. A table: its rows (two rows of one pair added), how many lines were read as rows (two
 * rows of one pair are two lines), the unit where every row says the same one, the rows left out, how many rows had cells after the third, and whether the text itself says that
 * it is a Sankey. Or no table: too `long`, too many `rows`, no `separator`, too `few` rows, or a `row` that fails.
 */
export type SankeyTableRead =
  | { ok: true; rows: SankeyTableRow[]; lines: number; unit?: string; leftOut: RowLeftOut[]; moreCells: number; sure: boolean }
  | { ok: false; why: 'long' | 'rows' | 'separator' | 'few' }
  | { ok: false; why: 'row'; line: number; fault: RowFault }

/** An amount as it was typed: the number and the unit written with it, or why it is none. */
export type AmountRead = { ok: true; value: number; unit?: string } | { ok: false; fault: 'number' | 'below' | 'large' }

const TAB = 0x09
const SPACE = 0x20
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

/** White space inside a line, as `trim` takes it. */
function isBlank(code: number): boolean {
  if (code === SPACE || code === TAB || code === 0xa0) return true
  return code === 0x1680 || (code >= 0x2000 && code <= 0x200a) || code === 0x2028 || code === 0x2029 || code === 0x202f || code === 0x205f || code === 0x3000
}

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

/** The mark of a group with exactly three digits behind it: one more group of a number written in thousands. */
function isGroupAt(text: string, at: number, mark: number): boolean {
  return text.charCodeAt(at) === mark && afterDigits(text, at + 1) === at + 4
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

/**
 * An amount as a person types it into a band or a cell: "45", "45.5", "1,250", "1.2M", "$45", "80 TWh", "45%".
 * A money sign before the number or one short word after it is its unit; `k`, `M` and `B` right after the
 * digits multiply. A number below nought is told as such and never read as the number above nought. The
 * decimals stand behind a full stop: one amount has no table that says otherwise. A time of day ("5pm"), a
 * place in an order ("3rd") and a number as code writes it ("0x10") are no amounts; a bare whole number is one.
 */
export function readAmount(text: string): AmountRead {
  return amountIn(text, WITH_POINT)
}

/** An amount in the writing of its table. */
function amountIn(text: string, writing: Writing): AmountRead {
  const typed = text.trim()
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

/** The first three cells of a line and whether more follow; nothing where it has fewer or a quote is left open. */
function cellsOf(line: string, cut: Separator): { cells: string[]; more: boolean } | undefined {
  const cells: string[] = []
  let at = 0
  while (cells.length < 3) {
    const cell = at > line.length ? undefined : cellAt(line, at, cut)
    if (cell === undefined) return undefined
    cells.push(cell.text)
    at = cell.end + 1
  }
  return { cells, more: saysMore(line, at, cut) }
}

interface RowRead extends SankeyTableRow {
  unit?: string
  more: boolean
}

/** A line as a row, or why it is none. The amount is asked first, so that a heading is told by it alone. */
function rowOf(line: string, cut: Separator, writing: Writing): RowRead | RowFault {
  const read = cellsOf(line, cut)
  if (read === undefined) return 'cells'
  const [from, to, typed] = read.cells
  const amount = amountIn(typed, writing)
  if (!amount.ok) return amount.fault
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

/** A line read as a row and added to the rows gathered, or why it is left out. */
function rowTaken(gathered: Gathered, line: string, cut: Separator, writing: Writing): RowRead | RowFault {
  const row = rowOf(line, cut, writing)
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
function writingOf(lines: readonly string[], rowLines: readonly number[], cut: Separator): { writing: Writing; otherAt?: number } {
  if (cut === ',') return { writing: WITH_POINT }
  let writing: Writing | undefined
  for (const line of rowLines) {
    const said = writingSaid(cellsOf(lines[line], cut)?.cells[2] ?? '')
    if (said === undefined) continue
    writing ??= said
    if (said !== writing) return { writing, otherAt: line + 1 }
  }
  return { writing: writing ?? WITH_POINT }
}

/**
 * A text read as a table of from, to and amount.
 *
 * One separator for the whole text: tabs, else semicolons where every row holds exactly two of them, else
 * commas, else semicolons. Three cells a row; a first row whose third cell is no number is a heading; double
 * quotes hold a name with a separator in it. A text whose first line is `sankey` or `sankey-beta` is a table
 * for sure: a row of it that fails is left out and told by its line, and one row is enough. Any other text is
 * a table only where at least two rows read and none fails.
 *
 * A sheet that writes decimal commas copies its cells between tabs and saves them between semicolons: there,
 * "1.234,5" and "12,5" are numbers, and where one amount is written so, every amount of the table is read so
 * ("1,250" is one and a quarter). A table that holds both writings fails at the row of the second.
 */
export function readSankeyTable(text: string): SankeyTableRead {
  if (text.length > SANKEY_TABLE_LIMITS.characters) return { ok: false, why: 'long' }
  const lines = cleanText(text, 'label').split('\n')
  const said = lines.map((line) => line.trim())
  const begin = rowsBeginAt(said)
  const sure = begin > 0
  const rowLines = rowLinesOf(said, begin, sure)
  if (rowLines === undefined) return { ok: false, why: 'rows' }
  if (rowLines.length === 0) return { ok: false, why: 'few' }
  const cut = separatorOf(rowLines.map((line) => said[line]))
  if (cut === undefined) return { ok: false, why: 'separator' }
  const { writing, otherAt } = writingOf(lines, rowLines, cut)
  const heading = rowOf(lines[rowLines[0]], cut, writing) === 'number' ? 1 : 0
  if (rowLines.length - heading > SANKEY_TABLE_LIMITS.rows) return { ok: false, why: 'rows' }
  if (otherAt !== undefined) return { ok: false, why: 'row', line: otherAt, fault: 'number' }

  const gathered: Gathered = { rows: [], pairs: new Map(), spellings: new Map() }
  const leftOut: RowLeftOut[] = []
  const units = new Set<string | undefined>()
  let read = 0
  let moreCells = 0
  for (const line of rowLines.slice(heading)) {
    const row = rowTaken(gathered, lines[line], cut, writing)
    if (typeof row !== 'string') {
      read += 1
      units.add(row.unit)
      if (row.more) moreCells += 1
    } else if (sure) leftOut.push({ line: line + 1, fault: row })
    else return { ok: false, why: 'row', line: line + 1, fault: row }
  }
  if (read < (sure ? 1 : 2)) return { ok: false, why: 'few' }
  const [unit] = units
  return { ok: true, rows: gathered.rows, lines: read, ...(units.size === 1 && unit !== undefined ? { unit } : {}), leftOut, moreCells, sure }
}

/** A name on one line; in quotes where it begins with one, so that it is read back as it is. */
function nameWritten(name: string): string {
  const line = cleanText(name, 'line').trim()
  return line.charCodeAt(0) === QUOTE ? `"${line.replaceAll('"', '""')}"` : line
}

/** An amount with its unit where `readAmount` reads the unit back: a money sign before it, any other word after it. */
function amountWritten(value: number, unit: string | undefined): string {
  if (unit === undefined || !isUnitWord(unit)) return String(value)
  return MONEY_SIGN.test(unit) ? `${unit}${value}` : `${value} ${unit}`
}

/** The rows as a table for a sheet: a row a line, from, to and amount between tabs. `readSankeyTable` gives the rows back. */
export function writeSankeyTable(rows: readonly SankeyTableRow[], unit?: string): string {
  return rows.map((row) => [nameWritten(row.from), nameWritten(row.to), amountWritten(row.value, unit)].join('\t')).join('\n')
}
