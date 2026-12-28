import { DECISION_LIMITS, PART_NAMES, tagOf } from '../../model/decisions'
import type { Decision, DecisionState } from '../../model/decisions'
import { STATE_WORDS } from '../../model/decisionsText'

/**
 * What the window says of decisions that is not a record's own words (those are model/decisionsText.ts): the
 * commands' names, the dialog's and the fold's sentences. One place for each.
 */

export const ADD_TITLE = 'Add a decision…'
export const ADD_HINT = 'What was decided, why, and what else was considered'
export const OPEN_TITLE = 'Decisions…'
export const OPEN_HINT = 'Every decision recorded on this drawing: find one, read it, go to its shape'
export const COPY_TITLE = 'Copy the decisions as text'
export const COPY_HINT = 'The list and every record in full, ready to paste into a mail'
export const KEYWORDS = 'ADR record why rationale choice trade-off alternative considered'

export const DIALOG_TITLE = 'Decisions'
export const SEARCH = 'Search decisions'
export const ADD_BUTTON = 'Add a decision'
export const COPY_BUTTON = 'Copy all as text'
export const NEW_RECORD = 'A new decision'
export const NONE_YET = 'No decision is recorded on this drawing yet. Write the first one below.'
export const NONE_FOUND = 'No decision has those words.'
/** Why "Copy the decisions as text" is greyed. */
export const NO_DECISIONS = 'This drawing has no decision yet'

export const STATE_OPTIONS: Array<{ value: DecisionState; label: string }> = [
  { value: 'decided', label: STATE_WORDS.decided },
  { value: 'proposed', label: STATE_WORDS.proposed },
  { value: 'replaced', label: STATE_WORDS.replaced },
]

export const CONSIDERED_WHAT = 'An option'
export const CONSIDERED_WHY = 'Why not'
export const ADD_CONSIDERED = 'Add another'
export const CONSIDERED_FULL = `${DECISION_LIMITS.considered} at most`
export const REPLACED_BY_NONE = 'Choose the decision that replaced it'
/** Said at Save where the state is "Replaced" and no record is chosen (rule 6: the two come together). */
export const REPLACED_BY_NEEDED = `"${STATE_WORDS.replaced}" needs "${PART_NAMES.replacedBy}": choose the decision that replaced it, or set another state.`
export const ADD_SELECTED = 'Add the selected shapes'
export const NOTHING_SELECTED = 'Nothing is selected on the drawing. Close this, select shapes or connectors, and open the decision again.'
export const ABOUT_WHOLE = 'The whole drawing. A decision about shapes shows on their cards.'
export const removeAbout = (name: string): string => `No longer about ${name}`
export const removeConsidered = (n: number): string => `Remove option ${n}`
/** After the key's cap, beside "Add another": how a row goes by the keyboard. */
export const REMOVE_KEY = 'in an empty option removes it'
/** Said beside "Add another" when an option that had words was removed, with the way back. */
export const removedConsidered = (n: number): string => `Option ${n} removed.`
export const PUT_BACK = 'Put it back'

export const SAVE = 'Save'
export const CANCEL = 'Cancel'
export const DELETE = 'Delete'
export const GO = 'Go to it'
/** On the row in hand while the list stands alone: opens the record whole, in its form. */
export const EDIT = 'Read or edit'
export const KEYS_LINE = { choose: 'Choose', go: 'Go to what it is about', close: 'Close', leave: 'Close without saving' } as const

export const saved = (record: Decision): string => `${tagOf(record)} saved: ${record.title}`
export const deleted = (record: Decision): string => `${tagOf(record)} deleted. Undo brings it back.`
export const copied = (n: number): string => `Copied ${n === 1 ? '1 decision' : `${n} decisions`} as text.`
export const unsaved = (what: string): string => `Save or cancel your changes to ${what} first.`
/** Said of a decision that something else than this window took off the drawing while its form was open. */
export const gone = (tag: string): string => `${tag} is no longer in this drawing.`
/** After `gone`, where the form holds typed words. */
export const SAVE_AS_NEW = 'Save again to add this as a new decision.'
export const DISCARD = 'Discard them'
/** What a tag on the stage says to whoever cannot see it. */
export const tagSays = (headLine: string): string => `${headLine}. Press to open the decision.`
export const NOT_ON_DRAWING = 'This decision is about the whole drawing, or about shapes that are no longer in it: there is nothing to go to.'
export const NOT_WHILE_PRESENTING = 'While presenting, nothing is selected. Stop presenting to go to it.'

export const foldTitle = (n: number): string => `Decisions (${n})`
export const ALL_DECISIONS = 'All decisions…'
export const andMore = (n: number): string => `and ${n} more`

/** The label of a part of the form. */
export const PART = PART_NAMES
