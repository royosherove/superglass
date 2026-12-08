import { create } from 'zustand'

/**
 * The open menu of "Put in…", and nothing else: THE MENU IS THE PAGE'S, NEVER THE DRAWING'S. It is about
 * whatever is selected while it is open; no document, Undo step or saved file holds any of this.
 */

/** Where the menu opens, in pixels of the window. */
export interface PutInMenuAt {
  x: number
  y: number
}

export const usePutIn = create<{ menu: PutInMenuAt | null }>(() => ({ menu: null }))

export function openPutInMenu(menu: PutInMenuAt): void {
  usePutIn.setState({ menu })
}

export function closePutInMenu(): void {
  if (usePutIn.getState().menu) usePutIn.setState({ menu: null })
}
