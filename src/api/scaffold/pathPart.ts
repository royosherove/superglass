/**
 * A person's words as ONE part of a path (docs/scaffold.md, "Names"): a shape's name as its file's or its
 * folder's name, a drawing's name as a folder's. It never gives an empty part, a dot, a separator or a name
 * that Windows keeps for a device.
 */

/** The longest part, in code points. */
const LONGEST = 60

/** What is no letter, mark or digit of any script. The marks stay: without them a name in Devanagari or Thai is cut at every vowel sign. */
const BETWEEN_WORDS = /[^\p{L}\p{M}\p{N}]+/gu

/** The names Windows keeps for its devices, whatever follows a dot after them. */
const DEVICE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/

const trimmed = (part: string): string => part.replace(/^-+|-+$/g, '')

/**
 * `text` in lower case and NFC, every run of anything else than letters, marks and digits made one "-", none at
 * either end, 60 code points at most. Nothing left: `fallback`. A device's name of Windows gets "-shape".
 */
export function pathPart(text: string, fallback: string): string {
  const words = trimmed(text.toLowerCase().normalize('NFC').replace(BETWEEN_WORDS, '-'))
  const part = trimmed([...words].slice(0, LONGEST).join('')) || fallback
  return DEVICE.test(part) ? `${part}-shape` : part
}
