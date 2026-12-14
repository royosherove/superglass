import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { useKeeping } from '../../persistence/status'
import { browserKey, readItem, removeItem, saveText } from '../../store/browserMemory'

/**
 * Whether the list of colours above the data flow's bar is whole: a line for everything that flows, where it
 * would otherwise name six and count the rest (sim/flowLines.ts). It is a person's own choice and no drawing's:
 * this browser keeps it under one key, for every drawing, until the person folds the list again. A folded list
 * keeps nothing. Where the browser keeps nothing at all, the choice holds for this visit of the page.
 */

const KEY = browserKey('flowList')
const WHOLE = 'whole'

const kept = (): boolean => readItem(KEY) === WHOLE

const list = createStore<{ whole: boolean }>()(() => ({ whole: kept() }))

/** `listWhole` for a component: drawn again when the choice changes. */
export function useListWhole(): boolean {
  return useStore(list, (state) => state.whole)
}

/** A person's choice: kept in this browser while the list is whole, then in use. */
export function keepListWhole(whole: boolean): void {
  if (whole) saveText(KEY, WHOLE)
  else removeItem(KEY)
  list.setState({ whole })
}

// A practice session begins as in a browser that remembers nothing (src/persistence/practice.ts). The choice was
// read before one could begin, so it is read again as one begins, from what the session answers; nothing is written.
useKeeping.subscribe((keeping, before) => {
  if (keeping.browserCopy !== 'practice' || before.browserCopy === 'practice') return
  list.setState({ whole: kept() })
})
