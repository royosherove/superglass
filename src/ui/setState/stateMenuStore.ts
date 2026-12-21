import { create } from 'zustand'

/**
 * The open menu "Set state…", and nothing else: the menu is of the page, never of the drawing. It is about
 * whatever is selected while it is open; no document, Undo step or saved file holds any of this.
 */

/** Where the menu opens, in pixels of the window. */
interface StateMenuAt {
  x: number
  y: number
}

export const useStateMenu = create<{ menu: StateMenuAt | null }>(() => ({ menu: null }))

export function openStateMenu(menu: StateMenuAt): void {
  useStateMenu.setState({ menu })
}

export function closeStateMenu(): void {
  if (useStateMenu.getState().menu) useStateMenu.setState({ menu: null })
}
