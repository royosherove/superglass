/**
 * The font of a deck of slides. A deck is written with the name of its font as it is given, in every run of text
 * and in its theme, so a name is taken only where a slide can read nothing in it but a name.
 */

/** The font of a deck that names none: it comes with Office and with macOS, and the slides are laid out for its widths. */
export const DECK_FONT = 'Arial Narrow'

/** The most letters that a font name has. */
export const FONT_NAME_AT_MOST = 64

/** A font name, first letter to last: none of these letters is written another way in a slide. */
const FONT_NAME = /^[A-Za-z0-9][A-Za-z0-9 ._-]*$/

/** What a font name holds, in the words of whoever refuses a value that is none. */
export const FONT_NAME_HOLDS = `the letters A to Z, digits, blanks, hyphens, underscores and full stops, a letter or a digit first, ${FONT_NAME_AT_MOST} at the most`

/** A text without the plain blanks at its two ends: in one walk, however long it is. */
function withoutBlanksAtItsEnds(text: string): string {
  let from = 0
  let to = text.length
  while (from < to && text[from] === ' ') from++
  while (to > from && text[to - 1] === ' ') to--
  return text.slice(from, to)
}

/** The font name that a value is, without the blanks at its ends, or null where it is none. */
export function fontName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const name = withoutBlanksAtItsEnds(value)
  return name.length <= FONT_NAME_AT_MOST && FONT_NAME.test(name) ? name : null
}

/** The font that a deck is set in: the one that was asked for where it is a font name, else that of the brand that the drawing wears, else the usual one. */
export function deckFont(asked: unknown, brand?: { font?: { name: string } }): string {
  return fontName(asked) ?? fontName(brand?.font?.name) ?? DECK_FONT
}
