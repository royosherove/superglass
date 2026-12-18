import { useSyncExternalStore } from 'react'
import { onCommandsChanged } from '../../commands/registry'
import { onTypedLettersChange } from '../../store/typedLetters'

/*
 * WHAT A TYPED LETTER DOES NOW, IN ONE SENTENCE, for the line "Typing on the drawing" of Settings (./TypedLettersPart.tsx).
 * The sentence is the simple UI's own, the one that its command says: the folder of the simple UI lays who says
 * it here as it starts, so the line, which comes with the first download, imports no file of that folder. Until
 * then there is no sentence.
 */

let sayer: (() => string) | null = null
/** The lines that show the sentence: told when its sayer is laid. */
const readers = new Set<() => void>()

/** Lays who says the sentence from now on, or nobody. */
export function layLettersSay(says: (() => string) | null): void {
  sayer = says
  for (const reader of [...readers]) reader()
}

/**
 * Tells a reader whenever the sentence may have changed: its sayer is laid, the choice of the letters turns, or
 * the commands do (the switch of single-key shortcuts and the key that the sentence names). The answer ends the telling.
 */
function onSentenceChange(reader: () => void): () => void {
  readers.add(reader)
  const ends = [onTypedLettersChange(reader), onCommandsChanged(reader)]
  return () => {
    readers.delete(reader)
    ends.forEach((end) => end())
  }
}

const sentence = (): string | null => sayer?.() ?? null

/** The sentence, for a component that shows it: drawn again whenever it changes. None until its sayer is laid. */
export function useLettersSay(): string | null {
  return useSyncExternalStore(onSentenceChange, sentence)
}
