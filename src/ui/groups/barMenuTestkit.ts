import { doc } from '../../commands/defs/testkit'
import { toMenuItems } from '../chrome/menuItems'
import { registryLookup, resolveMenu } from '../chrome/menuModel'
import { MENUS } from '../chrome/menuSpec'
import type { MenuActionItem, MenuItem } from '../kit'

/** A menu of the bar as the app makes it now, from the commands that are registered: its items in their order. */
export function barMenu(id: string): MenuItem[] {
  const spec = MENUS.find((menu) => menu.id === id)!
  return toMenuItems(resolveMenu(spec.entries, { lookup: registryLookup, doc: doc(), viewMode: '2d' }), id)
}

/** Every row of a menu that is no line and no heading, those of its submenus after the row that opens them. */
export function rowsOf(items: readonly MenuItem[]): MenuActionItem[] {
  return items.flatMap((item) => (item.type === 'separator' || item.type === 'label' ? [] : [item, ...rowsOf(item.submenu ?? [])]))
}

/** The row of a command in a menu of the bar, at its first level or in a submenu. */
export function rowOfCommand(menu: string, command: string): MenuActionItem | undefined {
  return rowsOf(barMenu(menu)).find((row) => row.command === command)
}
