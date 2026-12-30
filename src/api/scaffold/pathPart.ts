import { withoutUnseen } from '../unseen'

/**
 * A person's words as ONE part of a path (docs/scaffold.md, "Names"): a shape's name as its file's or its
 * folder's name, a drawing's name as a folder's. It never gives an empty part, a dot, a separator or a name
 * that Windows keeps for a device, and it keeps no character of `text` that nobody sees.
 */

/** The longest part, in code points. */
export const LONGEST_PATH_PART = 60

/** What is no letter, mark or digit of any script. The marks stay: without them a name in Devanagari or Thai is cut at every vowel sign. */
const BETWEEN_WORDS = /[^\p{L}\p{M}\p{N}]+/gu

/** A letter or a digit of any script. A part without one, an accent or a vowel sign alone, shows as nothing or as a smudge. */
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u

/** The names Windows keeps for its devices, whatever follows a dot after them. */
const DEVICE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/

/** A selector that `withoutUnseen` leaves behind a pictograph: the pictograph becomes a "-" here, and the selector would stay as a mark. */
const SELECTORS = /\p{Variation_Selector}+/gu

const trimmed = (part: string): string => part.replace(/^-+|-+$/g, '')

/**
 * `text` without the characters that nobody sees (`withoutUnseen`): a blank filler counts as a letter and a
 * selector as a mark, so a folder would be named by them. Then in
 * lower case and NFC, every run of anything else than letters, marks and digits made one "-", none at either
 * end, 60 code points at most. No letter and no digit left: `fallback`. A device's name of Windows gets "-shape".
 */
export function pathPart(text: string, fallback: string): string {
  const words = trimmed(withoutUnseen(text).replace(SELECTORS, '').toLowerCase().normalize('NFC').replace(BETWEEN_WORDS, '-'))
  const cut = trimmed([...words].slice(0, LONGEST_PATH_PART).join(''))
  const part = LETTER_OR_DIGIT.test(cut) ? cut : fallback
  return DEVICE.test(part) ? `${part}-shape` : part
}
