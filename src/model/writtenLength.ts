/**
 * How long a value is as the file of a drawing lays it out (`layOut` of validate.ts), told by two counts and with
 * no text made: one walk of the value reads the length of each text and adds what stands around it.
 */

/** Two counts of the characters of a written text: it is never shorter than `least` and never longer than `most`. */
export interface WrittenCounts {
  least: number
  most: number
}

/** A number that is no whole number is written with so many characters: `0.5` at the least, `-0.0000012345678901234567` at the most. */
const OTHER_NUMBER = { least: 3, most: 25 }

/** The characters of a whole number as it is written: its digits and its sign. */
function digits(whole: number): number {
  let count = whole < 0 ? 2 : 1
  for (let power = 10; Math.abs(whole) >= power; power *= 10) count++
  return count
}

/**
 * The two counts of `value` laid out. `inlineEntries` is the most plain values that a list or an object holds on
 * one line, which the writer hands.
 *
 * A text is counted by its length alone. Between its two quotes each letter is written with one character at the
 * least and with six at the most: a control character and half of a pair that lost its other half as `\u0000`, a
 * quote, a backslash, a line feed and a tab with two, every other letter as it is. All else is counted as it is
 * written, so the two counts differ only by the texts and by the numbers that are no whole numbers.
 */
export function laidOutCounts(value: unknown, inlineEntries: number): WrittenCounts {
  const counts: WrittenCounts = { least: 0, most: 0 }
  const exactly = (characters: number): void => {
    counts.least += characters
    counts.most += characters
  }
  const text = (letters: number): void => {
    counts.least += letters + 2
    counts.most += letters * 6 + 2
  }
  const plain = (item: unknown): void => {
    if (typeof item === 'string') text(item.length)
    else if (typeof item === 'boolean') exactly(item ? 4 : 5)
    else if (typeof item !== 'number' || !Number.isFinite(item)) exactly(4) // null, and whatever JSON writes as null
    else if (Number.isSafeInteger(item)) exactly(digits(item))
    else {
      counts.least += OTHER_NUMBER.least
      counts.most += OTHER_NUMBER.most
    }
  }
  const walk = (item: unknown, indent: number): void => {
    if (typeof item !== 'object' || item === null) return plain(item)
    const keys = Array.isArray(item) ? undefined : Object.keys(item).filter((key) => (item as Record<string, unknown>)[key] !== undefined)
    const entries: readonly unknown[] = keys ? keys.map((key) => (item as Record<string, unknown>)[key]) : (item as unknown[])
    if (entries.length === 0) return exactly(2)
    let inline = entries.length <= inlineEntries
    for (let at = 0; inline && at < entries.length; at++) inline = typeof entries[at] !== 'object' || entries[at] === null
    // On one line: the brackets, and a comma and a space between entries; an object has a space inside each brace.
    // Otherwise every entry stands on a line of its own behind its indent, and the closing bracket behind the outer one.
    exactly(inline ? 2 * entries.length + (keys ? 2 : 0) : entries.length * (indent + 4) + indent + 2)
    for (let at = 0; at < entries.length; at++) {
      if (keys) {
        text(keys[at].length)
        exactly(2)
      }
      walk(entries[at], indent + 2)
    }
  }
  walk(value, 0)
  return counts
}
