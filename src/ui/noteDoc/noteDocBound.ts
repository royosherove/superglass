import { LIMITS } from '../../model/validate'

/** A text as the field holds it, and whether anything was left out. */
export interface Bounded {
  text: string
  cut: boolean
}

/** Under the field while it is full and something more was pasted or typed. */
export const CUT = `A sticky note holds ${LIMITS.label.toLocaleString('en-US')} characters: what came after them was left out.`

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
