import { connectorLook } from '../../factory'
import { lineSentence } from '../../factory/words/lineSignWords'
import { shapeName } from '../wrap/words'
import type { Line } from './read'

/**
 * When a connector is taken, what alone it takes and what it carries: the sentence of the signs the stage draws
 * on it ("Taken when CI pipeline ends as failed. Takes only: pull request. Carries: request."), with the shape
 * it leaves named as the card's tiles name it. Nothing where it wears no sign, and nothing where no work can
 * travel it (a relation; an end that takes no part in a run): the signs are the drawn connector's, and would
 * say "Taken when" under a sentence that says nothing travels.
 */
export function takenWords(line: Line): string {
  const { signs } = connectorLook(line.edge.id)
  return line.travels && signs ? lineSentence(signs, shapeName(line.from), line.graph) : ''
}
