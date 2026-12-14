import { runCommand } from '../../commands/registry'
import type { MenuItem } from '../kit'
import type { MenuRow } from './menuModel'

export interface MenuItemOptions {
  /**
   * A greyed row says why its command cannot run, on a second, quieter line under its name (`MenuSpec.saysWhy`).
   * Rows greyed for one and the same reason one after another print it once, under the first of them: a family
   * of five that waits for a connector to be selected says so once in print, not five times. Each of the others
   * carries the reason as its `title`, which costs the menu no height: what the row says to a pointer that
   * rests on it, and to a screen reader.
   */
  reasons?: boolean
}

/**
 * How a greyed row carries the reason of its command: `description` prints it under the row's name, `title`
 * says it without a line of its own. A row has one of the two, never both.
 */
export type SaidReason = { description: string } | { title: string }

/**
 * The rule of the reasons for one list of rows, read by every list that says why its greyed rows rest: handed
 * the reason of each row in turn (undefined for a row that says none, and for a line between rows), it prints
 * a reason under the first row of a run and lets the rows after it carry it.
 */
export function saidReasons(): (reason: string | undefined) => SaidReason | undefined {
  /** The reason the greyed row just above gave, while the rows greyed for it follow one another. */
  let said: string | undefined
  return (reason) => {
    const says: SaidReason | undefined = reason === undefined ? undefined : reason !== said ? { description: reason } : { title: reason }
    said = reason
    return says
  }
}

/** A row's own second line (`CommandRow.detail`), under its name; a greyed row's reason is said in its place. */
function secondLine(row: { detail?: string }): { description?: string } {
  return row.detail ? { description: row.detail } : {}
}

/**
 * Rows from the menu model as items for the kit's menus.
 *
 * @param path prefix for the item ids. The kit wants ids unique within a menu, and a command may sit in a
 *   menu twice (once at the top level, once in a submenu), so ids come from the position, not the command.
 * @param run what choosing a command row does; the registry's `runCommand` unless a test says otherwise.
 */
export function toMenuItems(
  rows: MenuRow[],
  path: string,
  run: (id: string) => unknown = runCommand,
  options: MenuItemOptions = {},
): MenuItem[] {
  const say = saidReasons()
  return rows.map((row, index): MenuItem => {
    const id = `${path}/${index}`
    const says = say(row.type === 'command' && !row.enabled && (options.reasons || row.saysWhy || (row.reason !== undefined && row.saysOnly?.(row.reason))) ? row.reason : undefined)
    switch (row.type) {
      case 'separator':
        return { type: 'separator' }
      case 'note':
        return { id, label: row.title, ...secondLine(row), disabled: true }
      case 'submenu':
        // A submenu that says why does so in a menu that does not, and all the way down.
        return { id, label: row.title, submenu: toMenuItems(row.rows, id, run, row.saysWhy ? { ...options, reasons: true } : options) }
      case 'command':
        return {
          id,
          label: row.title,
          command: row.id,
          ...secondLine(row),
          ...says,
          shortcut: row.chord,
          checked: row.checked,
          disabled: !row.enabled,
          onSelect: () => void run(row.id),
        }
    }
  })
}
