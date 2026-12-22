import { EXPLAIN_LIMITS } from '../../model/explanationRead'
import { LIMITS } from '../../model/validate'
import { pictureTroubles } from '../explain/words'
import { TAKEN_UP_AT_MOST } from './noteDocHand'
import { TEXT_WAS_LONGER } from './noteDocWords'

/** A text as the field holds it, and whether anything was left out. */
export interface Bounded {
  text: string
  cut: boolean
}

const HOLDS = `A sticky note holds ${LIMITS.label.toLocaleString('en-US')} characters`
/** Under the field while it is full and something more was pasted or typed. */
export const CUT = `${HOLDS}: what came after them was left out.`
/** Under the look after a paste or a drop of a longer text: as many of its characters as a note holds were read. */
export const TEXT_CUT = `${HOLDS}: ${TEXT_WAS_LONGER}`
/** Under the field after a press of a button whose marks have no room in it: the field is as it was. */
export const NO_ROOM = `${HOLDS}: a button's marks would go past them, so nothing was added.`

/** Where a picture that was chosen or pasted did not come in: what the door of pictures says of it (../explain/words.ts), said of a note. */
export const PICTURE_TROUBLES = pictureTroubles('a sticky note')
/** After a picture came for which the note has no place: every picture that it keeps has its line. */
export const NOTE_HAS_AS_MANY = `A sticky note holds ${EXPLAIN_LIMITS.pictures} pictures, so nothing was added. Take out the line of one first.`
/** After more files came at once than the dialog takes up as pictures, while the note still has a place: the files after those are not handed to the door. */
export const REST_NOT_TRIED = `Only the first ${TAKEN_UP_AT_MOST} picture files were tried, so the rest were not added. Add fewer at a time.`
/** What the dialog then says: why the last of the files tried added nothing, where one added nothing, and after it that the rest were not tried. */
export const restNotTried = (why: string | null): string => (why === null ? REST_NOT_TRIED : `${why} ${REST_NOT_TRIED}`)

const isFirstHalf = (unit: number): boolean => unit >= 0xd800 && unit <= 0xdbff

/**
 * What the field keeps of a text: as many characters as a label holds, at the most, and never the first half
 * alone of a character that is written as two. The marks' reader is handed what this returns and nothing longer.
 */
export function withinBound(text: string): Bounded {
  if (text.length <= LIMITS.label) return { text, cut: false }
  const end = isFirstHalf(text.charCodeAt(LIMITS.label - 1)) ? LIMITS.label - 1 : LIMITS.label
  return { text: text.slice(0, end), cut: true }
}
