import { chooseTypedLetters, resetTypedLetters } from '../store/typedLetters'
import { FACTORY_VIEWS, useUI } from '../store/uiStore'
import { BASIC_PLACE, letterDoesHere } from '../ui/chrome/leanPlace'
import type { LetterDoes } from '../ui/chrome/leanPlace'
import { singleKeysEnabled } from './registry'

/** Every place of the app, with the step that opens it: the views of AI factory, then Basic. */
const PLACES: ReadonlyArray<{ place: string; open: () => void }> = [
  ...FACTORY_VIEWS.map((view) => ({ place: view, open: () => useUI.setState({ appMode: 'factory', factoryView: view }) })),
  { place: BASIC_PLACE, open: () => useUI.setState({ appMode: 'basic' }) },
]

/**
 * For a test of what is shown of a single letter: opens every place of the app in turn, at each choice of what
 * a typed letter does (src/store/typedLetters.ts), and hands `check` what a letter does there by the app's own
 * answer (`letterDoesHere`), with where it is for a message. So a test names no place: it holds what it expects
 * wherever a letter is no shortcut, and stays true when the places of that answer change. The interface in use and
 * the switch of single-key shortcuts are the caller's. Leaves Build open and the choice as it is at the start of
 * the app. Returns every answer it met, for a test that must have met more than one.
 */
export function atEveryPlace(check: (letterDoes: LetterDoes, where: string) => void): LetterDoes[] {
  const met: LetterDoes[] = []
  for (const letters of ['shape', 'find', 'shortcuts'] as const) {
    chooseTypedLetters(letters)
    for (const { place, open } of PLACES) {
      open()
      const does = letterDoesHere(singleKeysEnabled())
      met.push(does)
      check(does, `${place}, typed letters: ${letters}`)
    }
  }
  resetTypedLetters()
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
  return met
}
