import type { DashStyle, EdgeStyle } from '../model/types'
import { glowOf } from './glow'
import type { SaysGlow } from './glow'

/**
 * Whether the line of a connector moves, as far as its drawing says: the word `animate` of its style, and what
 * the word moves. `march` makes the dashes of the line travel and `pulse` makes its glow breathe. The stage asks
 * here and adds the reasons of the moment (../scene/edges/march.ts). Beside types it imports the reading of a glow
 * (./glow.ts), which imports nothing, so that whatever reads a drawing may ask.
 */

/** The words of `animate` that this build draws. Any other word is kept as it is written and its line stands. */
export const DRAWN_WORDS: readonly string[] = ['march', 'pulse']

/** Whether this build draws the word: to the letter, so a word in capitals or of a later build is not drawn. */
export const drawsWord = (word: unknown): boolean => typeof word === 'string' && DRAWN_WORDS.includes(word)

/** Whether a line of this dash has dashes or dots that can travel. */
export const hasDashes = (dash: DashStyle): boolean => dash === 'dashed' || dash === 'dotted'

/** Why the line of a connector stands whatever the moment: the first of these that holds. */
export type StandsByDrawing = 'no word' | 'word not drawn' | 'no dashes' | 'no glow'

/** A style as far as its movement goes: the word, the dashes that march moves and the glow that pulse moves. */
type SaysMovement = Pick<EdgeStyle, 'animate' | 'dash'> & SaysGlow

/**
 * Null where the line of a connector of this style moves by its drawing; else why it stands. By the word: the
 * dashes of a line that says `march` travel, and a solid line has none; the glow of a line that says `pulse`
 * breathes, and a line with no glow has none, whatever its dashes.
 */
export function standsByDrawing(style: SaysMovement): StandsByDrawing | null {
  if (style.animate === undefined) return 'no word'
  if (!drawsWord(style.animate)) return 'word not drawn'
  if (style.animate === 'pulse') return glowOf(style) > 0 ? null : 'no glow'
  return hasDashes(style.dash) ? null : 'no dashes'
}

/** By which of the two a connector of this style moves by its drawing: its dashes travel or its glow breathes. Null where it stands. */
export function movesBy(style: SaysMovement): 'march' | 'pulse' | null {
  return standsByDrawing(style) === null ? (style.animate as 'march' | 'pulse') : null
}
