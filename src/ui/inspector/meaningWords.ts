import { capital } from '../../factory/story/captions'
import { meaningReads } from '../../model/lineMeaning'
import type { LineMeaning } from '../../model/lineMeaning'

/*
 * The words of the row that says what a connector means of its two shapes, each made from the table of the
 * words (src/model/lineMeaning.ts).
 */

/** The name of the row of a word. */
export const meaningLabel = (word: LineMeaning): string => capital(word)

/** Which way a word reads on a connector, as a sentence that names no shape. */
export const meaningSentence = (word: LineMeaning): string => `${capital(meaningReads(word, 'its start', 'its end'))}.`

/** What AI factory adds while every selected connector is a relation in a run. */
export const NOTHING_TRAVELS = 'In a run nothing travels along it.'
