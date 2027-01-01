/**
 * Words of a name that are typed as one: "flourmill" for "Flour mill". The one reader of them, for the list of commands (src/commands/fuzzy.ts), the
 * Library (src/ui/rail/library.ts) and what is found on a drawing (./find.ts). And words that are typed with hyphens between them: "flour-mill"
 * (`readingsOf`), for the list and the drawing; the Library cuts what is typed at every mark. Pure, no state.
 */

/** Hyphens at the start or the end of what was typed, with a letter, a digit or an apostrophe beside them: not the "-" of "- oven" or "->". */
const OUTER_HYPHENS = /^-+(?=[\p{L}\p{N}'’])|(?<=[\p{L}\p{N}'’])-+$/gu
/** Hyphens between two of these. */
const INNER_HYPHENS = /(?<=[\p{L}\p{N}'’])-+(?=[\p{L}\p{N}'’])/gu

/**
 * How what was typed is read, the first reading first. A hyphen at its start or its end is passed over: "flour-" is "flour", on the way to more. Then as it is
 * written, for a name may be written with a hyphen itself ("on-call"). And where it holds a hyphen between two letters, once more with each as a break between
 * words: "flour mill" for "flour-mill". A slash and a dot stay, for names, paths and addresses hold them.
 */
export function readingsOf(typed: string): readonly [asWritten: string, apart?: string] {
  const trimmed = typed.trim()
  const inner = trimmed.replace(OUTER_HYPHENS, '')
  const asWritten = inner === trimmed ? typed : inner
  const apart = hyphensApart(asWritten)
  return apart === asWritten ? [asWritten] : [asWritten, apart]
}

/** A text with each hyphen between two letters as a blank. */
export const hyphensApart = (text: string): string => text.replace(INNER_HYPHENS, ' ')

export function isWordChar(ch: string): boolean {
  return /[\p{L}\p{N}]/u.test(ch)
}

/** True when a word starts at `index`: at the very start, after a separator, or at a camelCase hump. */
export function startsWord(text: string, index: number): boolean {
  if (index === 0) return true
  const before = text[index - 1]
  const at = text[index]
  if (!isWordChar(before)) return isWordChar(at)
  return before === before.toLowerCase() && at !== at.toLowerCase() && before !== before.toUpperCase()
}

/** True when the matched characters sit next to each other. */
export function isRun(positions: readonly number[]): boolean {
  return positions.length === 0 || positions[positions.length - 1] - positions[0] === positions.length - 1
}

/** What a name is written with between two words, and a person who types them as one leaves out. */
const BETWEEN_WORDS = /[\s\-/.]/
/** Fewer letters than these begin too many pairs of words to mean one of them, where few names are read: in the Library and on a drawing. */
const FEWEST_LETTERS_JOINED = 4

/** Where the letters of `word` stand in `text` from `start` on, when only what stands between two words is passed over; null when any other letter would be. */
function joinedFrom(word: string, text: string, start: number): number[] | null {
  const positions: number[] = []
  let at = start
  for (let i = 0; i < word.length; i++) {
    while (at < text.length && text[at] !== word[i] && BETWEEN_WORDS.test(text[at])) at++
    if (text[at] !== word[i]) return null
    positions.push(at++)
  }
  return positions
}

/**
 * Where the letters of `word` stand in `text` when they are two or more words of it typed as one, from the start of the first of them; null when they are not.
 * @param word what was typed, folded as `text` is
 * @param fewest how many letters it takes: a reader of many names asks for more
 * @param written the text as it is written, letter for letter as long as `text`: its capitals say where a word begins inside another ("roundedBox")
 */
export function typedAsOne(word: string, text: string, written: string = text, fewest: number = FEWEST_LETTERS_JOINED): number[] | null {
  if (word.length < fewest) return null
  for (let at = text.indexOf(word[0]); at >= 0; at = text.indexOf(word[0], at + 1)) {
    const positions = startsWord(written, at) ? joinedFrom(word, text, at) : null
    if (positions && !isRun(positions)) return positions
  }
  return null
}
