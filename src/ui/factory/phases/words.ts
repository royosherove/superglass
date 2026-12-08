import { getCommand, shortcutLabel } from '../../../commands/registry'
import { FIRST_NAMES } from '../../phases/words'

/**
 * The words of the view "Phases" that are its own: what phases are, said once to a person who has none yet.
 * Everything about a phase (its name, its place, its number, what a run is of) is read from the phases' and the
 * roadmap's own words (src/ui/phases/words.ts, src/api/roadmapText.ts) and written nowhere here.
 */

/** The command that makes the first two phases: the card's one button is this command, title and all. */
export const START = 'phase.start'
/** The command that presents: from this view with two phases or more it walks them (src/ui/phases/walk.ts). */
export const PRESENT = 'factory.present'

export const WHAT_PHASES_ARE =
  'One drawing, several moments: today’s factory, the pilot, the target. Shapes and connectors come in with a phase, or are gone from one. Press a phase and the stage shows the factory as of it.'

export const DOCK_BEFORE = 'A row for each phase will stand here: what it brings, what it takes away, and its numbers.'

const MAKES = `Makes “${FIRST_NAMES[0]}” and “${FIRST_NAMES[1]}”.`

/**
 * What the one press will do, under the button. The undo key is the command's, as this computer writes it
 * (“⌘Z” on a Mac, “Ctrl+Z” elsewhere); a drawing with no shape has nothing to take back to.
 */
export function startSays(hasShapes: boolean): string {
  if (!hasShapes) return `${MAKES} What you draw then is in “${FIRST_NAMES[0]}”.`
  const undo = shortcutLabel('edit.undo')
  return `${MAKES} Everything drawn so far is in “${FIRST_NAMES[0]}”.${undo ? ` ${undo} takes them back.` : ''}`
}

/** The status bar's sentence on a drawing with no phases: where to begin, by the button's own name. */
export function beginHint(): string | null {
  const title = getCommand(START)?.title
  return title ? `Press “${title}” on the card to begin.` : null
}
