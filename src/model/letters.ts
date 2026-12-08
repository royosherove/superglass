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
