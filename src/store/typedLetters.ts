import { useSyncExternalStore } from 'react'
import { browserKey, declaredKey, removeItem, savedChoice, saveText } from './browserMemory'
import { leanInUse } from './shellChoice'

/**
 * What a typed letter does where a drawing is made in the simple UI (UI-v2), as this browser keeps a person's
 * choice of it: it starts the name of a shape (`shape`), or it runs its shortcut (`shortcuts`). The plain word is
 * kept under one key of the simple UI's own, and nothing at the default. It is theirs and not the drawing's: no
 * file, no export, no agent and nothing of the page's API reads or sets it.
 *
 * Nothing is read as this file loads: the browser is read when the choice is first asked while the simple UI is
 * in use, once. While the classic UI is in use the choice is the default, nothing is read and nothing written:
 * a page in the classic UI, and a lesson's, never meets the simple UI's keys.
 */

const KEY = browserKey('lean.letters')
const CHOICES = ['shape', 'shortcuts'] as const
export type TypedLetters = (typeof CHOICES)[number]
const DEFAULT: TypedLetters = 'shape'

let inUse: TypedLetters | null = null
/** Who goes by the choice: told whenever it changes. */
const readers = new Set<() => void>()

/** The choice in use: the ONE reader. In the classic UI it is the default. */
export function typedLetters(): TypedLetters {
  if (!leanInUse()) return DEFAULT
  inUse ??= savedChoice(KEY, CHOICES, DEFAULT)
  return inUse
}

/** Tells a reader of the choice whenever it changes; the answer ends the telling. */
export function onTypedLettersChange(reader: () => void): () => void {
  readers.add(reader)
  return () => readers.delete(reader)
}

/** The choice in use, for a component that draws by it: drawn again when the choice changes. */
export function useTypedLetters(): TypedLetters {
  return useSyncExternalStore(onTypedLettersChange, typedLetters)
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

/** The choice from now on, at once: kept while it is not the default, nothing kept once it is, and whoever goes by it is told. */
export function chooseTypedLetters(letters: TypedLetters): void {
  if (!leanInUse() || letters === typedLetters()) return
  inUse = letters
  if (letters === DEFAULT) removeItem(KEY)
  else saveText(KEY, letters)
  tell()
}

/** Back to the default: nothing is kept in this browser any more. */
export function resetTypedLetters(): void {
  chooseTypedLetters(DEFAULT)
}
