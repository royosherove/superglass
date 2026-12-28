import { movedWords } from '../../factory/build/movedInside'
import type { MoveIntoPlan } from '../../model/moveInto'
import { count } from '../wrap/words'

/**
 * The words of the command and its dialog, and the message after a move. What is said of the move itself, before
 * it and after it, is factory/build/movedInside.ts's, which the answer of the operation says too. Pure, so that a
 * test holds each of them.
 */

/* ----------------------------------------------- the command and its dialog */

export const TITLE = 'Move into the diagram inside…'
export const HINT = 'The selected shapes go into the diagram inside another shape'
export const KEYWORDS = 'drag drop put place nest group inside internal sub-diagram explode exploding folder contain send into'
/** Why the command cannot run with nothing selected, as an instruction. */
export const SELECT_FIRST = 'Select a shape first'
/** Why it cannot run where the diagram has no other shape. */
export const NO_OTHER = 'There is no other shape on this diagram to move it into'

/** The dialog's title: what goes, by its name where it is one shape. */
export function dialogTitle(going: readonly string[]): string {
  return `Move ${going.length === 1 ? going[0] : count(going.length, 'shape')} into the diagram inside…`
}

/** What the search field and the list are called. */
export const SEARCH = 'Type the name of the shape to move it into'
/** What Enter does, for the line of keys under the list. */
export const ENTER_MOVES = 'Move in'
/** What a row says of a shape that can take them: it has a diagram, or it gets one. */
export const HAS_DIAGRAM = 'Has a diagram inside'
export const WILL_MAKE = 'A diagram will be made'

/**
 * After a move, in one message: what the move did and what it warns of, then the way in and the way back. Where
 * it warns, the two sentences that only confirm what the eye sees (the connectors that now end at the shape;
 * work that now goes inside it) are not said: the warning says more, and a message is read in twelve seconds.
 * `going`: the names of the shapes that went; `run`: in AI factory, a run now sends work inside the shape and did
 * not before; `open` and `undo`: the chords as the registry prints them, where the commands have one; `besides`:
 * what the model says of the loops that were let go and of the Sankeys (`homeLoopsLetGoSentence`,
 * `sankeysLeftSentence`), empty when there is nothing to say.
 */
export function movedToast(plan: MoveIntoPlan, target: string, going: readonly string[], run: boolean, open: string | undefined, undo: string | undefined, besides = ''): string {
  const back = `${undo ?? 'Undo'} puts everything back.`
  return [...movedWords(plan, target, going, run), ...(besides ? [besides] : []), open ? `${open} opens it, ${back}` : back].join(' ')
}
