import { isSingleKey, singleKeysEnabled } from './registry'

/**
 * Which of a command's chords are live while single-key shortcuts are switched off (`help.singleKeys`,
 * WCAG 2.1.4), for the places that print chords themselves: the cheat sheet and the palette's key caps. (Menus
 * and tooltips ask the registry's `shortcutLabel`, which already answers with the first chord that still works.)
 */

/**
 * True for a chord that is one character on its own: 'V', '3', '/', and with Shift ('Shift+L' types an L). It is
 * the hotkey dispatcher's own rule (`isSingleKey` in registry.ts), so what is printed and what works cannot differ.
 */
export function isSingleKeyChord(chord: string): boolean {
  return isSingleKey(chord)
}

/**
 * The chords of `keys` that run their command right now: all of them, or only the ones that are more than a
 * single character while those are off.
 */
export function liveChords(keys: readonly string[] | undefined, singleKeys: boolean = singleKeysEnabled()): string[] {
  const chords = keys ?? []
  return singleKeys ? [...chords] : chords.filter((chord) => !isSingleKeyChord(chord))
}
