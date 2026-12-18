/**
 * The letters of a text as a person sees them: an emoji of several parts, a flag of two letters and a letter with
 * an accent laid on it are each one letter, though each is several characters. A leaf that imports nothing, so
 * that whatever cuts or wraps a text by its letters asks them here.
 */

/** The engine's own segmenter of letters, where the engine has one. */
const SEGMENTER = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : undefined

/**
 * The letters of `text` from its first on, one at a time: whoever needs only the first few asks for no more.
 * Where the engine has no segmenter of letters they are the text's whole characters: a pair of units is never
 * halved, and a letter of several characters is then several.
 */
export function* lettersOf(text: string): Generator<string, void, undefined> {
  if (SEGMENTER === undefined) yield* text
  else for (const { segment } of SEGMENTER.segment(text)) yield segment
}

/** The widest that a digit, any other character of ASCII and any other character are drawn, in thousandths of the size of the letters. */
const WIDEST = { digit: 620, ascii: 810, other: 1000 }

/**
 * How wide a letter is drawn at the most, in thousandths of the size of the letters: the sum of its characters,
 * each by its sort (`WIDEST`). No font that the app writes words in draws a character wider, so a line that is
 * cut by this count before it can be measured fits where it is drawn.
 */
export function widestOf(letter: string): number {
  let widest = 0
  for (const character of letter) {
    const code = character.codePointAt(0)!
    widest += code >= 0x30 && code <= 0x39 ? WIDEST.digit : code < 0x80 ? WIDEST.ascii : WIDEST.other
  }
  return widest
}
