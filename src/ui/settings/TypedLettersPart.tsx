import { useSyncExternalStore } from 'react'
import { onCommandsChanged, singleKeysEnabled } from '../../commands/registry'
import { chooseTypedLetters, onTypedLettersChange, resetTypedLetters, typedLetters, useTypedLetters } from '../../store/typedLetters'
import type { TypedLetters } from '../../store/typedLetters'
import { Segmented } from '../kit'
import type { SettingsPart } from './part'
import { useLettersSay } from './typedLettersSay'

/** The part's heading in Settings, which names the three choices beside it: heading and choice read as one sentence. */
const TYPED_LETTERS_TITLE = 'Typing on the drawing'

/** What a letter typed on the drawing does. The first is the choice of a browser that kept nothing. */
const LETTERS_DO: Array<{ value: TypedLetters; label: string }> = [
  { value: 'shape', label: 'Adds a shape' },
  { value: 'find', label: 'Finds a shape' },
  { value: 'shortcuts', label: 'Runs shortcuts' },
]

/**
 * What stands beside the heading: the three choices side by side, each one press. A choice holds at once; it is
 * the one that the command of the typed letters turns. While single-key shortcuts are off a letter does
 * nothing whichever is chosen, so all are greyed and the one that was made stays shown.
 */
function LettersDo() {
  const singleKeys = useSyncExternalStore(onCommandsChanged, singleKeysEnabled)
  return <Segmented value={useTypedLetters()} options={LETTERS_DO} onChange={chooseTypedLetters} disabled={!singleKeys} />
}

/** Under the heading's line: what a typed letter does now, said politely too for who cannot see the choices. */
function LettersSay() {
  return (
    <p className="settings__flag-whose settings__letters-say" role="status" aria-live="polite">
      {useLettersSay()}
    </p>
  )
}

/** The part "Typing on the drawing" of Settings, in the simple UI alone: its heading with the three choices on one line, and one sentence under it. */
export const TYPED_LETTERS_PART: SettingsPart = {
  id: 'typedLetters',
  title: TYPED_LETTERS_TITLE,
  Beside: LettersDo,
  Body: LettersSay,
  atDefaults: () => typedLetters() === LETTERS_DO[0].value,
  reset: resetTypedLetters,
  onChange: onTypedLettersChange,
  onlyIn: 'lean',
}
