import { useSyncExternalStore } from 'react'
import { formatChord, getCommand, onCommandsChanged } from '../../commands/registry'
import { liveChords } from '../../commands/singleKeys'
import { useUI } from '../../store/uiStore'
import { runOr } from '../factory/useShellCommand'
import { dropFocus } from '../kit/focus'
import { onSlashFound, paletteChord, slashIsOnDigitRow } from './paletteKey'

/**
 * The key the screen names for the list of commands and shapes: '/' when it is bound (one key, no modifier), else
 * the first chord; and the other one in AI factory once a key press has shown that this keyboard types its slash
 * with Shift+7, which is another command's there (`paletteKey.ts`). Only a key that works now is named: while
 * single-character shortcuts are switched off the slash does nothing. Undefined while the command does not exist.
 *
 * One answer for every place that names the key (the status bar's corner, Build's card on an empty drawing,
 * Build's sentence in the status bar, a tutorial's card through src/tutorials/words.ts), so that a person is
 * taught one key.
 */
export function chordNow(): string | undefined {
  const working = liveChords(getCommand('help.palette')?.keys)
  return paletteChord(working, { factory: useUI.getState().appMode === 'factory', slashOnDigitRow: slashIsOnDigitRow() })
}

/** Calls `listener` when that answer may have changed: the interface, where the slash is, the command and its keys. */
function onChordMayChange(listener: () => void): () => void {
  const stops = [useUI.subscribe(listener), onSlashFound(listener), onCommandsChanged(listener)]
  return () => stops.forEach((stop) => stop())
}

/** That key as a chord in registry syntax, for a control that draws it; drawn again when the answer changes. */
export function usePaletteChord(): string | undefined {
  return useSyncExternalStore(onChordMayChange, chordNow)
}

/** That key as a sentence prints it ('/', 'Ctrl+K'), as things stand now: for a sentence that is asked for, not drawn. */
export function paletteKeyLabel(): string | undefined {
  const chord = chordNow()
  return chord ? formatChord(chord) : undefined
}

/**
 * Opens that list for a button that is a door to shapes (Build's "Add a shape", the status bar's corner), with
 * the keyboard handed to the stage, where it then goes when the list closes: what was picked there is dropped
 * with Enter, and a button that got the focus back would take that Enter for a press of itself and open the
 * list again.
 */
export function openListFromButton(): void {
  dropFocus()
  runOr('help.palette', () => useUI.getState().openDialog('palette'))
}
