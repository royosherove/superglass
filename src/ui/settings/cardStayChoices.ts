import { useSyncExternalStore } from 'react'
import { browserKey, declaredKey, removeItem, savedFields, saveJson } from '../../store/browserMemory'
import { readStay, stayMs, USUAL_STAY } from '../whatIs/staysFor'
import type { CardStay } from '../whatIs/staysFor'

/**
 * A person's own choice of how long a shape's card stays (src/ui/whatIs/staysFor.ts), as this browser keeps it:
 * one object under one key. It is theirs and not the drawing's: nothing of it is saved in a drawing.
 */

const KEY = browserKey('card')

let inUse: CardStay | null = null
/** Who goes by the choice: told whenever Settings, its one writer, changes it. */
const readers = new Set<() => void>()

/** The choice in use: the ONE reader for the card's hand and Settings. The browser's memory is read once. */
export function cardStay(): CardStay {
  inUse ??= readStay(savedFields(KEY))
  return inUse
}

/** How long the card stays by the choice in use, in milliseconds: null where no clock takes it away. */
export function cardStaysMs(): number | null {
  return stayMs(cardStay())
}

/** Tells a reader of the choice whenever it changes; the answer ends the telling. */
export function onCardStayChange(reader: () => void): () => void {
  readers.add(reader)
  return () => readers.delete(reader)
}

/** The choice in use, for a component that draws by it: drawn again when the choice changes. */
export function useCardStay(): CardStay {
  return useSyncExternalStore(onCardStayChange, cardStay)
}

/** Whoever goes by the choice hears that it changed. */
function tell(): void {
  for (const reader of [...readers]) reader()
}

// A second window of this browser follows a choice made in the first: the browser tells every other window which
// key changed (none when all it kept was cleared), never the window that wrote. What is kept is read anew.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', ({ key }) => {
    if (declaredKey(key) !== KEY && key !== null) return
    inUse = null
    tell()
  })
}

/** The choice from now on, at once: kept while it is not the usual, nothing kept once it is, and whoever goes by it is told. */
export function chooseCardStay(stay: CardStay): void {
  if (stay === cardStay()) return
  inUse = stay
  if (stay === USUAL_STAY) removeItem(KEY)
  else saveJson(KEY, { staysFor: stay })
  tell()
}

/** Back to the usual: nothing is kept in this browser any more. */
export function resetCardStay(): void {
  chooseCardStay(USUAL_STAY)
}
