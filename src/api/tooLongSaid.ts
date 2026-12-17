import { DocumentError, LIMITS, parseDocument } from '../model/validate'
import type { WrittenTooLong } from '../model/validate'

/**
 * What is said of a drawing that would be written longer than a drawing file may be: to a batch of operations, at
 * every door that takes one, to a whole drawing that is sent to be saved, wherever one is asked to be saved,
 * exported or written into a starter repository, and by the app where it cannot keep one in the browser. Every
 * sentence ends the same way: how long a drawing file may be and what to do, worded once here.
 */

/** A count as a sentence writes it: 104,857,600. */
const counted = (amount: number): string => amount.toLocaleString('en-US')

const length = ({ characters, moreThan }: WrittenTooLong): string => `${moreThan ? 'more than ' : ''}${counted(characters)} characters long`

const long = (found: WrittenTooLong): string => `${length(found)} as its file is written`

/** How long a drawing file may be. */
const holds = (): string => `, and a drawing file holds ${counted(LIMITS.text)} at the most`

const WHAT_TO_DO = 'Use shorter texts, fewer shapes or story steps, or put part of it into another drawing.'

/** How long a drawing file may be, what came of it (`so`) and what to do. */
const holdsAtTheMost = (so: string): string => `${holds()}, so ${so}. ${WHAT_TO_DO}`

const itsFile = (found: WrittenTooLong): string => `its file would be ${length(found)}`

/** Said to a batch of operations that would leave such a drawing. */
export const batchTooLong = (found: WrittenTooLong): string => `this batch would leave the drawing ${long(found)}${holdsAtTheMost('nothing was changed')}`

/** Said of a whole drawing that was sent to be saved. */
export const drawingTooLong = (found: WrittenTooLong): string => `This drawing would be ${long(found)}${holdsAtTheMost('it was not saved')}`

/** Said of a drawing that was asked to be saved, exported or written into a starter repository as one file: nothing is written. */
export const fileTooLong = (found: WrittenTooLong, done: 'saved' | 'exported' | 'written'): string =>
  `This drawing is too long to be ${done} as one file: ${itsFile(found)}${holdsAtTheMost(`nothing was ${done}`)}`

/**
 * Said by the app after it has said that the browser cannot keep a drawing, in the place of an advice to save,
 * where a save would be refused: what the refusal would say.
 */
export const alsoTooLongToSave = (found: WrittenTooLong): string => `It is also too long to be saved as one file: ${itsFile(found)}${holds()}. ${WHAT_TO_DO}`

/**
 * Said where a drawing was about to be written and the reader of a file would not open it again: what that reader
 * says (`why`), and that the drawing on the disk is what it was: not written by a door, not saved or exported by a person.
 */
export const notWritten = (why: string, done: 'written' | 'saved' | 'exported' = 'written'): string => `${why} Nothing was ${done}.`

/** What the reader of a file says of a text that it would not open again; nothing of a text that it opens. */
export function readerRefuses(text: string): string | undefined {
  try {
    parseDocument(text)
    return undefined
  } catch (error) {
    if (error instanceof DocumentError) return error.message
    throw error
  }
}
