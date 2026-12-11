import { OBEYED } from './fields'

/**
 * A half of a pair that stands alone: it is no character. Two such halves, parted by a character that is left
 * out, would join into one that nobody sees, so a lone half goes first.
 */
const LONE_HALF = /\p{Cs}/gu

/**
 * A selector chooses how the character before it is drawn and draws nothing itself. Right behind a pictograph
 * it chooses the emoji's coloured form, and one stays there; everywhere else it goes.
 */
const SELECTORS = /(?<!\p{Extended_Pictographic})\p{Variation_Selector}+/gu

/** A letter, a digit, a sign or a punctuation mark of any script. */
const SEEN = /[\p{L}\p{N}\p{S}\p{P}]/u

/**
 * `text` without its invisible characters: a half of a pair that stands alone, the app's list of them (`OBEYED`)
 * and every variation selector but the one that draws an emoji in colour.
 * For a name on a disk, where an escape cannot stand in for the character.
 */
export function withoutUnseen(text: string): string {
  return text.replace(LONE_HALF, '').replace(OBEYED, '').replace(SELECTORS, '')
}

/** Whether a person sees nothing in `text`: an accent, a vowel sign or a joiner with no letter is no name. */
export function showsNothing(text: string): boolean {
  return !SEEN.test(text)
}
