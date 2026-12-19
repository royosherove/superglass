import { create } from 'zustand'

/**
 * Whether the side in hand is pulled to where the sheet would be one that a file cannot say: the side then
 * waits where it is, and the status bar says why (ui/chrome/hints.ts). The drag says it at each move of its
 * pointer and takes it back when it ends (./sideDrag.ts). A way of looking for the length of a drag: no part of
 * the drawing or of a file.
 */
export const useSideBeyond = create<{ beyond: boolean }>(() => ({ beyond: false }))

/** The side in hand is, or is no longer, pulled further than a file can say. */
export function sideIsBeyond(beyond: boolean): void {
  if (useSideBeyond.getState().beyond !== beyond) useSideBeyond.setState({ beyond })
}
