/**
 * What the readers of typed text share (docs/design/ai-factory-spec.md, 8.4): how a text is tidied, how a number
 * is read as people write one, and how a value is held to what a file may hold. `parse.ts` reads a time, a sum
 * of money and a share with these, and Build's reader of a whole number (`src/factory/build/words.ts`) imports
 * them from this file, so that "1,250" and "1,5" are read one way in every row. Not exported by `index.ts`:
 * they are the readers' tools, not words. Pure: no React, no stores.
 */

/** Lower case, one space between words, none at the ends. What is not a text is the empty text. */
export function clean(text: string): string {
  return typeof text === 'string' ? text.toLowerCase().replace(/\s+/g, ' ').trim() : ''
}

/** A number as it is written, without its sign: digits with a point or commas among them. For a `RegExp`. */
export const DIGITS = String.raw`\d[\d.,]*|\.\d+`

/**
 * A number as people write one: "12", "1.5", ".5", "1,250" (a thousand and more), "1,5" (a comma for the
 * point). Null for anything else.
 */
export function readNumber(text: string): number | null {
  let plain: string
  if (/^(\d+\.?\d*|\.\d+)$/.test(text)) plain = text
  else if (/^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(text)) plain = text.replace(/,/g, '')
  else if (/^\d+,\d+$/.test(text)) plain = text.replace(',', '.')
  else return null
  const value = Number(plain)
  return Number.isFinite(value) ? value : null
}

/** Held to what a file may hold, and without the dust a sum of fractions leaves behind. */
export function held(value: number, max: number, places: number): number {
  const scale = 10 ** places
  return Math.min(max, Math.max(0, Math.round(value * scale) / scale))
}
