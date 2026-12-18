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

/**
 * What the row says that hands what was typed to another list, in a dialog that has one: the row stands under
 * every shape and names none.
 */
export type HandsOn = Pick<PickEntry, 'name' | 'hint'>

/** That row's id: no shape's (the ids that the app makes hold no space). */
export const HANDS_ON = 'hands on'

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
  /**
   * The rows in the order the keys count them: the shapes that can be chosen, the best match first, then the row
   * that hands on, where there is one, then the shapes that cannot be chosen.
   */
  rows: ConnectChoice[]
  /** How many of the rows are shapes that can be chosen: they come first. */
  free: number
  /** Where the row that hands on stands among `rows`; -1 in a list that has none. */
  handsOn: number
  /** How many rows the keys walk: the shapes that can be chosen, then the row that hands on. */
  walked: number
  /** True where what was typed finds no shape, one that cannot be chosen neither. */
  none: boolean
  /** How many more were found than are listed. */
  more: number
  /** The same rows as the list draws them: those that cannot be chosen under their own heading, the row that hands on last. */
  sections: PickSection[]
  /**
   * The row Enter chooses until a key or the pointer says otherwise: the first shape that can be chosen; the row
   * that hands on where no shape is found at all; -1 otherwise.
   */
  best: number
  /**
   * The shape whose very name was typed though it cannot be chosen, where no shape that can be has that name.
   * Nothing is the best match then: Enter must not take a shape whose name merely holds the word.
   */
  taken: ConnectChoice | null
}

/**
 * What the list shows for what was typed: every shape before anything is, then what the finder finds.
 * @param handsOn what the row says that hands what was typed to another list, in a dialog that has one
 */
export function choiceList(listing: Listing, query: string, handsOn?: HandsOn): ChoiceList {
  const options = { limit: ITEMS_IN_DIALOG, away: (id: ID) => listing.barred.has(id) }
  const { rows: found, total } = query.trim() === '' ? everyItem(listing.index, options) : findItems(listing.index, query, options)
  const shapes = found.map((one) => choiceOf(one, listing))
  const free = shapes.filter((choice) => !choice.disabled).length
  // A line icon, as of a shape that is not made yet.
  const last: ConnectChoice[] = handsOn ? [{ id: HANDS_ON, ...handsOn, kind: 'roundedBox' }] : []
  const rows = [...shapes.slice(0, free), ...last, ...shapes.slice(free)]
  const walked = free + last.length
  const numbered = rows.map((entry, index) => ({ entry, index }))
  const sections: PickSection[] = [{ rows: numbered.slice(0, free) }, { title: NOT_TO_CHOOSE, rows: numbered.slice(walked) }, { key: HANDS_ON, rows: numbered.slice(free, walked) }]
  const named = shapes.filter((choice) => sameName(choice.name, query))
  const taken = named.length > 0 && named.every((choice) => choice.disabled) ? named[0] : null
  const none = shapes.length === 0
  return {
    rows,
    free,
    handsOn: handsOn ? free : -1,
    walked,
    none,
    more: total - shapes.length,
    sections: sections.filter((section) => section.rows.length > 0),
    best: (free > 0 && !taken) || (none && handsOn) ? 0 : -1,
    taken,
  }
}
