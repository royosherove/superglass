import { markOf } from './unseenMarks'

/** The name "Payments" as a paste may bring it, 13 units long: a word joiner inside it, two letters of the tag block after it. */
export const PAYMENTS_WITH_MARKS: string = ['Pay', markOf(0x2060), 'ments', markOf(0xe0041), markOf(0xe0042)].join('')

/** A name of nothing but letters that nobody sees: a word joiner and a letter of the tag block. */
export const MARKS_ALONE: string = [markOf(0x2060), markOf(0xe0041)].join('')
