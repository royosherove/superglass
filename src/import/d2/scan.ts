import { IMPORT_LIMITS } from '../limits'
import type { Refused } from '../result'
import { D2_LIMITS } from './limits'

/**
 * The signs of D2 text, read from the left: each function is handed the text and a place, and answers what stands
 * there and where it ends. None goes back, and none calls itself.
 * The language: https://d2lang.com/tour/intro
 */

/** A refusal, thrown from wherever the reading meets it and caught where the reading began. */
export class Stop extends Error {
  readonly refused: Refused
  constructor(refused: Refused) {
    super(refused.kind)
    this.refused = refused
  }
}

export const damaged = (): never => {
  throw new Stop({ kind: 'damaged' })
}

const TAB = 9
const LINE = 10
const RETURN = 13
const SPACE = 32
const DOUBLE = 34
const HASH = 35
const DOLLAR = 36
const SINGLE = 39
const CLOSED = 41
const DASH = 45
const DOT = 46
const COLON = 58
const SEMICOLON = 59
const LESS = 60
const MORE = 62
const AT = 64
const LIST = 91
const BACKSLASH = 92
const LIST_END = 93
const MAP = 123
const PIPE = 124
const MAP_END = 125

const blank = (code: number): boolean => code === SPACE || code === TAB || code === RETURN

/** A sign that no text holds: a file with one in a key or a value is no D2 file. */
function held(code: number): void {
  if (code < SPACE && code !== TAB && code !== LINE && code !== RETURN) throw new Stop({ kind: 'notThis' })
}

/** The place after the blanks of a line. */
export function blanks(text: string, at: number): number {
  while (blank(text.charCodeAt(at))) at++
  return at
}

/** The end of the line that `at` stands in. */
export function lineEnd(text: string, at: number): number {
  const end = text.indexOf('\n', at)
  return end < 0 ? text.length : end
}

const arrowBegins = (text: string, at: number): boolean => {
  const code = text.charCodeAt(at)
  const next = text.charCodeAt(at + 1)
  return (code === DASH && (next === DASH || next === MORE)) || (code === LESS && next === DASH)
}

/** An arrow between two keys: which of its ends has a head, and where it ends. */
export interface Arrow {
  source: boolean
  target: boolean
  at: number
}

/** The arrow at a place: `--`, `->`, `<-`, `<->`, each with as many dashes as written. */
export function arrowAt(text: string, at: number): Arrow | null {
  if (!arrowBegins(text, at)) return null
  const source = text.charCodeAt(at) === LESS
  if (source) at++
  while (text.charCodeAt(at) === DASH) at++
  const target = text.charCodeAt(at) === MORE
  return { source, target, at: target ? at + 1 : at }
}

/** Words with their backslashes taken: `\n` is a new line, any other sign after a backslash is itself. */
function unescaped(words: string): string {
  let plain = ''
  let from = 0
  for (let at = words.indexOf('\\'); at >= 0 && at < words.length - 1; at = words.indexOf('\\', at + 2)) {
    plain += words.slice(from, at) + (words[at + 1] === 'n' ? '\n' : words[at + 1])
    from = at + 2
  }
  return plain + words.slice(from)
}

type Ends = (code: number, text: string, at: number) => boolean

/**
 * Bare words from a place to the first sign that ends them, or to a comment (`#` at their start or after a blank).
 * A `${…}` of a line is words like any other. `keep` false: the words are stepped over and not made.
 */
function bare(text: string, at: number, ends: Ends, keep = true): { words: string; at: number } {
  const from = at
  let escaped = false
  while (at < text.length) {
    const code = text.charCodeAt(at)
    if (code === BACKSLASH) {
      escaped = true
      at += 2
    } else if (code === DOLLAR && text.charCodeAt(at + 1) === MAP) {
      at += 2
      while (at < text.length && text.charCodeAt(at) !== MAP_END && text.charCodeAt(at) !== LINE) at++
      if (text.charCodeAt(at) === MAP_END) at++
    } else if (ends(code, text, at) || (code === HASH && (at === from || blank(text.charCodeAt(at - 1))))) {
      break
    } else {
      held(code)
      at++
    }
  }
  at = Math.min(at, text.length)
  if (!keep) return { words: '', at }
  const words = text.slice(from, at).trim()
  return { words: escaped ? unescaped(words) : words, at }
}

/** A quoted string that begins at a place, closed on its own line. In single quotes two quotes are one. */
function quotedAt(text: string, at: number): { words: string; at: number } {
  const quote = text.charCodeAt(at)
  let escaped = false
  let end = at + 1
  for (; ; end++) {
    const code = text.charCodeAt(end)
    if (end >= text.length || code === LINE) damaged()
    held(code)
    if (code === BACKSLASH && quote === DOUBLE) {
      escaped = true
      end++
    } else if (code === quote) {
      if (quote !== SINGLE || text.charCodeAt(end + 1) !== SINGLE) break
      escaped = true
      end++
    }
  }
  const words = text.slice(at + 1, end)
  return { words: !escaped ? words : quote === DOUBLE ? unescaped(words) : words.replaceAll("''", "'"), at: end + 1 }
}

/** One step of a key. `quoted`: it is a name whatever it says, never a word that D2 keeps for itself. */
export interface Step {
  text: string
  quoted: boolean
}

/** A key: its steps, whether its entry is read at all, and whether it names many things at once. */
export interface Key {
  /** The steps, as many as an entry that is read may have. */
  steps: Step[]
  /** False: a step is empty or too long, or there are too many. */
  read: boolean
  /** A bare step holds `*` or begins a filter. */
  wildcard: boolean
  at: number
}

const endsStep: Ends = (code, text, at) => code === LINE || code === SEMICOLON || code === COLON || code === MAP || code === MAP_END || code === DOT || arrowBegins(text, at)
const endsStepInBrackets: Ends = (code, text, at) => code === CLOSED || endsStep(code, text, at)
const endsEntry: Ends = (code) => code === LINE || code === SEMICOLON || code === MAP_END
const endsValue: Ends = (code, text, at) => code === MAP || endsEntry(code, text, at)

/** The end of an entry that is not read: its line, or the `;` or `}` before that. */
export const entryEnd = (text: string, at: number): number => bare(text, at, endsEntry, false).at

/** The key at a place: steps parted by dots, each bare or quoted. `inBrackets`: a `)` ends it too. */
export function keyAt(text: string, at: number, inBrackets = false): Key {
  const ends = inBrackets ? endsStepInBrackets : endsStep
  const key: Key = { steps: [], read: true, wildcard: false, at }
  for (let count = 1; ; count++) {
    at = blanks(text, at)
    const code = text.charCodeAt(at)
    const kept = count <= D2_LIMITS.steps
    let step: Step
    if (code === DOUBLE || code === SINGLE) {
      const quoted = quotedAt(text, at)
      step = { text: quoted.words, quoted: true }
      at = bare(text, quoted.at, ends, false).at
    } else {
      const words = bare(text, at, ends, kept)
      step = { text: words.words, quoted: false }
      at = words.at
      if (step.text.includes('*') || step.text.startsWith('&') || step.text.startsWith('!&')) key.wildcard = true
    }
    if (kept) key.steps.push(step)
    if (!kept || step.text === '' || step.text.length > D2_LIMITS.step) key.read = false
    if (text.charCodeAt(at) !== DOT) break
    at++
  }
  key.at = at
  return key
}

/** What stands after a colon. `map`: a `{` follows it, and `at` is after that brace. */
export type Value = { kind: 'none' | 'null' | 'import' | 'list'; map: boolean; at: number } | { kind: 'words' | 'block'; words: string; map: boolean; at: number }

const fenceSign = (code: number): boolean => (code > SPACE && code < 48) || (code >= COLON && code <= AT) || (code >= LIST && code <= 94) || code === 96 || (code >= MAP && code <= 126)

/** The tags of a block string whose text is Markdown. A block with no tag is one too. */
const MARKDOWN: ReadonlySet<string> = new Set(['', 'md', 'markdown'])

/** A line of Markdown without the blanks at its ends and without the marks of a heading before its words. */
function plainLine(line: string): string {
  const words = line.trim()
  let at = 0
  while (words.charCodeAt(at) === HASH) at++
  return at > 0 && (at === words.length || blank(words.charCodeAt(at))) ? words.slice(at).trim() : words
}

/**
 * The block string that begins at a place. Its end is found by one search for its fence turned round. Its text
 * stands after its tag (`md`, `tex`, a language) and is kept as plain characters: each line without the blanks
 * at its ends, no blank line at either end, and nothing of Markdown worked out but the marks of a heading, which
 * go. No more of a block is taken than a label keeps, and no sign of it is cut in two.
 */
function blockAt(text: string, at: number): { words: string; at: number } {
  let from = at + 1
  while (fenceSign(text.charCodeAt(from))) from++
  if (from - at > D2_LIMITS.fence) damaged()
  const closing = [...text.slice(at, from)].reverse().join('')
  const end = text.indexOf(closing, from)
  if (end < 0) damaged()
  let begins = from
  while (begins < end && !blank(text.charCodeAt(begins)) && text.charCodeAt(begins) !== LINE) begins++
  const markdown = MARKDOWN.has(text.slice(from, begins).toLowerCase())
  while (begins < end && (blank(text.charCodeAt(begins)) || text.charCodeAt(begins) === LINE)) begins++
  const upTo = Math.min(end, begins + IMPORT_LIMITS.labelCharacters)
  const whole = upTo < end && (text.charCodeAt(upTo - 1) & 0xfc00) === 0xd800 ? upTo - 1 : upTo
  const lines = text.slice(begins, whole).split('\n')
  return { words: lines.map((line) => (markdown ? plainLine(line) : line.trim())).join('\n').trim(), at: end + closing.length }
}

/** The end of the list that begins at a place: it is passed over whole. */
function listEnd(text: string, at: number): number {
  let open = 0
  for (; at < text.length; at++) {
    const code = text.charCodeAt(at)
    if (code === DOUBLE) at = quotedAt(text, at).at - 1
    else if (code === LIST && ++open > IMPORT_LIMITS.depth) throw new Stop({ kind: 'tooDeep' })
    else if (code === LIST_END && --open === 0) return at + 1
  }
  return damaged()
}

/** The value at a place, after the colon of its entry. */
export function valueAt(text: string, at: number): Value {
  at = blanks(text, at)
  const code = text.charCodeAt(at)
  if (code === MAP) return { kind: 'none', map: true, at: at + 1 }
  let value: { kind: 'none' | 'null' | 'import' | 'list' } | { kind: 'words' | 'block'; words: string }
  if (code === DOUBLE || code === SINGLE || code === PIPE) {
    const read = code === PIPE ? blockAt(text, at) : quotedAt(text, at)
    value = { kind: code === PIPE ? 'block' : 'words', words: read.words }
    at = bare(text, read.at, endsValue, false).at
  } else if (code === LIST || code === AT) {
    value = { kind: code === LIST ? 'list' : 'import' }
    at = bare(text, code === LIST ? listEnd(text, at) : at, endsValue, false).at
  } else {
    const words = bare(text, at, endsValue)
    value = words.words === '' ? { kind: 'none' } : words.words === 'null' ? { kind: 'null' } : { kind: 'words', words: words.words }
    at = words.at
  }
  const map = text.charCodeAt(at) === MAP
  return { ...value, map, at: map ? at + 1 : at }
}
