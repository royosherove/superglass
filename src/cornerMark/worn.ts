import { nameKey } from '../model/shapeFilter'
import { READY_STATES } from '../model/shapeState'
import type { NodeItem } from '../model/types'
import type { FormName } from './forms'
import { stateSaid } from './said'
import { signOf } from './signs'

/**
 * The marks a shape wears at its corners. Whoever draws a shape asks here which marks it wears, where each
 * sits, which form or which artwork it has and what it says, and compares no word and no concept itself.
 */

/** A corner of a shape that a mark can sit at. */
export type Corner = 'top-right' | 'bottom-left'

/** What every mark says of itself. */
interface Worn {
  /** What the mark is of, as it is set into other words: one line. */
  word: string
  /** What the mark says to whoever rests the pointer on it. */
  says: string
}

/** The mark of the state of a shape: a form of our own (./forms.ts) on a plate. */
export interface StateMark extends Worn {
  role: 'state'
  corner: Corner
  form: FormName
  artwork?: undefined
}

/** The sign of a zone: a picture that the app ships, named by its id (./signs.ts), before the zone's title. */
export interface SignMark extends Worn {
  role: 'sign'
  corner: 'top-left'
  artwork: string
  form?: undefined
}

/** One mark a shape wears: it holds a form or an artwork, never both. */
export type WornMark = StateMark | SignMark

/** What of a shape says which marks it wears. */
export type Wearer = Pick<NodeItem, 'state' | 'concept'> & Partial<Pick<NodeItem, 'kind'>>

/** The form of a state: its own for a ready word, whatever its case and its white space, and one for every other word. */
function formOf(word: string): FormName {
  const key = nameKey(word)
  return READY_STATES.find((ready) => ready === key) ?? 'other'
}

/** The mark of a state at the bottom left, or none where nothing is left of the state as it is said. */
function stateMarks(state: string | undefined): StateMark[] {
  const word = state === undefined ? '' : stateSaid(state)
  return word === '' ? [] : [{ role: 'state', corner: 'bottom-left', form: formOf(word), word, says: `State: ${word}` }]
}

/** The sign of a zone at its top left, or none: a shape that is no zone, or a zone whose concept wears no picture. */
function signMarks(shape: Wearer): SignMark[] {
  const sign = signOf(shape)
  return sign ? [{ role: 'sign', corner: 'top-left', artwork: sign.artwork, word: sign.says, says: sign.says }] : []
}

/**
 * The marks this shape wears: the mark of its state where it has one, then the sign of its concept where it is
 * a zone that wears one. Asked of a state alone, the answer holds the mark of that state and no other.
 */
export function marksOf(shape: { state?: string; kind?: undefined; concept?: undefined }): StateMark[]
export function marksOf(shape: Wearer): WornMark[]
export function marksOf(shape: Wearer): WornMark[] {
  return [...stateMarks(shape.state), ...signMarks(shape)]
}
