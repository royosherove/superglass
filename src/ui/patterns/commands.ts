import type { CommandDef } from '../../commands/meta'
import { useUI } from '../../store/uiStore'
import { PATTERNS, useGallery } from './store'
import { START_FROM_PATTERN } from './words'

export const PATTERNS_COMMAND = 'file.patterns'

/** Opens the Examples dialog with its tab Patterns in front. */
export function openPatterns(): void {
  useGallery.getState().show(PATTERNS)
  useUI.getState().openDialog('examples')
}

/**
 * "Start from a pattern…": the way to the patterns by the words a person
 * would type. No chord and no row of a menu: the dialog's tab and the list of commands are the ways in.
 * Where it shares a word with "Browse examples" ("templates", "gallery", "starter") the word is that command's
 * own, letter for letter and no earlier in the row, so that the examples keep the first row of the list for it
 * and this command stands under them. After them the words that describe the feature ("reference factories by
 * industry and size", "parameters") and what a person who does not know the word "pattern" types.
 */
export function patternCommands(): CommandDef[] {
  return [{ id: PATTERNS_COMMAND, title: START_FROM_PATTERN, group: 'File', keywords: 'questions templates gallery starter reference factory industry size parameters new wizard generate blueprint', run: openPatterns }]
}
