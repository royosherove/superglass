import type { Color, ShapeKind } from '../../model/types'

/** One thing that can be picked from a rail flyout and dropped on the stage. */
export interface PickEntry {
  id: string
  name: string
  hint: string
  kind: ShapeKind
  /** Colour of the icon, as the dropped shape will look. Leave out for a line icon. */
  fill?: Color
  /** Id of the built-in artwork the dropped shape will be made of ("<theme>/<concept id>"): shown instead of the icon. */
  art?: string
  /** Registry chord of the hotkey that arms this entry, shown at the end of the row. */
  chord?: string
  /** True for an entry that is listed and cannot be chosen: its row says so to a screen reader (`aria-disabled`). */
  disabled?: boolean
  /** The parts of the name that were typed, where the entry was found by typing: each from a letter up to, not including, another. */
  typed?: ReadonlyArray<readonly [from: number, to: number]>
}

/** How a pick list lays out its entries: one to a line with its hint, or as tiles (a picture with the name under it). */
export type PickLayout = 'list' | 'grid'

export interface PickSection {
  /** Heading above the rows; leave out for a list without groups. */
  title?: string
  /** What tells the section from another of the same heading; leave out where the heading does. */
  key?: string
  /** What the section is, told to a pointer at rest on the words of its heading; leave out for a section that says nothing of itself. */
  about?: string
  /** What the button of the heading is called for a screen reader; leave out for "About" and the heading. */
  buttonName?: string
  /** Each row with its position in the flat list: the arrow keys walk the flat order. */
  rows: Array<{ entry: PickEntry; index: number }>
  /** One line under the rows, for what the section holds and does not show. */
  more?: string
}

/** DOM id of a row, for `aria-activedescendant` on whatever owns the keyboard. */
export function pickRowId(listId: string, index: number): string {
  return `${listId}-${index}`
}

/**
 * Between an entry's name and what it is for, where the two are said as one run of text (the line under the
 * tiles): a place the line may break that takes no room itself (a zero-width space), so the gap between
 * them is the name's margin alone.
 */
export const BREAK = '\u200b'
