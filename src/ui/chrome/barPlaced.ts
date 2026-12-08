/**
 * The bar over a selection says here that it has been placed anew, and what must never lie on it hears so.
 *
 * The bar's place is written straight to the page, with no word to React, in the pass that follows the scene
 * (ui/inspector/useFollowSelection.ts). The messages of the app keep clear of the bar (Toasts.tsx), and of
 * themselves they look at the page only when they are drawn and four times a second: a bar that moved between
 * two looks had a message on its controls until the next one. Told here, they look in the pass that moved the
 * bar, before the page is drawn again.
 */

const listeners = new Set<() => void>()

/** The follower has written the bar a place. */
export function barPlacedAnew(): void {
  for (const listener of [...listeners]) listener()
}

/** Calls `listener` each time the bar is placed anew. Returns a function that stops listening. */
export function onBarPlacedAnew(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
