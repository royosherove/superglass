import type { DashStyle, EdgeStyle } from '../model/types'

/**
 * Whether the dashes of a connector travel, as far as its drawing says: the word `animate` of its style and its
 * dashes. The stage asks here and adds the reasons of the moment (../scene/edges/march.ts). Types alone are
 * imported, so that whatever reads a drawing may ask.
 */

/** The words of `animate` that this build draws. Any other word is kept as it is written and its line stands. */
export const DRAWN_WORDS: readonly string[] = ['march']

/** Whether this build draws the word: to the letter, so a word in capitals or of a later build is not drawn. */
export const drawsWord = (word: unknown): boolean => typeof word === 'string' && DRAWN_WORDS.includes(word)

/** Whether a line of this dash has dashes or dots that can travel. */
export const hasDashes = (dash: DashStyle): boolean => dash === 'dashed' || dash === 'dotted'

/** Why the dashes of a connector stand whatever the moment: the first of these that holds. */
export type StandsByDrawing = 'no word' | 'word not drawn' | 'no dashes'

/** Null where the dashes of a connector of this style travel by its drawing; else why they stand. */
export function standsByDrawing(style: Pick<EdgeStyle, 'animate' | 'dash'>): StandsByDrawing | null {
  if (style.animate === undefined) return 'no word'
  if (!drawsWord(style.animate)) return 'word not drawn'
  return hasDashes(style.dash) ? null : 'no dashes'
}
