import { ARITY, MODE } from '../../definition/words'
import type { Arity, Mode } from '../../definition/words'

/** The answers of the two lists of the part "What it needs": each word of the file with what the screen says for it, in the list's order. */

/** How many may fill a slot. */
export const HOW_MANY_ANSWERS: ReadonlyArray<{ value: Arity; label: string }> = [
  { value: ARITY.one, label: 'One' },
  { value: ARITY.ladder, label: 'Fallbacks, tried in order' },
  { value: ARITY.set, label: 'Several side by side' },
  { value: ARITY.split, label: 'Split by share' },
]

/** Who decides at a gate. */
export const WHO_DECIDES_ANSWERS: ReadonlyArray<{ value: Mode; label: string }> = [
  { value: MODE.humanApproves, label: 'A person' },
  { value: MODE.humanOnException, label: 'A person, on exception' },
  { value: MODE.automated, label: 'A rule' },
]
