import type { EdgeItem, EdgeStyle, ID } from '../../model/types'

/*
 * The style of a connector keeps one word of movement, so a line moves in one way at a time: its dashes travel or
 * its glow pulses. Each of the two rows of the panel has one of the two words. Both ask here what they read of a
 * connector and whose word their "Off" takes off, so that the two can never disagree.
 */

/** The word that makes the dashes of a line travel. */
export const DASHES_TRAVEL = 'march'

/** The word that makes the glow of a line pulse. */
export const GLOW_PULSES = 'pulse'

/** The word of a row. */
export type RowWord = typeof DASHES_TRAVEL | typeof GLOW_PULSES

const wordOfTheOtherRow = (word: RowWord): RowWord => (word === DASHES_TRAVEL ? GLOW_PULSES : DASHES_TRAVEL)

/** What the row of a word reads of one connector: it moves by that word; it does not; or it says a word of neither row. */
export type ReadByRow = 'moves so' | 'stands so' | 'another word'

/** A connector that says no word, or the word of the other row, stands as far as this row goes. */
export function readByRow(style: Pick<EdgeStyle, 'animate'>, word: RowWord): ReadByRow {
  if (style.animate === word) return 'moves so'
  return style.animate === undefined || style.animate === wordOfTheOtherRow(word) ? 'stands so' : 'another word'
}

/**
 * What the row of a word reads of all these connectors: what it reads of each where that is the same for all,
 * and for another word only where it is one word; else they differ.
 */
export function readOfAll(edges: readonly EdgeItem[], word: RowWord): ReadByRow | 'differ' {
  const readings = new Set(edges.map((edge) => readByRow(edge.style, word)))
  const [reading] = readings
  if (readings.size !== 1) return 'differ'
  return reading === 'another word' && new Set(edges.map((edge) => edge.style.animate)).size > 1 ? 'differ' : reading
}

/** The connectors whose word "Off" of the row of a word takes off: every one that says a word, but the word of the other row. */
export function losesItsWord(edges: readonly EdgeItem[], word: RowWord): ID[] {
  return edges.filter((edge) => readByRow(edge.style, word) !== 'stands so').map((edge) => edge.id)
}
