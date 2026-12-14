import { useSyncExternalStore } from 'react'

/**
 * Whether the Library of the rail stands open, and the installed pack that it opens on. Kept outside the Library,
 * so that the card of a new pack opens it as a click on its button does.
 */

let open = false
/** The folder of the installed pack whose section the Library shows as it opens; null for an opening by its button. Forgotten when the Library closes. */
let at: string | null = null
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const libraryOpen = (): boolean => open

export function setLibraryOpen(next: boolean): void {
  if (!next) at = null
  if (open === next) return
  open = next
  for (const listener of listeners) listener()
}

/**
 * Opens the Library on the section of the installed pack in `folder`, once whatever asked for it is out of the
 * way. A Library that stands open is closed first, so that it opens anew, there.
 */
export function openLibraryAt(folder: string): void {
  setLibraryOpen(false)
  at = folder
  globalThis.setTimeout(() => setLibraryOpen(true), 0)
}

/** The folder of the pack that the opening that is under way shows; null where the Library was opened by its button. */
export const libraryOpensAt = (): string | null => at

/** True while the Library is open; re-renders the caller when that changes. */
export function useLibraryOpen(): boolean {
  return useSyncExternalStore(subscribe, libraryOpen, libraryOpen)
}
