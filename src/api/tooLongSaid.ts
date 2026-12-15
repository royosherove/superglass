import { LIMITS } from '../model/validate'
import type { WrittenTooLong } from '../model/validate'

/**
 * What is said of a drawing that would be written longer than a drawing file may be: to a batch of operations, at
 * every door that takes one, and to a whole drawing that is sent to be saved. Both sentences end the same way:
 * how long a drawing file may be and what to do, worded once here.
 */

/** A count as a sentence writes it: 104,857,600. */
const counted = (amount: number): string => amount.toLocaleString('en-US')

const long = ({ characters, moreThan }: WrittenTooLong): string => `${moreThan ? 'more than ' : ''}${counted(characters)} characters long as its file is written`

/** How long a drawing file may be, what came of it (`so`) and what to do. */
const holdsAtTheMost = (so: string): string =>
  `, and a drawing file holds ${counted(LIMITS.text)} at the most, so ${so}. Use shorter texts, fewer shapes or story steps, or put part of it into another drawing.`

/** Said to a batch of operations that would leave such a drawing. */
export const batchTooLong = (found: WrittenTooLong): string => `this batch would leave the drawing ${long(found)}${holdsAtTheMost('nothing was changed')}`

/** Said of a whole drawing that was sent to be saved. */
export const drawingTooLong = (found: WrittenTooLong): string => `This drawing would be ${long(found)}${holdsAtTheMost('it was not saved')}`
