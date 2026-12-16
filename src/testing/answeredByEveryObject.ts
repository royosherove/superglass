/**
 * The names that every plain object answers to, for the rows that ask a table of a drawing by such a name: a table
 * is asked by its own entries, so each of these is the name of nothing in it.
 */

/** The twelve own names of the object that every plain object stands on, and one more word of that kind, each made from its code points. */
const KNOWN = [
  [99, 111, 110, 115, 116, 114, 117, 99, 116, 111, 114],
  [95, 95, 100, 101, 102, 105, 110, 101, 71, 101, 116, 116, 101, 114, 95, 95],
  [95, 95, 100, 101, 102, 105, 110, 101, 83, 101, 116, 116, 101, 114, 95, 95],
  [104, 97, 115, 79, 119, 110, 80, 114, 111, 112, 101, 114, 116, 121],
  [95, 95, 108, 111, 111, 107, 117, 112, 71, 101, 116, 116, 101, 114, 95, 95],
  [95, 95, 108, 111, 111, 107, 117, 112, 83, 101, 116, 116, 101, 114, 95, 95],
  [105, 115, 80, 114, 111, 116, 111, 116, 121, 112, 101, 79, 102],
  [112, 114, 111, 112, 101, 114, 116, 121, 73, 115, 69, 110, 117, 109, 101, 114, 97, 98, 108, 101],
  [116, 111, 83, 116, 114, 105, 110, 103],
  [118, 97, 108, 117, 101, 79, 102],
  [95, 95, 112, 114, 111, 116, 111, 95, 95],
  [116, 111, 76, 111, 99, 97, 108, 101, 83, 116, 114, 105, 110, 103],
  [112, 114, 111, 116, 111, 116, 121, 112, 101],
].map((points) => String.fromCodePoint(...points))

/** Those, and whatever else the objects of this engine answer to, each with its place in the list for the title of a row. */
export const ANSWERED_BY_EVERY_OBJECT: ReadonlyArray<readonly [place: number, name: string]> = [...new Set([...KNOWN, ...Object.getOwnPropertyNames(Object.prototype)])].map(
  (name, place) => [place, name] as const,
)
