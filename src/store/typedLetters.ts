import { useSyncExternalStore } from 'react'
import { browserKey, declaredKey, removeItem, savedChoice, savedSwitch, saveSwitch, saveText } from './browserMemory'
import { leanInUse } from './shellChoice'

/**
 * What a typed letter does on the drawing in the simple UI (UI-v2), as this browser keeps a person's
 * choice of it: it starts the name of a shape to add (`shape`), it starts the name of a shape of the drawing to go
 * to (`find`), or it runs its shortcut (`shortcuts`). The plain word is kept under one key of the simple UI's own,
 * and nothing at the default; a word that is none of the three reads as the default. It is theirs and not the drawing's: no
 * file, no export, no agent and nothing of the page's API reads or sets it.
 *
 * Nothing is read as this file loads: the browser is read when the choice is first asked while the simple UI is
 * in use, once. While the classic UI is in use the choice is the default, nothing is read and nothing written:
 * a page in the classic UI, and a lesson's, never meets the simple UI's keys.
 *
 * Beside the choice, under a key of its own: that the one sentence which tells how the letters become shortcuts
 * again (src/ui/lean/lettersSaid.ts) was said in this browser. It is read when it is first asked in the simple UI.
 */

const KEY = browserKey('lean.letters')
const CHOICES = ['shape', 'find', 'shortcuts'] as const
export type TypedLetters = (typeof CHOICES)[number]
const DEFAULT: TypedLetters = 'shape'
/** Under which key that sentence is kept as said. */
const SAID_KEY = browserKey('lean.lettersSaid')

let inUse: TypedLetters | null = null
/** What the browser kept of the sentence, once it was asked. */
let said: boolean | null = null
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
    const heard = declaredKey(key)
    if (key !== null && heard !== KEY && heard !== SAID_KEY) return
    inUse = null
    said = null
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

/** Whether the sentence was said in this browser, to its end. In the classic UI nothing is read and it is not owed. */
export function lettersWereSaid(): boolean {
  if (!leanInUse()) return true
  said ??= savedSwitch(SAID_KEY, false)
  return said
}

/** The sentence is said for good: never again in this browser, and where the browser keeps nothing, until the page closes. */
export function keepLettersSaid(): void {
  if (!leanInUse()) return
  said = true
  saveSwitch(SAID_KEY, true)
}
