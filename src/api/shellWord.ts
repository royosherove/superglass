/**
 * One word of a line that a person copies into a shell, and whether a text can be a path at all, by the names
 * that the command line reads them by: cli/pathSaid.ts and cli/host/shellWord.ts hand them on. The rule itself
 * stands in lineWord.ts, which the page reads too.
 *
 * Pure: nothing of the window and nothing of Node.
 */

/** The longest path that a system takes; whether a text can be a path: no longer than that, with no mark that no person sees; a word as a shell takes it. */
export { isClean as isPath, LONGEST_WORD as LONGEST_PATH, quoted } from './lineWord'
