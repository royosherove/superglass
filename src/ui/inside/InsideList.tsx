import { useEffect } from 'react'
import { ContextMenu } from '../kit'
import type { ContextMenuProps } from '../kit'

/** What opened a list: a pointer (no row is lit, as in every menu at a point) or a key (the first row is lit, so Enter goes). */
export type OpenedBy = 'pointer' | 'keys'

/**
 * The kit lights no row of a menu that opens at a point; a list that a key opened is walked by keys, so its
 * first row is lit as the key ArrowDown lights it: the menu has the keyboard by then, and is sent that key
 * (as ../putIn/PutInMenu.tsx and ../suggest/OffersMenu.tsx do).
 */
function lightFirstRow(): void {
  const menu = document.activeElement
  if (menu?.getAttribute('role') === 'menu') menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true, cancelable: true }))
}

/** A list about the open diagram at a point of the window: the kit's menu, standing on its first row where keys opened it. */
export function InsideList({ by, ...menu }: ContextMenuProps & { by: OpenedBy }) {
  const open = menu.position !== null
  useEffect(() => {
    if (open && by === 'keys') lightFirstRow()
  }, [open, by])
  return <ContextMenu {...menu} />
}
