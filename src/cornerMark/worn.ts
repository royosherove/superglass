import { nameKey } from '../model/shapeFilter'
import { READY_STATES } from '../model/shapeState'
import type { FormName } from './forms'
import { stateSaid } from './said'

/**
 * The marks a shape wears at its corners. Whoever draws a shape asks here which marks it wears, where each
 * sits, which form it has and what it says, and compares no word itself.
 */

/** A corner of a shape that a mark can sit at. */
export type Corner = 'top-right' | 'bottom-left'

/** One mark a shape wears. */
export interface WornMark {
  /** What the mark is of: the state of the shape. */
  role: 'state'
  corner: Corner
  form: FormName
  /** The state as it is set into other words: one line, no longer than a state may be. */
  word: string
  /** What the mark says to whoever rests the pointer on it. */
  says: string
}

/** The form of a state: its own for a ready word, whatever its case and its white space, and one for every other word. */
function formOf(word: string): FormName {
  const key = nameKey(word)
  return READY_STATES.find((ready) => ready === key) ?? 'other'
}

/** The marks this shape wears: one at its bottom left where it has a state, none where it has not. */
export function marksOf(shape: { state?: string }): WornMark[] {
  const word = shape.state === undefined ? '' : stateSaid(shape.state)
  if (word === '') return []
  return [{ role: 'state', corner: 'bottom-left', form: formOf(word), word, says: `State: ${word}` }]
}
