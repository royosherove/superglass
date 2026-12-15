import { AMOUNT, NEED_TYPE } from './map'
import type { AmountKind, FormWords, Need, NeedType } from './map'
import { isPlainWord, readLine, writeLine } from './oneLine'
import type { Line, Pair, SayKey } from './oneLine'
import { asKey } from './words'

/**
 * The value of a need, by its kind. `asData` takes the text that a person typed or that a file said as the kind
 * of value that the map gives the need, and turns what can mean one thing alone (`8 hours` is `8 h`). `asText`
 * writes a value as a definition file writes it on one line.
 */

/** One named condition of a gate: its name, and its other values as the line had them, each a text or a list of texts. */
export interface Condition {
  readonly when: string
  readonly values: readonly Pair[]
}

/** The value of a need. An amount is a number and what follows it in a file: `h`, `USD per task`, `tasks per day`. */
export type Value =
  | { readonly kind: 'nothing' }
  | { readonly kind: 'flag'; readonly flag: boolean }
  | { readonly kind: 'count'; readonly count: number }
  | { readonly kind: 'amount'; readonly number: number; readonly unit: string }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'list'; readonly items: readonly string[] }
  | { readonly kind: 'conditions'; readonly rows: readonly Condition[] }
  | { readonly kind: 'each'; readonly of: ReadonlyArray<readonly [name: string, value: Value]> }

/** What a text is taken as: its value, or one sentence that says why not. */
export type Taken = { readonly value: Value } | { readonly refused: string }

/** The form's units of an amount, by what it is an amount of. */
export type Units = FormWords['units']

/** The digits of a number that a file writes exactly, and those of them after its point. */
const MOST_DIGITS = 15
const MOST_AFTER_POINT = 6
/** The letters of a number as typed, zeros in front among them; and those of what follows it. No unit comes near either. */
const MOST_TYPED = { number: 32, unit: 64 } as const
/** The words of a closed list that a sentence names. */
const MOST_NAMED = 8

const WHEN = 'when'

const COMMA = 'A number is written without a comma: 1000, not 1,000.'
const DIGITS = `A number holds ${MOST_DIGITS} digits at the most, ${MOST_AFTER_POINT} of them after the point.`
const LIMIT = { words: 'It cannot say "up to", "at least", "more than" or the like: say the limit itself.', signs: 'It cannot hold <, > or =: say the limit itself.' } as const
const NEVER = 'It cannot be on, off, yes or no: some programs read those words as true or false.'
const WISH = 'It cannot be "preferred": a need says what must hold.'

const LIMIT_WORDS = /\b(?:at least|at most|more than|less than|up to)\b/i
const LIMIT_SIGNS = /[<>=]/

const FLAGS: ReadonlyMap<string, boolean> = new Map([
  ['true', true],
  ['yes', true],
  ['on', true],
  ['false', false],
  ['no', false],
  ['off', false],
])
/** The words that no value is: a file may read them as a flag, in quotes too. */
const NEVER_WORDS: ReadonlySet<string> = new Set(['on', 'off', 'yes', 'no'])
/** A wish is no value that must hold. */
const WISH_WORD = 'preferred'

/** The ways a person spells a unit of the form, in small letters. A unit is always taken as itself. */
const SPELLED: ReadonlyMap<string, string> = new Map([
  ['millisecond', 'ms'],
  ['milliseconds', 'ms'],
  ['sec', 's'],
  ['secs', 's'],
  ['second', 's'],
  ['seconds', 's'],
  ['mins', 'min'],
  ['minute', 'min'],
  ['minutes', 'min'],
  ['hr', 'h'],
  ['hrs', 'h'],
  ['hour', 'h'],
  ['hours', 'h'],
  ['day', 'd'],
  ['days', 'd'],
  ['week', 'w'],
  ['weeks', 'w'],
  ['months', 'month'],
  ['yr', 'y'],
  ['yrs', 'y'],
  ['year', 'y'],
  ['years', 'y'],
  ['dollar', 'USD'],
  ['dollars', 'USD'],
  ['%', 'percent'],
  ['megabyte', 'MB'],
  ['megabytes', 'MB'],
  ['gigabyte', 'GB'],
  ['gigabytes', 'GB'],
  ['terabyte', 'TB'],
  ['terabytes', 'TB'],
])

/** What each kind of need takes of a line; nothing where the line is of another kind. */
const BY_TYPE: Readonly<Record<NeedType, (line: Line, need: Need, units: Units) => Taken | undefined>> = {
  [NEED_TYPE.flag]: flagOf,
  [NEED_TYPE.count]: countOf,
  [NEED_TYPE.amount]: amountOf,
  [NEED_TYPE.words]: wordOf,
  [NEED_TYPE.list]: listOf,
  [NEED_TYPE.text]: wordOf,
  [NEED_TYPE.conditions]: conditionsOf,
}

/**
 * A typed text as the value of this need; or, in one sentence, why it is none and what the need takes. `units`
 * are the form's (`map.form.units`): an amount is taken, and later written, in those alone. `say` is how the
 * sentence says a key that the text holds in braces: for whoever joins the sentence to words of a drawing.
 */
export function asData(text: string, need: Need, units: Units, say?: SayKey): Taken {
  const read = readLine(text, say)
  if ('refused' in read) return read
  return read.line.kind === 'mapping' && need.each !== undefined ? eachOf(read.line.pairs, need, units) : oneOf(read.line, need, units)
}

/**
 * A value on one line, as a definition file writes it. A count and an amount are written from numbers that
 * `asData` gives: whole, or with a point and no exponent; any other is a mistake of the caller.
 */
export function asText(value: Value): string {
  return writeLine(lineOf(value))
}

function lineOf(value: Value): Line {
  switch (value.kind) {
    case 'nothing':
      return { kind: 'nothing' }
    case 'flag':
      return bare(String(value.flag))
    case 'count':
      return bare(digitsOf(value.count, /^[0-9]+$/))
    case 'amount':
      return bare(`${digitsOf(value.number, /^[0-9]+(?:\.[0-9]+)?$/)} ${value.unit}`)
    case 'text':
      return byItsLetters(value.text)
    case 'list':
      return { kind: 'list', items: value.items.map(byItsLetters) }
    case 'conditions':
      return { kind: 'list', items: value.rows.map((row): Line => ({ kind: 'mapping', pairs: [[WHEN, byItsLetters(row.when)], ...row.values] })) }
    case 'each':
      return { kind: 'mapping', pairs: value.of.map(([name, one]): Pair => [name, lineOf(one)]) }
  }
}

/** What is written bare, whatever it holds: a flag, a count, an amount. */
function bare(text: string): Line {
  return { kind: 'text', text, quoted: false }
}

/** A word or a text: bare where it is a plain word, else in quotes, so that no reader takes `true`, `3` or `8 h` for anything but a text. */
function byItsLetters(text: string): Line {
  return { kind: 'text', text, quoted: !isPlainWord(text) }
}

function digitsOf(number: number, written: RegExp): string {
  const digits = String(number)
  if (!written.test(digits)) throw new RangeError(`${digits} is no number that a definition file writes`)
  return digits
}

/** A mapping for a need that may differ by form or by lane: each name with its value, by the need's kind. */
function eachOf(pairs: readonly Pair[], need: Need, units: Units): Taken {
  const of: [string, Value][] = []
  for (const [name, line] of pairs) {
    const taken = oneOf(line, need, units)
    if ('refused' in taken) return taken
    if (taken.value.kind === 'nothing') return { refused: takes(need) }
    of.push([name, taken.value])
  }
  return of.length === 0 ? { refused: takes(need) } : { value: { kind: 'each', of } }
}

/** One value of the need. An empty text says nothing, as `~` does. Where a number is due, a text that compares is told so; any other text of another kind is told what the need takes. */
function oneOf(line: Line, need: Need, units: Units): Taken {
  if (line.kind === 'nothing' || (line.kind === 'text' && line.text.trim() === '')) return { value: { kind: 'nothing' } }
  const type = need.type ?? NEED_TYPE.text
  const limit = line.kind === 'text' && (type === NEED_TYPE.count || type === NEED_TYPE.amount) ? limitSaid(line.text) : undefined
  return BY_TYPE[type](line, need, units) ?? { refused: limit ?? takes(need) }
}

/** The sentence for a text that states a limit by comparing: a need states the limit itself. */
function limitSaid(text: string): string | undefined {
  if (LIMIT_SIGNS.test(text)) return LIMIT.signs
  return LIMIT_WORDS.test(text) ? LIMIT.words : undefined
}

/** What the need takes, as the sentence that answers a text of another kind. */
function takes(need: Need): string {
  const beside = need.beside === 'flag' ? ['yes or no'] : need.beside === 'count' ? ['a whole number'] : []
  return `It takes ${[whatOf(need), ...(need.instead ?? []), ...beside].join(', or ')}.`
}

function whatOf(need: Need): string {
  const suchAs = need.example === undefined ? '' : `, such as ${need.example}`
  switch (need.type) {
    case NEED_TYPE.flag:
      return 'yes or no'
    case NEED_TYPE.count:
      return 'a whole number'
    case NEED_TYPE.amount:
      return `a number and a unit${suchAs}`
    case NEED_TYPE.conditions:
      return `a list of conditions${suchAs}`
    case NEED_TYPE.list:
      return need.words === undefined ? 'a list, such as [a, b]' : `one or more of: ${named(need.words)}`
    default:
      return need.words === undefined ? 'one line of text' : `one of: ${named(need.words)}`
  }
}

function named(words: readonly string[]): string {
  const first = words.slice(0, MOST_NAMED).join(', ')
  return words.length > MOST_NAMED ? `${first} and ${words.length - MOST_NAMED} more` : first
}

function aText(text: string): Taken {
  return { value: { kind: 'text', text } }
}

/** The word of these that a text says: to the letter, or as a key (`Other provider` says `other-provider`). */
function wordAmong(text: string, words: readonly string[] | undefined): string | undefined {
  if (words === undefined) return undefined
  const typed = text.trim()
  const key = asKey(typed)
  return words.find((word) => word === typed) ?? words.find((word) => asKey(word) === key)
}

function flagOf(line: Line): Taken | undefined {
  const flag = line.kind === 'text' ? FLAGS.get(line.text.trim().toLowerCase()) : undefined
  return flag === undefined ? undefined : { value: { kind: 'flag', flag } }
}

/**
 * The number that a text begins with, whether it is whole as written, and what follows it. A sentence where a
 * file could not write it: with a comma (a thousand, or a part of one?) or with more digits than a number keeps.
 */
function numberAt(text: string): { readonly number: number; readonly whole: boolean; readonly rest: string } | { readonly refused: string } | undefined {
  const typed = /^[0-9.,]*/.exec(text)?.[0] ?? ''
  if (!/[0-9]/.test(typed)) return undefined
  if (typed.includes(',')) return { refused: COMMA }
  if (typed.length > MOST_TYPED.number) return { refused: DIGITS }
  const parts = /^([0-9]*)(?:\.([0-9]+))?$/.exec(typed)
  if (parts === null) return undefined
  const before = parts[1].replace(/^0+(?=[0-9])/, '') || '0'
  const after = (parts[2] ?? '').replace(/0+$/, '')
  if (before.length + after.length > MOST_DIGITS || after.length > MOST_AFTER_POINT) return { refused: DIGITS }
  return { number: Number(after === '' ? before : `${before}.${after}`), whole: parts[2] === undefined, rest: text.slice(typed.length).trim() }
}

function countOf(line: Line, need: Need): Taken | undefined {
  if (line.kind !== 'text') return undefined
  const instead = wordAmong(line.text, need.instead)
  if (instead !== undefined) return aText(instead)
  const typed = numberAt(line.text.trim())
  if (typed === undefined || 'refused' in typed) return typed
  return typed.whole && typed.rest === '' ? { value: { kind: 'count', count: typed.number } } : undefined
}

function amountOf(line: Line, need: Need, units: Units): Taken | undefined {
  if (line.kind !== 'text') return undefined
  const instead = wordAmong(line.text, need.instead)
  if (instead !== undefined) return aText(instead)
  const flag = need.beside === 'flag' ? flagOf(line) : undefined
  if (flag !== undefined) return flag
  const typed = numberAt(line.text.trim())
  if (typed === undefined || 'refused' in typed) return typed
  if (typed.rest === '') return need.beside === 'count' && typed.whole ? { value: { kind: 'count', count: typed.number } } : undefined
  const unit = unitOf(typed.rest, need, units)
  return unit === undefined ? undefined : { value: { kind: 'amount', number: typed.number, unit } }
}

/** What follows the number of an amount, as a file writes it for this need: a unit of the form for one of its kinds, with what it is counted over, or what its rate counts. */
function unitOf(typed: string, need: Need, units: Units): string | undefined {
  if (typed.length > MOST_TYPED.unit) return undefined
  const said = typed.replace(/\s*\/\s*/g, ' per ').replace(/\s+/g, ' ')
  for (const kind of need.kind ?? []) {
    const unit = unitFor(kind, said, need, units)
    if (unit !== undefined) return unit
  }
  return undefined
}

function unitFor(kind: AmountKind, said: string, need: Need, units: Units): string | undefined {
  if (kind === AMOUNT.rate) return need.counted !== undefined && sameLetters(said, need.counted) ? need.counted : undefined
  const [word, ...counted] = said.split(' per ')
  const small = word.toLowerCase()
  const unit = units[kind].find((one) => one.toLowerCase() === small || one === SPELLED.get(small))
  if (unit === undefined) return undefined
  const over = counted.join(' per ')
  if (kind !== AMOUNT.money || need.over === undefined) return over === '' ? unit : undefined
  const listed = need.over.find((one) => sameLetters(one, over))
  return listed === undefined ? undefined : `${unit} per ${listed}`
}

/** Every unit that may follow the number of an amount of this need, each as a file writes it, in the map's order: the units of each of its kinds, money with each thing it may be counted over, a rate as what it counts. */
export function unitsTaken(need: Need, units: Units): string[] {
  return (need.kind ?? []).flatMap((kind) => {
    if (kind === AMOUNT.rate) return need.counted === undefined ? [] : [need.counted]
    const over = kind === AMOUNT.money ? need.over : undefined
    return over === undefined ? units[kind] : units[kind].flatMap((unit) => over.map((counted) => `${unit} per ${counted}`))
  })
}

function sameLetters(one: string, other: string): boolean {
  return one.toLowerCase() === other.toLowerCase()
}

/** A word of the need's list in the list's own spelling; where the need closes no list, any text but one that compares, a word that a file may read as a flag, and a wish. */
function wordSaid(typed: string, need: Need): string | { readonly refused: string } | undefined {
  if (need.words !== undefined) return wordAmong(typed, need.words)
  const limit = limitSaid(typed)
  if (limit !== undefined) return { refused: limit }
  const small = typed.trim().toLowerCase()
  if (NEVER_WORDS.has(small)) return { refused: NEVER }
  return small === WISH_WORD ? { refused: WISH } : typed
}

function wordOf(line: Line, need: Need): Taken | undefined {
  if (line.kind !== 'text') return undefined
  const word = wordSaid(line.text, need)
  return typeof word === 'string' ? aText(word) : word
}

/** A list in brackets, or the items between the commas of a bare text. One text with no comma stays one word: a file may state a list of one so. */
function listOf(line: Line, need: Need): Taken | undefined {
  if (line.kind === 'text' && (line.quoted || !line.text.includes(','))) return wordOf(line, need)
  const typed = line.kind === 'list' ? line.items.map((item) => (item.kind === 'text' ? item.text : '')) : line.kind === 'text' ? line.text.split(',').map((item) => item.trim()).filter((item) => item !== '') : []
  if (typed.length === 0 || typed.includes('')) return undefined
  const items: string[] = []
  for (const item of typed) {
    const word = wordSaid(item, need)
    if (typeof word !== 'string') return word
    items.push(word)
  }
  return { value: { kind: 'list', items } }
}

/** A list of conditions; one condition alone is a list of one; or the word that stands in the place of the list. */
function conditionsOf(line: Line, need: Need): Taken | undefined {
  if (line.kind === 'text') {
    const instead = wordAmong(line.text, need.instead)
    return instead === undefined ? undefined : aText(instead)
  }
  const rows: Condition[] = []
  for (const item of line.kind === 'list' ? line.items : [line]) {
    const row = conditionOf(item)
    if (row === undefined) return undefined
    rows.push(row)
  }
  return { value: { kind: 'conditions', rows } }
}

/** A mapping that names itself by `when`, a text; each other value of it is a text or a list of texts. */
function conditionOf(line: Line): Condition | undefined {
  if (line.kind !== 'mapping') return undefined
  const when = line.pairs.find(([key]) => key === WHEN)?.[1]
  if (when?.kind !== 'text' || when.text === '') return undefined
  const values: Pair[] = []
  for (const [key, value] of line.pairs) {
    if (key === WHEN) continue
    const kept = asItStood(value)
    if (kept === undefined) return undefined
    values.push([key, kept])
  }
  return { when: when.text, values }
}

/** A value of a condition as the line had it, but a plain word without its quotes: a count stays a count, a sentence stays in quotes. */
function asItStood(line: Line): Line | undefined {
  if (line.kind === 'text') return { ...line, quoted: line.quoted && !isPlainWord(line.text) }
  if (line.kind !== 'list') return undefined
  const items = line.items.map((item) => (item.kind === 'text' ? asItStood(item) : undefined))
  return items.every((item) => item !== undefined) ? { kind: 'list', items } : undefined
}
