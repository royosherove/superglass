import { sameItem } from '../../model/decisions'
import type { Decision, DecisionAbout, DecisionState } from '../../model/decisions'
import { readDecisionFields } from '../../model/decisionsRead'
import type { ReadDecision } from '../../model/decisionsRead'
import type { ID } from '../../model/types'
import { REPLACED_BY_NEEDED } from './words'

/**
 * The form of one decision as a person types it. Pure. What is typed is read by the ONE reader of a decision
 * (model/decisionsRead.ts), so the form refuses with the reader's own sentences and no limit is written twice.
 */
export interface Form {
  title: string
  why: string
  considered: Array<{ what: string; why: string }>
  follows: string
  state: DecisionState
  replacedBy: ID | ''
  by: string
  on: string
  about: DecisionAbout[]
}

/** One thing that was considered, as it is typed: the option and why not. */
export type Option = Form['considered'][number]

const EMPTY_ROW: Option = { what: '', why: '' }

/** True for an option that says something: a row of spaces is nobody's words, and is not saved. */
export const hasWords = (row: Option): boolean => row.what.trim() !== '' || row.why.trim() !== ''

/** The form of a new decision: "decided", today, about what was asked. */
export function newForm(about: readonly DecisionAbout[], today: string): Form {
  return { title: '', why: '', considered: [EMPTY_ROW], follows: '', state: 'decided', replacedBy: '', by: '', on: today, about: [...about] }
}

/** The form of a record, with one empty row to type the next thing considered into. */
export function formOf(record: Decision): Form {
  return {
    title: record.title,
    why: record.why ?? '',
    considered: [...(record.considered ?? []).map(({ what, why }) => ({ what, why: why ?? '' })), EMPTY_ROW],
    follows: record.follows ?? '',
    state: record.state,
    replacedBy: record.replacedBy ?? '',
    by: record.by ?? '',
    on: record.on ?? '',
    about: record.about,
  }
}

/** The fields of the form that were typed in: all that the window holds of a decision while it is open. */
export type Typed = Partial<Form>

/** What a change of the form typed. A replacement is chosen for the state that needs one: the two are typed together. */
export function typedIn(before: Form, after: Form): Typed {
  const typed = Object.fromEntries(Object.entries(after).filter(([field, value]) => value !== before[field as keyof Form])) as Typed
  return typed.replacedBy === undefined ? typed : { ...typed, state: after.state }
}

/**
 * The form over a decision: the fields that were typed in, and every other field as the decision has it. A
 * replacement that was chosen here and is no longer in the drawing (`others`) is chosen no more.
 */
export function typedOver(form: Form, typed: Typed, others: readonly Decision[]): Form {
  const over = { ...form, ...typed }
  return typed.replacedBy && !others.some((record) => record.id === typed.replacedBy) ? { ...over, replacedBy: '' } : over
}

/** True where two forms say the same decision: an empty option, the name kept of an item and a replacement that the state does not have say nothing. */
export function saysTheSame(a: Form, b: Form): boolean {
  const says = (form: Form): string => JSON.stringify({ ...form, considered: form.considered.filter(hasWords), replacedBy: form.state === 'replaced' ? form.replacedBy : '', about: undefined })
  return says(a) === says(b) && a.about.length === b.about.length && a.about.every((entry, n) => sameItem(entry, b.about[n]))
}

/** The form with another state. The day a decision becomes "decided" is `today`, where no day was typed. */
export function withState(form: Form, state: DecisionState, today: string): Form {
  return { ...form, state, on: state === 'decided' && form.on === '' ? today : form.on }
}

/** The form with these items added to what it is about, each once. */
export function withAbout(form: Form, more: readonly DecisionAbout[]): Form {
  const added = more.filter((entry) => !form.about.some((one) => sameItem(one, entry)))
  return added.length === 0 ? form : { ...form, about: [...form.about, ...added] }
}

/** The form with one more empty row to type an option into. */
export function withAnotherOption(form: Form): Form {
  return { ...form, considered: [...form.considered, EMPTY_ROW] }
}

/** The form without the option at `at`. */
export function withoutOption(form: Form, at: number): Form {
  return { ...form, considered: form.considered.filter((_, n) => n !== at) }
}

/** The form with `row` back at `at`, where it stood before it was removed. */
export function withOption(form: Form, at: number, row: Option): Form {
  return { ...form, considered: [...form.considered.slice(0, at), row, ...form.considered.slice(at)] }
}

/**
 * What the form says, as the reader reads it: the parts to save, or the sentences that say why not. A person
 * who says "Replaced" is asked by what (a file or an agent may hold such a record without: the reader keeps it).
 */
export function readForm(form: Form): ReadDecision {
  const considered = form.considered.filter(hasWords)
  const read = readDecisionFields({ ...form, considered, replacedBy: form.replacedBy === '' ? undefined : form.replacedBy })
  return form.state === 'replaced' && form.replacedBy === '' ? { ...read, notes: [...read.notes, REPLACED_BY_NEEDED] } : read
}
