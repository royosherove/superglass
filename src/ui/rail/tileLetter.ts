/**
 * The size of the letters of a tile's name. A tile is narrow and no wider at a larger text of the interface, so
 * one word of a name may be wider than its tile, and the page would break it in two. The letters of that name
 * get smaller instead, until its widest word has the tile's room, and never smaller than the usual text's.
 */

/** What a line keeps together: a run of letters with the hyphens that end it. The page may break after those. */
const KEPT_TOGETHER = /[^\s\-\u2010]+[-\u2010]*/g

/** Half a px: the step the letters get smaller by. */
const STEP = 0.5

/**
 * How wide a text is drawn, in px, with letters of a size in px. Asked size by size: the page sets small letters
 * on whole px where it likes, so a width at one size does not say the width at another.
 */
export type WidthOfLetters = (text: string, letter: number) => number

/**
 * The letters of `name` in px on a tile whose line has `room` px: `letter`, what the text of the interface gives
 * it, or less where a word needs it, down to `least`. A word that is wider even then is left to the page.
 */
export function tileLetter(name: string, room: number, letter: number, least: number, widthOf: WidthOfLetters): number {
  const words = name.match(KEPT_TOGETHER) ?? []
  let fitted = letter
  while (fitted > least && words.some((word) => widthOf(word, fitted) > room)) fitted = Math.max(least, fitted - STEP)
  return fitted
}
