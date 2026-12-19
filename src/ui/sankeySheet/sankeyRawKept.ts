import { SANKEY_TABLE_LIMITS } from '../../model/sankeyTable'

/**
 * THE TEXT THAT A PERSON TYPED INTO THE RAW TABLE OF A SANKEY AND DID NOT APPLY, held while the page stands:
 * the switch back to the rows, another tab of the options and closing them lose none of it. It is in no file
 * and in no storage of the browser. A text past the longest table is not held: it reads as no table. A text
 * that does not read goes with the options, which ask before they close over it (./SankeyRawView.tsx).
 *
 * A text is held with the table of the Sankey that it was typed over, and is shown over that table alone: a
 * drawing of the same id whose Sankey reads otherwise (a copy of the file, an earlier save of it), and the
 * Sankey itself once its rows have changed, show their own table.
 */

/** How many Sankeys have their typed text held: the one typed in longest ago goes first. */
const SANKEYS_HELD = 8

/** A text that a person typed, and the text of the Sankey as it stood under it. */
interface Typed {
  text: string
  over: string
}

const held = new Map<string, Typed>()

/** What names a Sankey among the drawings of the page: the id of its drawing and its own. */
export const rawKeyOf = (drawing: string, sankey: string): string => `${drawing} ${sankey}`

/** The text typed for a Sankey and not applied, if one is held that was typed over this text of the Sankey. */
export function rawKept(key: string, over: string): string | undefined {
  const typed = held.get(key)
  return typed?.over === over ? typed.text : undefined
}

/** Holds the text typed for a Sankey; forgets it where there is none: it was applied, or given up. */
export function keepRaw(key: string, typed: Typed | undefined): void {
  held.delete(key)
  if (typed === undefined || typed.text.length > SANKEY_TABLE_LIMITS.characters) return
  held.set(key, typed)
  const oldest = held.keys().next()
  if (held.size > SANKEYS_HELD && !oldest.done) held.delete(oldest.value)
}
