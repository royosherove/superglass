import type { DocSettings } from '../model/types'
import { linesOf } from './on'
import type { Lines } from './on'

/**
 * What the app says when the lines and the names of a drawing are drawn by hand, each sentence once: the window
 * says some of them and an operation's answer says others. Every word here asks the one place (on.ts) how lines
 * are drawn; the names go with them.
 */

type OfASet = Pick<DocSettings, 'shapeTheme'>

/** True for the id of an icon set that draws lines by hand. */
export function drawsByHand(setId: string): boolean {
  return linesOf({ shapeTheme: setId }) === 'freehand'
}

/** How lines are drawn after a change of the icon set, where the change turned that; null where they are drawn as before. */
export function linesTurned(before: OfASet, after: OfASet): Lines | null {
  const now = linesOf(after)
  return linesOf(before) === now ? null : now
}

/** Said to a person after a change of the icon set that turned the lines, and the names with them. */
export const LINES_SAID: Readonly<Record<Lines, string>> = {
  freehand: 'Lines and names are drawn by hand too.',
  exact: 'Lines are exact and names are printed again.',
}

/** Answered to an agent whose operation turned the lines: painting writes nothing into the file. */
export const LINES_ANSWERED: Readonly<Record<Lines, string>> = {
  freehand: 'Lines and names are now drawn by hand. Nothing of them changed in the file. A PowerPoint deck and a 3D model file keep printed names.',
  exact: LINES_SAID.exact,
}

/** The note under the field of the icon set while the drawing's set draws lines by hand. */
export const DRAWS_BY_HAND = 'Draws pictures, lines and names by hand. Your diagram stays as it is.'

/** Everyday words that find such a set in the list of commands. */
export const BY_HAND_WORDS = 'sketch pen wobbly'

/** What a list of the sets says of such a set, beside its name. */
export const BY_HAND_IN_A_LIST = 'lines and names drawn by hand too'
