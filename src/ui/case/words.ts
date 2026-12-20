import { dayWords } from '../../api/document/words'
import { namedWithStop } from '../../api/runCut'
import type { RunSummary } from '../../model/types'
import type { SelectOption } from '../kit'

/** The words of the business case's dialog, its two commands and its button: each said once, here. */

export const OPEN_TITLE = 'Business case…'
export const OPEN_HINT = 'Before and after the factory as drawn, on one page for the room'
export const SAVE_TITLE = 'Save the business case as a PDF'
export const SAVE_HINT = 'One page for the room, with what it rests on said on it'
/** What a person may type in the list of commands to find the two. */
export const KEYWORDS = 'business case budget before and after one-pager one pager roi'

export const DIALOG_ABOUT = 'Type what a change takes at the client today. The page on the right is what you would put on the screen in the room.'
export const TODAY_HEAD = 'Today'
export const KEPT_LABEL = 'or use a kept run as today'
export const KEPT_NONE = 'None: the typed numbers'
export const KEPT_LINE = "For when you drew today's factory in this file, ran it and kept the run. A run that was worked out whole gives lead time, cost and people's time; changes a day stay as typed."

/**
 * The kept runs to choose today from, after "None": each by its name and the day it was kept. A run that ended
 * too big gives no figure, so how it stopped stands after its name, as where a run is chosen to compare with.
 */
export function keptChoices(kept: readonly RunSummary[]): SelectOption[] {
  return [{ value: '', label: KEPT_NONE }, ...kept.map((run) => ({ value: run.id, label: namedWithStop(run.name, run.outgrew), description: `kept on ${dayWords(run.keptAt)}` }))]
}
export const SCENARIO_LABEL = 'With the factory: scenario'
export const PAGE_LABEL = 'The page as it will be saved'

export const SAVE_PDF = 'Save as PDF'
export const COPY_TEXT = 'Copy as text'
export const DONE = 'Done'
const KEYS = 'Enter saves the PDF · Tab goes from field to field'
/** The foot's line of keys: as the dialog opens, and once it has asked about typed numbers (the question says what Esc does then). */
export const KEYS_LINE = { close: `${KEYS} · Esc closes and changes nothing`, leave: KEYS } as const
/** The one question of the dialog that is left with typed numbers; its button says the decisions' own "Discard them". */
export const NOT_KEPT = `What you typed is not kept yet. "${DONE}" keeps it in the drawing; Esc again closes without it.`
/** A drawing in which nothing says how work runs, said to a person: what gives it a business case is what they draw, never an operation. */
export const MARKED_SAYS = 'Nothing in this drawing says how work runs, so there is no business case of it. To have one: close this, then add a shape that takes part in work, such as an agent, a workflow or a step of a flow, or set a number of a run on a shape.'
export const WORKING = 'Working it out…'
export const COPIED = 'The business case is copied as text.'
export const savedSays = (file: string): string => `Saved "${file}".`

/** Why nothing is saved while a field does not take its text: the field by its name, and why. */
export const notTakenSays = (field: string, why: string): string => `"${field}" is not taken. ${why}`

/** What a field says, in the place of its hint, while it does not take its text. */
export const NOT_A_TIME = 'Type a time, such as 9 days or 36 h.'
export const NOT_MONEY = 'Type a sum in dollars, such as 410.'
export const NOT_A_NUMBER = 'Type a number over 0.'
export const NOT_WHOLE = 'Type a whole number of days, such as 220.'
export const NO_UNIT = 'Say the unit too, such as 9 days or 9 h.'
export const TWO_WAYS = 'A point before three digits could be a thousand or a decimal. Type a thousand as 1000 or 1,000, and one as 1.0.'
/** A number over what the page can take is refused, never cut: the field says the most it takes. */
export const mostSays = (most: string): string => `The most this field takes is ${most}.`
/** What a field's hint says at rest. */
export const TIME_HINT = 'such as 9 days or 36 h; a day is 24 hours'
export const MONEY_HINT = 'in dollars'
export const NUMBER_HINT = 'a comma or a point for the decimal: 2,5 is 2.5'
export const WHOLE_HINT = 'a whole number, such as 220'
