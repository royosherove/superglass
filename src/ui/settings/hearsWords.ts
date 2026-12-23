/**
 * The part of Settings that says how the app hears: its id among Settings' parts and its heading. This file draws
 * nothing and reads none of the parts, so that a door can name the part without the list of them.
 */

/** The part's id among Settings' parts. */
export const HEARS_PART_ID = 'appHears'

/** The part's heading: the words that the rows behind it and their command have. */
export { HEARS_TITLE } from '../voice/hearing/words'
