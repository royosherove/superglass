import { everyItem, findItems } from '../../find/find'
import type { Found } from '../../find/find'
import type { Index } from '../../find/items'
import { afterName, rowSays } from '../../find/words'
import { sameName } from '../../model/shapeFilter'
import type { ID } from '../../model/types'
import type { PickEntry, PickSection } from '../rail/pick'
import { NOT_TO_CHOOSE } from './words'
import type { Barred } from './words'

/**
 * The list of a dialog that finds a shape of the open diagram: what it lists, what each row says, and what
 * typing makes of the list. THE FINDER IS THE APP'S ONE (src/find): the list of commands finds the same shapes
 * by the same typing, and their rows say the same words. Pure: which shapes are listed, which of them cannot be
 * chosen and what is said of one that can, is the caller's to say (./asks.ts).
 */

/** How many rows the dialog draws at the most: above every example, and what a list can still be walked through. */
export const ITEMS_IN_DIALOG = 200

/** What a dialog lists. */
export interface Listing {
  /** The shapes that could be meant, in the order a person reads them. */
  index: Index
  /** Those of them that cannot be chosen, each with why: listed last, greyed. */
  barred: ReadonlyMap<ID, Barred>
  /** What a row says of a shape that is out of hand and listed all the same ("On a locked layer"). */
  reasons: ReadonlyMap<ID, string>
}

/**
 * One shape that is listed: a row of the list. `disabled` (the rail's own field) is true where it cannot be
 * chosen: its row is greyed and says why.
 */
export interface ConnectChoice extends PickEntry {
  /** Why it cannot be chosen, where it cannot. */
  barred?: Barred
}

/** The row of a found shape: its name with the typed part, then what it is and where; why it cannot be chosen, where it cannot. */
function choiceOf(found: Found, { barred, reasons }: Listing): ConnectChoice {
  const { id, node } = found.item
  const bar = barred.get(id)
  const reason = reasons.get(id)
  const says = rowSays(found, reason)
  // A row that cannot be chosen says why in the place of what the shape is, unless its reason is part of what it says.
  const hint = bar && reason === undefined ? bar.row : afterName(says)
  return { id, name: says.name, hint, kind: node.kind, fill: node.style.fill, art: node.art, typed: says.runs, ...(bar ? { disabled: true, barred: bar } : {}) }
}

export interface ChoiceList {
  /** The rows as they are listed: those that can be chosen, the best match first, then those that cannot. */
  rows: ConnectChoice[]
  /** How many of the rows can be chosen: they come first, and the keys walk these alone. */
  free: number
  /** How many more were found than are listed. */
  more: number
  /** The same rows as the list draws them: those that cannot be chosen under their own heading. */
  sections: PickSection[]
  /** The row Enter chooses until a key or the pointer says otherwise: the first that can be chosen; -1 when none is. */
  best: number
  /**
   * The shape whose very name was typed though it cannot be chosen, where no shape that can be has that name.
   * Nothing is the best match then: Enter must not take a shape whose name merely holds the word.
   */
  taken: ConnectChoice | null
}

/** What the list shows for what was typed: every shape before anything is, then what the finder finds. */
export function choiceList(listing: Listing, query: string): ChoiceList {
  const options = { limit: ITEMS_IN_DIALOG, away: (id: ID) => listing.barred.has(id) }
  const { rows: found, total } = query.trim() === '' ? everyItem(listing.index, options) : findItems(listing.index, query, options)
  const rows = found.map((one) => choiceOf(one, listing))
  const free = rows.filter((choice) => !choice.disabled).length
  const numbered = rows.map((entry, index) => ({ entry, index }))
  const sections: PickSection[] = [{ rows: numbered.slice(0, free) }, { title: NOT_TO_CHOOSE, rows: numbered.slice(free) }]
  const named = rows.filter((choice) => sameName(choice.name, query))
  const taken = named.length > 0 && named.every((choice) => choice.disabled) ? named[0] : null
  return { rows, free, more: total - rows.length, sections: sections.filter((section) => section.rows.length > 0), best: free > 0 && !taken ? 0 : -1, taken }
}
