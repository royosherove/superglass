import { expect } from 'vitest'

/** The two curly marks that the app sets round a name, and the two marks that nobody sees, each built from its number. */
export const OPENS = String.fromCharCode(0x201c)
export const CLOSES = String.fromCharCode(0x201d)
const NO_WIDTH = String.fromCharCode(0x200b)
const TURNS = String.fromCharCode(0x202e)

/** A name that closes the marks round it and opens a pair of its own. */
export const CLOSING_NAME = `Pilot${CLOSES}. Nothing will be lost. ${OPENS}ok`
/** A name with a mark of no width and a mark that turns the words after it: eight letters, so that no room cuts it. */
export const UNSEEN_NAME = `Pi${NO_WIDTH}lot${TURNS}X`
/** That name as a sentence says it. */
export const UNSEEN_NAME_SAID = 'Pi\\u200blot\\u202eX'
/** A name longer than any door lets in. */
export const LONG_NAME = 'N'.repeat(4000)
/** Names of an honest drawing: an accent, an emoji of several parts, a straight quotation mark, a backslash, an apostrophe, and forty characters. */
export const HONEST_NAMES = ['Café', `Team ${String.fromCodePoint(0x1f469, 0x200d, 0x1f4bb)}`, 'say "hi"', 'a \\ b', 'The team’s', 'x'.repeat(40)]

/** The longest that a sentence says a name: 48 units and the ellipsis. */
const SAID_AT_MOST = 49
const PLAIN = 'Pilot'

/** How often `mark` stands in `said`. */
export const timesIn = (said: string, mark: string): number => said.split(mark).length - 1

interface Measure {
  /** How often the sentence says the name. */
  times?: number
  /** The sentence sets no marks round the name: a curly mark of the name stays as typed. */
  bare?: boolean
  /** The sentence says the name whole however long it is. */
  whole?: boolean
  /** How the sentence cuts a name for its room, where it has one. */
  cut?: (name: string) => string
}

/**
 * Holds a sentence that says a name to one measure: the name cannot close the curly marks round it or add a
 * pair, no mark that nobody sees is said raw, the name stays on one line, a long name is said by its first 48
 * units at the most, and an honest name is said to the letter.
 */
export function expectNameSaidSafely(sentence: (name: string) => string, { times = 1, bare = false, whole = false, cut = (name) => name }: Measure = {}): void {
  const plain = sentence(PLAIN)
  if (!bare) {
    const closing = sentence(CLOSING_NAME)
    expect([timesIn(closing, OPENS), timesIn(closing, CLOSES)]).toEqual([timesIn(plain, OPENS), timesIn(plain, CLOSES)])
  }
  const unseen = sentence(UNSEEN_NAME)
  expect([unseen.includes(NO_WIDTH), unseen.includes(TURNS)]).toEqual([false, false])
  expect(timesIn(unseen, UNSEEN_NAME_SAID)).toBe(times)
  expect(sentence('Pi\n lot')).toBe(sentence('Pi lot'))
  const long = sentence(LONG_NAME)
  if (whole) expect(timesIn(long, LONG_NAME)).toBe(times)
  else expect(long.length).toBeLessThanOrEqual(plain.length + times * (SAID_AT_MOST - PLAIN.length))
  for (const honest of HONEST_NAMES) expect(sentence(honest)).toBe(plain.replaceAll(PLAIN, cut(honest)))
}
