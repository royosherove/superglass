import { chordRuns, isSingleKey, singleKeysEnabled } from './registry'

/**
 * Which of a command's chords run it now (`chordRuns` of the registry: not a single character while single-key
 * shortcuts are switched off, `help.singleKeys`, WCAG 2.1.4; not a letter where typing starts the name of a
 * shape), for the places that print chords themselves: the cheat sheet and the palette's key caps. (Tooltips
 * ask the registry's `shortcutLabel`, which already answers with the first chord that still works.)
 */

/**
 * True for a chord that is one character on its own: 'V', '3', '/', and with Shift ('Shift+L' types an L). It is
 * the hotkey dispatcher's own rule (`isSingleKey` in registry.ts), so what is printed and what works cannot differ.
 */
export function isSingleKeyChord(chord: string): boolean {
  return isSingleKey(chord)
}

/**
 * The chords of `keys` that run their command right now, by the one answer of the registry (`chordRuns`), which
 * is handed `singleKeys`: the sheet of keys hands its own.
 */
export function liveChords(keys: readonly string[] | undefined, singleKeys: boolean = singleKeysEnabled()): string[] {
  return (keys ?? []).filter((chord) => chordRuns(chord, singleKeys))
}
