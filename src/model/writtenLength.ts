/**
 * How long a value is as the file of a drawing lays it out (`layOut` of validate.ts), told with no text made. One
 * walk of the value adds up what stands around its texts and its numbers. The texts are counted by their length
 * alone, which gives two counts that the length of the file lies between (`laidOutCounts`), or letter by letter
 * as they are written, which gives one count that is nearer to it (`laidOutByLetters`).
 */

/** Two counts of the characters of a written text: it is never shorter than `least` and never longer than `most`. */
export interface WrittenCounts {
  least: number
  most: number
}

/** A number that is no whole number is written with so many characters: `0.5` at the least, `-0.0000012345678901234567` at the most. */
const OTHER_NUMBER = { least: 3, most: 25 }

/**
 * A letter of a text is written as it is, with one character, but for these. Behind a backslash, with two: a
 * backspace, a tab, a line feed, a form feed, a carriage return, a quote and a backslash. By its number, with six
 * (`\u0001`): every other control character, and half of a pair that stands without its other half.
 */
const LETTER = { behindBackslash: 2, byNumber: 6 }
const BEHIND_BACKSLASH: readonly number[] = [8, 9, 10, 12, 13, 34, 92]

/** Finds the first letter of a text that is not surely written as it is: one of those above, or half of a pair. */
const NOT_AS_IT_IS = /[^ !#-[\]-\ud7ff\ue000-\uffff]/

/** The characters that the letters of a text are written with, between its two quotes. */
function lettersWritten(text: string): number {
  let count = text.length
  const first = text.search(NOT_AS_IT_IS)
  if (first < 0) return count
  for (let at = first; at < text.length; at++) {
    const unit = text.charCodeAt(at)
    if (unit < 32 || unit === 34 || unit === 92) count += (BEHIND_BACKSLASH.includes(unit) ? LETTER.behindBackslash : LETTER.byNumber) - 1
    else if (unit >= 0xd800 && unit <= 0xdfff) {
      // A first half that a second half follows is a pair, and a pair is written as it is.
      if (unit < 0xdc00 && (text.charCodeAt(at + 1) & 0xfc00) === 0xdc00) at++
      else count += LETTER.byNumber - 1
    }
  }
  return count
}

/** The characters of a whole number as it is written: its digits and its sign. */
function digits(whole: number): number {
  let count = whole < 0 ? 2 : 1
  for (let power = 10; Math.abs(whole) >= power; power *= 10) count++
  return count
}

/** What one walk of a laid out value adds up. */
interface Walked {
  /** The characters that are written whatever the texts hold: brackets, commas, indents, quotes, whole numbers, `true`, `false` and `null`. */
  around: number
  /** The letters of the texts and of the keys, as the walk was told to count them. */
  letters: number
  /** How many numbers are no whole numbers. */
  otherNumbers: number
  /** Whether it holds a value that the writer refuses to write: a BigInt. */
  refused: boolean
}

/**
 * Walks `value` as the writer lays it out. `inlineEntries` is the most plain values that a list or an object holds
 * on one line, which the writer hands; `lettersOf` counts the letters of each text and of each key.
 */
function walked(value: unknown, inlineEntries: number, lettersOf: (text: string) => number): Walked {
  const sums: Walked = { around: 0, letters: 0, otherNumbers: 0, refused: false }
  const text = (held: string): void => {
    sums.around += 2
    sums.letters += lettersOf(held)
  }
  const plain = (item: unknown): void => {
    if (typeof item === 'string') text(item)
    else if (typeof item === 'boolean') sums.around += item ? 4 : 5
    else if (typeof item !== 'number' || !Number.isFinite(item)) {
      sums.around += 4 // null, and whatever JSON writes as null
      if (typeof item === 'bigint') sums.refused = true
    }
    else if (Number.isSafeInteger(item)) sums.around += digits(item)
    else sums.otherNumbers++
  }
  /** Counts `item` behind that indent, and says whether it is a plain value: one that keeps its list or its object on one line. */
  const walk = (item: unknown, indent: number): boolean => {
    if (typeof item !== 'object' || item === null) {
      plain(item)
      return true
    }
    const isList = Array.isArray(item)
    let entries = 0
    let allPlain = true
    if (isList) {
      for (; entries < item.length; entries++) allPlain = walk(item[entries], indent + 2) && allPlain
    } else {
      // Each own entry is read once, as the writer reads it; one that holds nothing is not written.
      for (const key in item) {
        if (!Object.hasOwn(item, key)) continue
        const held = (item as Record<string, unknown>)[key]
        if (held === undefined) continue
        entries++
        text(key)
        sums.around += 2
        allPlain = walk(held, indent + 2) && allPlain
      }
    }
    // Empty: its two brackets. On one line: the brackets, and a comma and a space between entries; an object has a
    // space inside each brace. Otherwise every entry stands on a line of its own behind its indent, and the closing
    // bracket behind the outer one.
    if (entries === 0) sums.around += 2
    else if (allPlain && entries <= inlineEntries) sums.around += 2 * entries + (isList ? 0 : 2)
    else sums.around += entries * (indent + 4) + indent + 2
    return false
  }
  walk(value, 0)
  return sums
}

/**
 * The two counts of `value` laid out. `inlineEntries` is the most plain values that a list or an object holds on
 * one line, which the writer hands.
 *
 * A text is counted by its length alone: between its two quotes each letter is written with one character at the
 * least and with six at the most. All else is counted as it is written, so the two counts differ only by the
 * texts and by the numbers that are no whole numbers.
 */
export function laidOutCounts(value: unknown, inlineEntries: number): WrittenCounts {
  const { around, letters, otherNumbers } = walked(value, inlineEntries, (text) => text.length)
  return {
    least: around + letters + otherNumbers * OTHER_NUMBER.least,
    most: around + letters * LETTER.byNumber + otherNumbers * OTHER_NUMBER.most,
  }
}

/**
 * One count of `value` laid out that reads every letter of its texts and of its keys: each is counted with the
 * characters that it is written with, and a number that is no whole number with the most that one can have. The
 * written text is never longer than this count, and is exactly as long where it holds no such number. A value
 * that the writer refuses to write has no length: its count is within no bound, which leaves it to the writer.
 */
export function laidOutByLetters(value: unknown, inlineEntries: number): number {
  const { around, letters, otherNumbers, refused } = walked(value, inlineEntries, lettersWritten)
  return refused ? Infinity : around + letters + otherNumbers * OTHER_NUMBER.most
}
