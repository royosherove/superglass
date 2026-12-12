import { canonicalChord, chordFromEvent, commandsForChord, IS_MAC, typedWithAltGr } from '../../commands/registry'

/** Keys that edit or move through text when held with ⌘ / Ctrl / Alt: in a text field they stay the field's. */
export const TEXT_EDIT_KEYS: ReadonlySet<string> = new Set([
  'a',
  'c',
  'v',
  'x',
  'y',
  'z',
  'arrowleft',
  'arrowright',
  'arrowup',
  'arrowdown',
  'backspace',
  'delete',
])

/**
 * True for a key press in a text field that is about to run one of the app's commands (⌘S, ⌘E, ⌘K, F6): the
 * field hands over what was typed first. Otherwise "Save" would write the file without the text still sitting in
 * the field.
 *
 * It asks the command registry, the way the hotkey listener does, instead of guessing from the modifier: only a
 * command marked `allowInInputs` runs while a field has focus. Every other chord is the field's or the browser's
 * and commits nothing: Ctrl+E, F, B, K… move the caret in every macOS text field (commands use ⌘ there), as do
 * Ctrl+Home / End on Windows, and AltGr types a character.
 */
export function isCommandChord(e: KeyboardEvent): boolean {
  if (e.isComposing || typedWithAltGr(e)) return false
  const chord = chordFromEvent(e)
  if (chord === '') return false
  for (const command of commandsForChord(chord)) {
    // The browser's own event runs a passthrough command (copy, paste); the hotkey listener leaves the key alone.
    if (command.passthrough) return false
    if (command.allowInInputs) return true
  }
  return false
}

/**
 * True for a key that belongs to an input method putting a word together (Japanese, Chinese, Korean…): there Esc
 * takes a candidate back and Enter accepts one, so a field must not also read them as "leave" and "commit".
 * Safari marks the key that ends a composition with key code 229 and `isComposing: false`.
 */
export function isImeKey(e: KeyboardEvent): boolean {
  return e.isComposing || e.keyCode === 229
}

/**
 * True for a key that types: one character of its own (a letter, a digit, a sign, Space), with no ⌘, Ctrl or Alt
 * held, which make a key a command's chord. Shift is no such key: it types a capital or a sign. `also`: named
 * keys that the caller counts as typing too (the ones that correct a word), under the same rule of what is held.
 */
export function typesText(e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey'>, also?: ReadonlySet<string>): boolean {
  if (e.metaKey || e.ctrlKey || e.altKey) return false
  return [...e.key].length === 1 || also?.has(e.key) === true
}

/** A registry chord ('Shift+Mod+Z') in the syntax of the `aria-keyshortcuts` attribute ('Shift+Meta+Z'). */
export function ariaKeyShortcut(chord: string): string {
  const parts = canonicalChord(chord).split('+')
  const key = parts.pop() ?? ''
  const mods = parts.map((m) => (m === 'Mod' ? (IS_MAC ? 'Meta' : 'Control') : m === 'Ctrl' ? 'Control' : m))
  return [...mods, key].join('+')
}
