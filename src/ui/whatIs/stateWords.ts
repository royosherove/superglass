import { cutTo, oneLine } from '../../model/line'
import { STATE_MAX_LENGTH, stateOf } from '../../model/shapeState'
import type { NodeItem } from '../../model/types'
import { STATE_ROW } from '../inspector/stateWords'

/** What the card of a shape calls the state of the shape, before the state itself: the word of the row of the properties panel, said there once. */
export const STATE = STATE_ROW

/**
 * What the card says of the state of a shape, in both interfaces: "State: planned", the state as one line and
 * no longer than a drawing keeps a state. '' for a shape with no state, and for a state that says nothing.
 * The state is the text of whoever wrote the drawing: the card writes it as text.
 */
export function stateSaid(shape: Pick<NodeItem, 'state'>): string {
  const state = shape.state === undefined ? undefined : stateOf(cutTo(oneLine(shape.state), STATE_MAX_LENGTH))
  return state === undefined ? '' : `${STATE}: ${state}`
}
