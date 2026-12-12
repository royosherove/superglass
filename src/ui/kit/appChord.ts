import { chordFromEvent, commandsForChord, typedWithAltGr } from '../../commands/registry'
import { TEXT_EDIT_KEYS } from './chord'

/**
 * True for a ⌘ / Ctrl / Alt chord that belongs to one of the app's commands (⌘S, ⌘O, ⌘D, Alt+←…).
 *
 * A menu or a modal dialog keeps such a chord away from the hotkeys, so nobody cancels it, and the browser is then
 * free to act on it: save the page, open a file over the app, add a bookmark, go back in history. The layer that
 * stops the chord must therefore cancel it too. Commands marked `passthrough` (copy, paste, reload) are the
 * browser's on purpose, and inside a text field the text-editing chords are left to the field, as is a key
 * pressed with AltGr off a Mac, which types a character.
 */
export function isAppChord(e: KeyboardEvent): boolean {
  if (!e.metaKey && !e.ctrlKey && !e.altKey) return false
  const target = e.target
  const inText = target instanceof HTMLElement && (target.matches('input, textarea, select') || target.isContentEditable)
  if (inText && (TEXT_EDIT_KEYS.has(e.key.toLowerCase()) || typedWithAltGr(e))) return false
  const chord = chordFromEvent(e)
  return chord !== '' && commandsForChord(chord).some((command) => !command.passthrough)
}
