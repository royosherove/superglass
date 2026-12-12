import { cutTo } from '../model/line'

/** The mark at the end of a word that was cut: three dots as one mark. */
const CUT = '…'

/** A word as it stands where it is no longer than `longest`; else its first `kept` characters and the mark of a cut. */
export const cutMarked = (word: string, longest: number, kept = longest): string => (word.length > longest ? `${cutTo(word, kept)}${CUT}` : word)
