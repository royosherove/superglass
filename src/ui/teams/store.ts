import { create } from 'zustand'

/**
 * The open menu "Set the team…", and nothing else: THE MENU IS THE PAGE'S, NEVER THE DRAWING'S. It is about
 * whatever is selected while it is open; no document, Undo step or saved file holds any of this.
 */

/** Where the menu opens, in pixels of the window. */
export interface TeamMenuAt {
  x: number
  y: number
}

export const useTeamMenu = create<{ menu: TeamMenuAt | null }>(() => ({ menu: null }))

export function openTeamMenu(menu: TeamMenuAt): void {
  useTeamMenu.setState({ menu })
}

export function closeTeamMenu(): void {
  if (useTeamMenu.getState().menu) useTeamMenu.setState({ menu: null })
}
