/**
 * What the panel of the Export window holds of the block that shows a diagram in a page of a person's own. What
 * is said of a block (its three texts, or why there is none, and the lines that hold) is said in one place for
 * whoever hands a block out, src/embed/block/blockSaid.ts, and is handed on here; what the field of the panel
 * draws of it is this file's own. The words that stand always are embedWords.ts.
 */

export { embedSaid, HEAVY_FROM } from '../../../embed/block/blockSaid'
export type { EmbedMade, EmbedRefused } from '../../../embed/block/blockSaid'

/**
 * The most letters of the div that the field draws. A block may be megabytes, and a text of that length laid
 * out as wrapped lines holds the window still; 4,000 letters are some forty lines of the field, enough to know
 * the block by its first and its last lines.
 */
export const FIELD_SHOWS = 4000

/** What a field draws of a div: all of it, or its head and its foot with one line between that says what is not drawn. */
export type FieldShown = { whole: string } | { head: string; between: string; foot: string }

export function fieldOf(div: string): FieldShown {
  if (div.length <= FIELD_SHOWS) return { whole: div }
  const half = FIELD_SHOWS / 2
  const left = div.length - FIELD_SHOWS
  const letters = left === 1 ? '1 letter in the middle is' : `${left.toLocaleString('en-US')} letters in the middle are`
  return { head: div.slice(0, half), between: `${letters} not shown here. The button copies all of it.`, foot: div.slice(div.length - half) }
}
