import { useSyncExternalStore } from 'react'
import { browserKey, declaredKey, removeItem, savedFields, saveJson } from '../../store/browserMemory'

/**
 * A person's own choice of where a shape's card appears (src/ui/whatIs), as this browser keeps it: one object
 * under one key. It is theirs and not the drawing's: nothing of it is saved in a drawing.
 */

const KEY = browserKey('cardAppears')

/** Where a card appears: in the corner of the stage nearest to its shape, or beside the shape. */
export type CardAppears = 'corner' | 'beside'

/** What the app opens with. */
export const USUAL_APPEARS: CardAppears = 'corner'

/** The two places as Settings offers them, and a place on the part's closed line where its label is too long for it. */
export const CARD_APPEARS: Array<{ value: CardAppears; label: string; onLine?: string }> = [
  { value: 'corner', label: 'In the nearest corner', onLine: 'In the corner' },
  { value: 'beside', label: 'Beside the shape' },
]

let inUse: CardAppears | null = null
/** Who goes by the choice: told whenever Settings, its one writer, changes it. */
const readers = new Set<() => void>()

/** The choice in use: the ONE reader for the card and Settings. The browser's memory is read once. */
export function cardAppears(): CardAppears {
  inUse ??= CARD_APPEARS.find((choice) => choice.value === savedFields(KEY)?.appears)?.value ?? USUAL_APPEARS
  return inUse
}

/** Tells a reader of the choice whenever it changes; the answer ends the telling. */
export function onCardAppearsChange(reader: () => void): () => void {
  readers.add(reader)
  return () => readers.delete(reader)
}

/** The choice in use, for a component that draws by it: drawn again when the choice changes. */
export function useCardAppears(): CardAppears {
  return useSyncExternalStore(onCardAppearsChange, cardAppears)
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

/** The choice from now on, at once: kept while it is beside the shape, nothing kept once it is the corner, and whoever goes by it is told. */
export function chooseCardAppears(appears: CardAppears): void {
  if (appears === cardAppears()) return
  inUse = appears
  if (appears === USUAL_APPEARS) removeItem(KEY)
  else saveJson(KEY, { appears })
  tell()
}

/** Back to the nearest corner: nothing is kept in this browser any more. */
export function resetCardAppears(): void {
  chooseCardAppears(USUAL_APPEARS)
}
