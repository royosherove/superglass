import { ARITY, AXIS, MODE } from '../../definition/words'
import type { Arity, Axis, Mode } from '../../definition/words'

/** The answers of the lists of the part "What it needs": each word of the file with what the screen says for it, in the list's order. */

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

/** The axes along which what fills a slot may differ. */
export const FOR_EACH_ANSWERS: Readonly<Record<Axis, string>> = {
  [AXIS.environment]: 'Environment',
  [AXIS.lane]: 'Kind of change',
  [AXIS.tenant]: 'Tenant',
  [AXIS.region]: 'Region',
}

/** An axis as the screen says it; a word that is no axis as written. */
export const axisWord = (word: string): string => (Object.hasOwn(FOR_EACH_ANSWERS, word) ? FOR_EACH_ANSWERS[word as Axis] : word)
