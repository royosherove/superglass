import { allBut, letterSet } from './labelLetters'
import type { LetterSet } from './labelLetters'

/**
 * A pattern as somebody wrote it, read into its pieces: the part of the language's regular expressions that can
 * be matched by walking a text once (src/model/labelPattern.ts). What cannot is refused here, in a sentence.
 * The reading is one pass over the text; nothing of it is handed to the language's own pattern engine.
 */

export type Place = 'start' | 'end' | 'wordEdge' | 'noWordEdge'

export type Piece =
  | { is: 'unit'; unit: number }
  | { is: 'any' }
  | { is: 'set'; set: LetterSet }
  | { is: 'place'; place: Place }
  | { is: 'row'; pieces: Piece[] }
  | { is: 'either'; ways: Piece[] }
  | { is: 'repeat'; piece: Piece; least: number; most: number }

/** The most a count of a repeat may say: `{2,100}`. */
export const MOST_REPEATS = 100

/** What a pattern may hold, for whoever wrote something else. */
export const PATTERN_HOLDS =
  'A pattern may hold letters, ".", classes such as [a-z] and \\d \\w \\s, groups ( ) with "|", the repeats * + ? and {2,5} (a count of ' +
  `${MOST_REPEATS} at the most), ^ $ and \\b.`

/** A text that is not taken as a pattern. Its message is the reason, to stand in a sentence of whoever asked. */
export class PatternRefused extends Error {
  /** True where the text is no regular expression at all; false where it is one that is not taken here. */
  readonly unreadable: boolean

  constructor(reason: string, unreadable: boolean) {
    super(reason)
    this.name = 'PatternRefused'
    this.unreadable = unreadable
  }
}

function unreadable(reason: string): never {
  throw new PatternRefused(reason, true)
}

function notTaken(what: string): never {
  throw new PatternRefused(what, false)
}

const DIGITS = [48, 57]
const WORD = [48, 57, 65, 90, 95, 95, 97, 122]
const SPACE = [9, 13, 32, 32, 0xa0, 0xa0, 0x1680, 0x1680, 0x2000, 0x200a, 0x2028, 0x2029, 0x202f, 0x202f, 0x205f, 0x205f, 0x3000, 0x3000, 0xfeff, 0xfeff]

/** The units that `\d`, `\w`, `\s` and their opposites name, as pairs "from, to". */
const NAMED: Record<string, readonly number[]> = { d: DIGITS, D: allBut(DIGITS), w: WORD, W: allBut(WORD), s: SPACE, S: allBut(SPACE) }

const CONTROLS: Record<string, number> = { n: 10, r: 13, t: 9, f: 12, v: 11 }

const DASH = 45
const BACKSPACE = 8

function isDigit(sign: string): boolean {
  return sign >= '0' && sign <= '9'
}

function isLetter(sign: string): boolean {
  return (sign >= 'a' && sign <= 'z') || (sign >= 'A' && sign <= 'Z')
}

/** Refuses a sign after `\` that refers back to a group. In a class none does: the sign is an escape as any other there. */
function noReferenceBack(sign: string): void {
  if (sign >= '1' && sign <= '9') notTaken(`a reference back to a group ("\\${sign}")`)
  if (sign === 'k') notTaken('a reference back to a named group ("\\k")')
}

/** The unit that a sign after `\` names; a letter or a digit that names none is refused. */
function unitEscaped(sign: string): number {
  if (Object.hasOwn(CONTROLS, sign)) return CONTROLS[sign]
  if (sign === 'p' || sign === 'P') notTaken(`a property of Unicode ("\\${sign}")`)
  if (isDigit(sign) || isLetter(sign)) notTaken(`the escape "\\${sign}"`)
  return sign.charCodeAt(0)
}

/** What a group that begins `(?` and is not `(?:` is called. */
function groupNotTaken(after: string): string {
  if (after.startsWith('=') || after.startsWith('!')) return `a look ahead ("(?${after[0]}")`
  if (after.startsWith('<=') || after.startsWith('<!')) return `a look behind ("(?${after}")`
  if (after.startsWith('<')) return 'a named group ("(?<")'
  return `a group that begins "(?${after.slice(0, 1)}"`
}

/**
 * The pieces of a pattern as it was written.
 *
 * @throws PatternRefused where the text is no pattern, or holds what is not taken
 */
export function readPieces(written: string): Piece {
  let at = 0

  const either = (): Piece => {
    const ways = [row()]
    while (written[at] === '|') {
      at++
      ways.push(row())
    }
    return ways.length === 1 ? ways[0] : { is: 'either', ways }
  }

  const row = (): Piece => {
    const pieces: Piece[] = []
    while (at < written.length && written[at] !== '|' && written[at] !== ')') pieces.push(repeated())
    return pieces.length === 1 ? pieces[0] : { is: 'row', pieces }
  }

  const repeated = (): Piece => {
    const began = at
    const piece = one()
    const from = at
    const count = countHere()
    if (!count) return piece
    // A place alone is not repeated, as the language has it; a group around it is.
    if (piece.is === 'place' && written[began] !== '(') unreadable(`nothing stands before "${written.slice(from, at)}" to repeat`)
    // A lazy mark changes which match is taken, never whether there is one.
    if (written[at] === '?') at++
    return { is: 'repeat', piece, ...count }
  }

  /** The number written here, held to the largest that is still exact: two counts are compared as they were written. */
  const number = (): number | undefined => {
    const from = at
    let value = 0
    for (; at < written.length && isDigit(written[at]); at++) value = Math.min(value * 10 + Number(written[at]), Number.MAX_SAFE_INTEGER)
    return at === from ? undefined : value
  }

  /** The count in braces that begins here, read; nothing where the brace is no count (it is a letter then, as the language has it). */
  const braces = (): { least: number; most: number } | undefined => {
    const from = at
    at++
    const least = number()
    let most = least
    if (least !== undefined && written[at] === ',') {
      at++
      most = number() ?? Infinity
    }
    if (least === undefined || most === undefined || written[at] !== '}') {
      at = from
      return undefined
    }
    at++
    if (most < least) unreadable(`the count ${written.slice(from, at)} runs backwards`)
    if (least > MOST_REPEATS || (most !== Infinity && most > MOST_REPEATS)) notTaken(`a count past ${MOST_REPEATS} (${written.slice(from, at)})`)
    return { least, most }
  }

  const countHere = (): { least: number; most: number } | undefined => {
    const sign = written[at]
    if (sign === '{') return braces()
    if (sign !== '*' && sign !== '+' && sign !== '?') return undefined
    at++
    return { least: sign === '+' ? 1 : 0, most: sign === '?' ? 1 : Infinity }
  }

  const one = (): Piece => {
    const from = at
    if (countHere()) unreadable(`nothing stands before "${written.slice(from, at)}" to repeat`)
    const sign = written[at++]
    if (sign === '.') return { is: 'any' }
    if (sign === '^') return { is: 'place', place: 'start' }
    if (sign === '$') return { is: 'place', place: 'end' }
    if (sign === '(') return group()
    if (sign === '[') return { is: 'set', set: letterClass() }
    if (sign === '\\') return escaped()
    return { is: 'unit', unit: sign.charCodeAt(0) }
  }

  const group = (): Piece => {
    if (written[at] === '?') {
      if (written[at + 1] !== ':') notTaken(groupNotTaken(written.slice(at + 1, at + 3)))
      at += 2
    }
    const inside = either()
    if (written[at] !== ')') unreadable('a "(" is never closed')
    at++
    return inside
  }

  /** The sign after `\`, where one stands. */
  const afterBackslash = (): string => {
    if (at === written.length) unreadable('it ends in "\\"')
    return written[at++]
  }

  const escaped = (): Piece => {
    const sign = afterBackslash()
    if (Object.hasOwn(NAMED, sign)) return { is: 'set', set: letterSet(NAMED[sign], false) }
    if (sign === 'b') return { is: 'place', place: 'wordEdge' }
    if (sign === 'B') return { is: 'place', place: 'noWordEdge' }
    noReferenceBack(sign)
    return { is: 'unit', unit: unitEscaped(sign) }
  }

  /** One member of a class: a unit, or the pairs of `\d` and its like. */
  const member = (): number | readonly number[] => {
    if (at === written.length) unreadable('a "[" is never closed')
    const sign = written[at++]
    if (sign !== '\\') return sign.charCodeAt(0)
    const named = afterBackslash()
    if (Object.hasOwn(NAMED, named)) return NAMED[named]
    return named === 'b' ? BACKSPACE : unitEscaped(named)
  }

  const letterClass = (): LetterSet => {
    const negated = written[at] === '^'
    if (negated) at++
    const pairs: number[] = []
    const add = (one: number | readonly number[]): void => {
      if (typeof one === 'number') pairs.push(one, one)
      else pairs.push(...one)
    }
    while (written[at] !== ']') {
      const from = at
      const first = member()
      if (written[at] !== '-' || at + 1 >= written.length || written[at + 1] === ']') {
        add(first)
        continue
      }
      at++
      const last = member()
      if (typeof first === 'number' && typeof last === 'number') {
        if (last < first) unreadable(`the range ${written.slice(from, at)} of a class runs backwards`)
        pairs.push(first, last)
      } else {
        // Beside \d and its like a dash is a dash, as the language has it.
        add(first)
        add(DASH)
        add(last)
      }
    }
    at++
    return letterSet(pairs, negated)
  }

  const whole = either()
  if (at < written.length) unreadable('a ")" closes nothing')
  return whole
}
