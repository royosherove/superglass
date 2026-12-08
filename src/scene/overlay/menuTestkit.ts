import type { MenuActionItem, MenuItem } from '../../ui/kit'

/**
 * How the cases of the stage's context menu read a menu: its rows, one row by its words, its shape at a glance.
 * A shape's menu keeps most of its rows one level down, so a row is looked for through every level; where a row
 * stands is held by the cases that read an `outline`.
 */

/** The rows of one level: the lines between its groups and its headings are left out. */
export function actions(items: readonly MenuItem[]): MenuActionItem[] {
  return items.filter((item): item is MenuActionItem => item.type === undefined || item.type === 'item')
}

/** Every row of a menu, the rows under a row straight after it. */
export function everyRow(items: readonly MenuItem[]): MenuActionItem[] {
  return actions(items).flatMap((row) => [row, ...everyRow(row.submenu ?? [])])
}

/** The row with these words, at whichever level it stands; undefined where the menu has none. */
export function rowNamed(items: readonly MenuItem[], label: string): MenuActionItem | undefined {
  return everyRow(items).find((row) => row.label === label)
}

/** The same for a row that must be there. */
export function entry(items: readonly MenuItem[], label: string): MenuActionItem {
  const found = rowNamed(items, label)
  if (!found) throw new Error(`No menu entry "${label}"`)
  return found
}

/** The rows under the row with these words. */
export function rowsUnder(items: readonly MenuItem[], label: string): MenuItem[] {
  return entry(items, label).submenu ?? []
}

/** The words of one level in order, with '-' for a line between two groups: the shape of that level at a glance. */
export function outline(items: readonly MenuItem[]): string[] {
  return items.map((item) => (item.type === 'separator' ? '-' : item.label))
}

/** The words of every row of a menu, whichever level each stands at: what a menu has, wherever it has it. */
export function everyWord(items: readonly MenuItem[]): string[] {
  return everyRow(items).map((row) => row.label)
}

/** One level by what each row is (its id) and not by its words, with '-' for a line: for the app's own commands, whose words are theirs. */
export function idOutline(items: readonly MenuItem[]): string[] {
  return items.map((item) => (item.type === 'separator' ? '-' : item.type === 'label' ? item.label : item.id))
}

/** The id of every row that does something itself, whichever level it stands at: a row that only opens more is left out. */
export function leafIds(items: readonly MenuItem[]): string[] {
  return everyRow(items)
    .filter((row) => !row.submenu)
    .map((row) => row.id)
}
