import { useSyncExternalStore } from 'react'
import { onCommandsChanged, singleKeysEnabled } from '../../commands/registry'
import { useTypedLetters } from '../../store/typedLetters'
import { useUI } from '../../store/uiStore'
import { letterDoesHere, placeOf } from '../chrome/leanPlace'

/*
 * WHETHER A TYPED LETTER STARTS THE NAME OF A SHAPE in the open place, for the sentences of the simple UI (UI-v2)
 * that teach it: the foot of an empty drawing, the tip of “Shape…” and the list of shapes that finds none. Each
 * asks here and nowhere else, so that all of them turn together when the answer does. The answer is the one
 * that the keys go by (`letterDoesHere` of ../chrome/leanPlace.ts), asked with the list of commands' switch of
 * single-key shortcuts.
 */

/** Whether a typed letter starts the name of a shape in the open place, now. */
export const letterStartsAName = (): boolean => letterDoesHere(singleKeysEnabled()) === 'name'

/** The same for a component that says it: drawn again when the place changes, a person's choice of the letters, or the switch of single-key shortcuts. */
export function useLetterStartsAName(): boolean {
  useUI(placeOf)
  useTypedLetters()
  useSyncExternalStore(onCommandsChanged, singleKeysEnabled)
  return letterStartsAName()
}
