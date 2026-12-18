import { cutTo, oneLine, withoutLoneHalves } from '../model/line'
import { STATE_MAX_LENGTH } from '../model/shapeState'

/**
 * A state as it is set into other words (a sentence, a title, an attribute of a file): one line with no mark
 * that turns the direction of a text and no half of a pair of surrogates without its other half, cut at a whole
 * letter where a state ends, with no blank at its end. Empty where nothing is left of it.
 */
export function stateSaid(state: string): string {
  return cutTo(oneLine(withoutLoneHalves(state)), STATE_MAX_LENGTH).trimEnd()
}
