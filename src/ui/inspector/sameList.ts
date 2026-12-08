import { useState } from 'react'
import type { ID } from '../../model/types'

/** Whether two lists name the same things in the same order. */
function sameList(a: readonly ID[], b: readonly ID[]): boolean {
  return a === b || (a.length === b.length && a.every((id, i) => id === b[i]))
}

/**
 * The list it was given first, for as long as the lists it is given name the same things. The panel and the
 * selection toolbar list the selected ids anew whenever the document changes; the Build view's parts get one
 * array for each selection, so they can tell another selection from an edit by the array alone.
 */
export function useSameList(ids: readonly ID[]): readonly ID[] {
  const [held, setHeld] = useState(ids)
  if (sameList(held, ids)) return held
  // Another selection. Noted while rendering, as React allows for what follows from the props alone.
  setHeld(ids)
  return ids
}
