/**
 * A value on one line, as a definition file writes it: a text, a list in brackets, a mapping in braces, or
 * nothing. `readLine` reads such a line into a tree, and `writeLine` writes a tree as one line. A JSON text is
 * such a line too: a line break counts as a blank.
 */

/**
 * One value of a line. A text knows whether it stood in quotes: `"true"` is a text, a bare `true` may be a flag.
 * A mapping is its pairs in the order written and never a plain object, where a key of digits alone moves in
 * front of the keys that were written before it.
 */
export type Line =
  | { readonly kind: 'nothing' }
  | { readonly kind: 'text'; readonly text: string; readonly quoted: boolean }
  | { readonly kind: 'list'; readonly items: readonly Line[] }
  | { readonly kind: 'mapping'; readonly pairs: readonly Pair[] }

/** One entry of a mapping: its key and its value. */
export type Pair = readonly [key: string, value: Line]

/** What reading gives: the tree of the line, or one sentence that says why it is not read. */
export type Read = { readonly line: Line } | { readonly refused: string }

/** How that sentence says a key of the line. */
export type SayKey = (key: string) => string

/** The most that one line holds: its letters, the lists and mappings that stand inside one another, and the entries of one of them. */
export const LINE_BOUNDS = { letters: 500_000, levels: 11, entries: 10_000 } as const

/** The most of a key that a sentence says back. */
const KEY_SAID = 40

/** The keys that no mapping takes unless its reader asks for every key: laid into a plain object, they would reach what every object shares. */
const KEPT_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor'])

/** The words that a reader of YAML takes for a flag or for nothing, whatever their letter case. */
const TURNED_WORDS: ReadonlySet<string> = new Set(['true', 'false', 'null', 'yes', 'no', 'on', 'off', 'y', 'n'])

const PLAIN_WORD = /^[A-Za-z][A-Za-z0-9.+-]*$/
const FLAG = /^(?:true|false)$/
const COUNT = /^(?:0|[1-9][0-9]*)$/
/** A number, a blank and a unit, then `per` and what it is counted over; or a number, `per` and that alone. */
const AMOUNT = /^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?: [A-Za-z]+(?: per [A-Za-z][A-Za-z0-9-]*(?: [A-Za-z0-9][A-Za-z0-9-]*)*)?| per [A-Za-z][A-Za-z0-9-]*(?: [A-Za-z0-9][A-Za-z0-9-]*)*)$/

/** Letters that nobody sees: controls, marks that steer a text, and every blank but the plain one; and U+FFFE and U+FFFF, which are no letters: a reader of YAML takes them by their numbers alone. */
const UNSEEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Zs}\ufffe\uffff]/gu

const LINE_BREAK = /\r\n|\r|\n/

const NOT_CLOSED = { quote: 'A text in quotes is not closed.', ']': 'A bracket is not closed.', '}': 'A brace is not closed.' } as const
const MORE = 'More text follows a closing quote, bracket or brace.'
const BEFORE_COMMA = 'Nothing stands before a comma.'
const AFTER_BACKSLASH = 'In quotes, a backslash is followed by ", \\, /, b, f, n, r, t, or u and four digits.'
const NEEDS_QUOTES = 'Inside brackets or braces, a text that holds a colon, a bracket or a brace stands in quotes.'
const TOO_DEEP = `This goes more than ${LINE_BOUNDS.levels} levels deep.`
const TOO_MANY = `A list or a mapping holds ${grouped(LINE_BOUNDS.entries)} entries at the most.`
const EMPTY_KEY = 'A key cannot be empty.'

/** What a backslash and one letter stand for in a text in double quotes. */
const ESCAPES: ReadonlyMap<string, string> = new Map([
  ['"', '"'],
  ['\\', '\\'],
  ['/', '/'],
  ['b', '\b'],
  ['f', '\f'],
  ['n', '\n'],
  ['r', '\r'],
  ['t', '\t'],
])

/** Where a line is being read, and how a sentence says a key of it. */
interface Place {
  readonly text: string
  readonly say: SayKey
  readonly everyKey: boolean
  at: number
}

/** Why a line is not read: thrown where the fault is met, and caught by `readLine` alone. */
class NotRead extends Error {}

function refuse(sentence: string): never {
  throw new NotRead(sentence)
}

function grouped(count: number): string {
  return count.toLocaleString('en-US')
}

/** A word that may stand bare in a file: it begins with a letter, holds letters, digits, `.`, `+` and `-` alone, and no reader takes it for a flag or for nothing. */
export function isPlainWord(text: string): boolean {
  return PLAIN_WORD.test(text) && !TURNED_WORDS.has(text.toLowerCase())
}

/**
 * The tree of a line; or, in one sentence, why it is not read. Where the sentence names a key of the line, `say`
 * says the key: whoever joins the sentence to words of a drawing hands the way that it says every such word.
 * `everyKey` is for a reader that keeps the tree as pairs and lays no key into a plain object: it takes the keys
 * that a mapping otherwise refuses.
 */
export function readLine(text: string, say: SayKey = said, everyKey = false): Read {
  if (text.length > LINE_BOUNDS.letters) {
    return { refused: `This is ${grouped(text.length)} letters long; a value holds ${grouped(LINE_BOUNDS.letters)} at the most.` }
  }
  try {
    return { line: wholeLine({ text, say, everyKey, at: 0 }) }
  } catch (fault) {
    if (fault instanceof NotRead) return { refused: fault.message }
    throw fault
  }
}

/** A tree on one line. A text stands bare where it did not stand in quotes and is a flag, a whole number, an amount or a plain word; every other text in double quotes. */
export function writeLine(line: Line): string {
  switch (line.kind) {
    case 'nothing':
      return '~'
    case 'text':
      return !line.quoted && standsBare(line.text) ? line.text : inQuotes(line.text)
    case 'list':
      return `[${line.items.map(writeLine).join(', ')}]`
    case 'mapping':
      return line.pairs.length === 0 ? '{}' : `{ ${line.pairs.map(([key, value]) => `${isPlainWord(key) ? key : inQuotes(key)}: ${writeLine(value)}`).join(', ')} }`
  }
}

function standsBare(text: string): boolean {
  return isPlainWord(text) || FLAG.test(text) || COUNT.test(text) || AMOUNT.test(text)
}

/** One half of a letter by its number, as JSON writes a control. */
export const byNumber = (half: number): string => `\\u${half.toString(16).padStart(4, '0')}`

/** A whole pair of code units, or one half of a pair that stands alone: such a half is no letter, and a reader of YAML refuses it by its number. */
const PAIR_OR_HALF = /[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g
/** The mark that stands where a letter cannot be read. */
const NO_LETTER = '\ufffd'

/** A text in double quotes as JSON writes it; a letter that nobody sees goes by its number, where four digits say it, and one half of a pair that stands alone is the mark U+FFFD. */
function inQuotes(text: string): string {
  return JSON.stringify(text.replace(PAIR_OR_HALF, (found) => (found.length > 1 ? found : NO_LETTER))).replace(UNSEEN, (letter) => (letter === ' ' || letter.length > 1 ? letter : byNumber(letter.charCodeAt(0))))
}

/** A key as a sentence says it back where no other way is handed: cut, in quotes that it cannot close, and a letter that nobody sees by its number, each half of one that has two. */
function said(key: string): string {
  return JSON.stringify(key.length > KEY_SAID ? `${key.slice(0, KEY_SAID)}…` : key).replace(UNSEEN, (letter) => (letter === ' ' ? letter : Array.from({ length: letter.length }, (_, at) => byNumber(letter.charCodeAt(at))).join('')))
}

function noValue(place: Place, key: string): string {
  return `The key ${place.say(key)} has no value.`
}

function isBlank(letter: string | undefined): boolean {
  return letter === ' ' || letter === '\t' || letter === '\n' || letter === '\r'
}

/** The end of the line, or a closing sign: where a bare text and an open list or mapping end. */
function isEnd(letter: string | undefined): boolean {
  return letter === undefined || letter === ']' || letter === '}'
}

function skipBlanks(place: Place): void {
  while (isBlank(place.text[place.at])) place.at += 1
}

/** A text with each line break, and the blanks around it, as one blank. */
function onOneLine(text: string): string {
  const lines = text.split(LINE_BREAK)
  if (lines.length === 1) return text
  const last = lines.length - 1
  return lines
    .map((line, at) => (at === 0 ? line.trimEnd() : at === last ? line.trimStart() : line.trim()))
    .filter((line, at) => line !== '' || at === 0 || at === last)
    .join(' ')
}

/** A text that stood bare, without the blanks at its ends; `~` and null say nothing. */
function bareText(written: string): Line {
  const text = onOneLine(written).trim()
  return text === '~' || text.toLowerCase() === 'null' ? { kind: 'nothing' } : { kind: 'text', text, quoted: false }
}

/** The whole line: a list, a mapping or a text in quotes with nothing after it; else one bare text, in which a comma, a colon, a bracket and a brace are letters. */
function wholeLine(place: Place): Line {
  skipBlanks(place)
  const opens = place.text[place.at]
  if (opens !== '[' && opens !== '{' && opens !== '"' && opens !== "'") return bareText(place.text.slice(place.at))
  const line = valueAt(place, 1)
  skipBlanks(place)
  if (place.at < place.text.length) refuse(MORE)
  return line
}

/** The value that begins here, inside brackets or braces or as the whole line; `level` counts the lists and mappings that it would stand in, itself among them. */
function valueAt(place: Place, level: number): Line {
  const opens = place.text[place.at]
  if (opens === '[') return listAt(place, level)
  if (opens === '{') return mappingAt(place, level)
  if (opens === '"' || opens === "'") return { kind: 'text', text: quotedAt(place), quoted: true }
  return bareText(bareInside(place))
}

function listAt(place: Place, level: number): Line {
  const items: Line[] = []
  entriesAt(place, level, ']', () => {
    items.push(valueAt(place, level + 1))
  })
  return { kind: 'list', items }
}

function mappingAt(place: Place, level: number): Line {
  const pairs: Pair[] = []
  const keys = new Set<string>()
  entriesAt(place, level, '}', () => {
    const key = keyAt(place)
    if (key === '') refuse(EMPTY_KEY)
    if (!place.everyKey && KEPT_KEYS.has(key)) refuse(`A key cannot be ${place.say(key)}.`)
    if (keys.has(key)) refuse(`The key ${place.say(key)} stands twice.`)
    keys.add(key)
    skipBlanks(place)
    if (isEnd(place.text[place.at]) || place.text[place.at] === ',') refuse(noValue(place, key))
    pairs.push([key, valueAt(place, level + 1)])
  })
  return { kind: 'mapping', pairs }
}

/** The entries from an opening sign to its closing one, each read by `entry` where it begins; a comma stands between two, and may stand before the closing sign. */
function entriesAt(place: Place, level: number, closing: ']' | '}', entry: () => void): void {
  if (level > LINE_BOUNDS.levels) refuse(TOO_DEEP)
  place.at += 1
  for (let count = 0; ; count += 1) {
    skipBlanks(place)
    const letter = place.text[place.at]
    if (letter === closing) break
    if (letter === ',') refuse(BEFORE_COMMA)
    if (isEnd(letter)) refuse(NOT_CLOSED[closing])
    if (count === LINE_BOUNDS.entries) refuse(TOO_MANY)
    entry()
    skipBlanks(place)
    const next = place.text[place.at]
    if (next === ',') place.at += 1
    else if (next !== closing) refuse(isEnd(next) ? NOT_CLOSED[closing] : MORE)
  }
  place.at += 1
}

/** The key that begins here, with the colon that ends it. A bare key ends at a colon that no letter of a bare text follows; a key in quotes at its closing quote. */
function keyAt(place: Place): string {
  const opens = place.text[place.at]
  if (opens === '"' || opens === "'") {
    const key = quotedAt(place)
    skipBlanks(place)
    if (place.text[place.at] !== ':') refuse(noValue(place, key))
    place.at += 1
    return key
  }
  const from = place.at
  for (; ; place.at += 1) {
    const letter = place.text[place.at]
    if (isEnd(letter) || letter === ',') refuse(noValue(place, onOneLine(place.text.slice(from, place.at)).trim()))
    if (letter === '[' || letter === '{') refuse(NEEDS_QUOTES)
    if (letter === ':' && !goesOn(place.text[place.at + 1])) break
  }
  const key = onOneLine(place.text.slice(from, place.at)).trim()
  place.at += 1
  return key
}

/** Whether a bare text goes on with this letter after a colon: not with a blank, a comma, an opening or a closing sign, a quote or the end. */
function goesOn(letter: string | undefined): boolean {
  return !(isBlank(letter) || isEnd(letter) || letter === ',' || letter === '[' || letter === '{' || letter === '"' || letter === "'")
}

/** A bare text inside brackets or braces: up to the comma or the closing sign that ends it. */
function bareInside(place: Place): string {
  const from = place.at
  for (; ; place.at += 1) {
    const letter = place.text[place.at]
    if (isEnd(letter) || letter === ',') break
    if (letter === '[' || letter === '{' || (letter === ':' && isBlank(place.text[place.at + 1]))) refuse(NEEDS_QUOTES)
  }
  return place.text.slice(from, place.at)
}

/** The text in quotes that begins here, without its quotes; the place is left after the closing one. */
function quotedAt(place: Place): string {
  const double = place.text[place.at] === '"'
  place.at += 1
  return double ? doubleQuoted(place) : singleQuoted(place)
}

/** As JSON writes a text: a backslash and a letter stand for one letter. */
function doubleQuoted(place: Place): string {
  const parts: string[] = []
  let from = place.at
  for (;;) {
    const letter = place.text[place.at]
    if (letter === undefined) refuse(NOT_CLOSED.quote)
    if (letter === '"') break
    if (letter === '\\') {
      parts.push(onOneLine(place.text.slice(from, place.at)), escaped(place))
      from = place.at
    } else place.at += 1
  }
  parts.push(onOneLine(place.text.slice(from, place.at)))
  place.at += 1
  return parts.join('')
}

/** The letter that the backslash here and what follows it stand for; the place is left after them. */
function escaped(place: Place): string {
  const letter = place.text[place.at + 1]
  if (letter === undefined) refuse(NOT_CLOSED.quote)
  if (letter === 'u') {
    const digits = place.text.slice(place.at + 2, place.at + 6)
    if (!/^[0-9a-fA-F]{4}$/.test(digits)) refuse(AFTER_BACKSLASH)
    place.at += 6
    return String.fromCharCode(Number.parseInt(digits, 16))
  }
  const stands = ESCAPES.get(letter)
  if (stands === undefined) refuse(AFTER_BACKSLASH)
  place.at += 2
  return stands
}

/** As YAML writes a text in single quotes: two of them stand for one. */
function singleQuoted(place: Place): string {
  const parts: string[] = []
  for (;;) {
    const end = place.text.indexOf("'", place.at)
    if (end === -1) refuse(NOT_CLOSED.quote)
    parts.push(place.text.slice(place.at, end))
    place.at = end + 1
    if (place.text[place.at] !== "'") return onOneLine(parts.join("'"))
    place.at += 1
  }
}
