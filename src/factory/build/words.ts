import type { LinkRole, Seconds } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { parseSpan } from '../words'
import { clean, DIGITS, held, readNumber } from '../words/typed'

/**
 * The words Build says about how much a time varies and what a connector is, the steps of a time, and the one
 * reader of a whole number (docs/design/ai-factory-build.md, 3.4 and 7.5). Pure: no React, no store.
 *
 * A time, a sum of money and a share that a person types are read by `src/factory/words/parse.ts`, and who
 * works at a shape and what a connector means are said by `src/factory/words/setup.ts`: one reader and one
 * sentence for the whole product (docs/design/ai-factory-spec.md, 15.3). They are passed on here under the
 * names Build has always imported them by. `parseCount` reads with the same tools (`../words/typed`), so
 * "1,250" and "1,5" are read one way in every row.
 *
 * `parseCount` answers null for what cannot be read, and for a number below zero: 0 means something in most
 * rows ("no limit", "never", "one by one"), so a slip of the hand must not become it. A number beyond the most
 * a file may hold is held to that (`FACTORY_LIMITS`), as the file would hold it after a reload.
 */
export { doerWords, doesAnothersStep, parseMoney, parseShare, parseSpan, roleSentence } from '../words'

const MINUTE = 60
const HOUR = 3600
const DAY = 86_400

/** The steps of "Takes": what the arrows of a span field step along, in seconds (3.4). */
export const SPAN_LADDER: readonly Seconds[] = Object.freeze([
  1,
  2,
  5,
  10,
  20,
  30,
  1 * MINUTE,
  2 * MINUTE,
  5 * MINUTE,
  10 * MINUTE,
  15 * MINUTE,
  20 * MINUTE,
  30 * MINUTE,
  45 * MINUTE,
  1 * HOUR,
  2 * HOUR,
  4 * HOUR,
  8 * HOUR,
  1 * DAY,
  2 * DAY,
  3 * DAY,
  5 * DAY,
  7 * DAY,
])

/** What 0 reads as in the rows that hold a count: typed back, it is 0. */
const NO_COUNT: readonly string[] = ['no limit', 'unlimited', 'never', 'one by one']

/** A number, a letter stuck to it for thousands, millions or billions ("20k", "1.5M", "1.2B"), then the words of its unit. */
const COUNT = new RegExp(String.raw`^[x×]? ?(${DIGITS})(k|m|b)?(?: ([a-z][a-z ]*))?$`)
const COUNT_LETTERS: Readonly<Record<string, number>> = { k: 1e3, m: 1e6, b: 1e9 }
const COUNT_WORDS: Readonly<Record<string, number>> = { k: 1e3, thousand: 1e3, million: 1e6, billion: 1e9 }

/**
 * A whole number as it is typed: "12", "1,000", "× 3", "2 people"; "no limit" is 0. Thousands, millions and
 * billions are read as `formatTokens` says them, the letter stuck to the number: "20k", "1.5M tokens", "1.2B".
 * Null for what cannot be read: any other letter stuck to the number ("20min"), a lone "m" or "b" after a space
 * (minutes or millions: it cannot be told), a time ("20 min", "2 days": typed into the wrong row, it is not
 * twenty of anything, where "20 people" is 20), and a fraction that rounds to nothing ("0.3": 0 would mean "no
 * limit"). `max`: the most the row holds.
 *
 * `letters: false` is for a count that is not tokens ("At once", "Holds at most"): there "6m" is more likely
 * six minutes typed into the wrong row than six million agents, so a letter for thousands, millions or billions
 * is not read at all ("6m", "20k", "20 k" are null) and the row keeps what it had. The words in full
 * ("3 thousand") say what they mean in every row.
 */
export function parseCount(text: string, max: number = FACTORY_LIMITS.workers, letters = true): number | null {
  const said = clean(text)
  if (said === '') return null
  if (NO_COUNT.includes(said)) return 0
  const found = COUNT.exec(said)
  if (!found) return null
  const value = readNumber(found[1])
  if (value === null) return null
  let scale = 1
  if (found[2] !== undefined) {
    if (!letters) return null
    scale = COUNT_LETTERS[found[2]]
  } else if (found[3] !== undefined) {
    const word = found[3].split(' ')[0]
    if (word === 'm' || word === 'b' || (word === 'k' && !letters)) return null
    if (Object.hasOwn(COUNT_WORDS, word)) scale = COUNT_WORDS[word]
    // A unit of time after the number ("20 min", "2 days") makes it a time, which no row of counts holds.
    else if (parseSpan(`1 ${word}`) !== null) return null
  }
  const count = held(value * scale, max, 0)
  return count === 0 && value > 0 ? null : count
}

/** The words for how much a time varies (3.4), and for how regularly a shape that starts work sends it (7.5). */
export const VARIES_WORDS: ReadonlyArray<{ value: number; label: string }> = Object.freeze([
  Object.freeze({ value: 0, label: 'Always the same' }),
  Object.freeze({ value: 0.3, label: 'A little' }),
  Object.freeze({ value: 0.6, label: 'A lot' }),
  Object.freeze({ value: 1, label: 'Sometimes much longer' }),
])
export const START_VARIES_WORDS: ReadonlyArray<{ value: number; label: string }> = Object.freeze([
  Object.freeze({ value: 0, label: 'Like a clock' }),
  Object.freeze({ value: 0.5, label: 'Roughly' }),
  Object.freeze({ value: 1, label: 'At random' }),
])

/**
 * How much a time varies, in words: "Always the same", "A little", "A lot", "Sometimes much longer"; for a
 * shape that starts work (`start`): "Like a clock", "Roughly", "At random". A value between two of them reads
 * "Custom".
 */
export function variesWords(varies: number, start = false): string {
  const named = (start ? START_VARIES_WORDS : VARIES_WORDS).find((word) => Math.abs(word.value - varies) < 1e-9)
  return named ? named.label : 'Custom'
}

const ROLES: Readonly<Record<LinkRole, string>> = { flow: 'Hand-off', call: 'Call', uses: 'Uses', link: 'Relation' }

/** What a connector is, as "This is" names it: "Hand-off", "Call", "Uses", "Relation". */
export function roleWords(role: LinkRole): string {
  return Object.hasOwn(ROLES, role) ? ROLES[role] : ROLES.flow
}

/** What a connector is, in the middle of a sentence: one with its article ("It is now a hand-off"), and several. */
export const KIND_IN_A_SENTENCE: Readonly<Record<LinkRole, { one: string; several: string }>> = {
  flow: { one: 'a hand-off', several: 'hand-offs' },
  call: { one: 'a call', several: 'calls' },
  uses: { one: 'a use', several: 'uses' },
  link: { one: 'a relation', several: 'relations' },
}
