import type { StatesKey } from '../../cornerMark/key'

/**
 * The room the stage has for the card "States": how tall the card may be so that it lies on nothing that
 * floats above it in its column (the card of the open view, which reaches far down in a low window), and the
 * key cut to the lines that such a room holds. Pure: StatesCard.tsx measures and asks here.
 */

/** A box on the stage, from the upper left corner of the stage. */
export interface StageBox {
  left: number
  top: number
  right: number
  bottom: number
}

/** The widest the card is, in px: its column of the stage. The sheet says the same number (states.css). */
export const CARD_WIDTH = 240
/** Kept between the card and whatever else floats on the stage, and between the stage's upper edge and the card. */
export const CARD_GAP = 8

/**
 * How tall the card may be. `lower`: its lower edge, which never moves. `left`: its left edge. `others`: what
 * the card ends under (the card of the open view), where it stands in the card's column and begins above
 * its lower edge. `kept`: the room that is left free above the card for what stands on top of it (the legend).
 */
export function cardRoom(lower: number, left: number, others: readonly StageBox[], kept: number): number {
  const above = others.filter((box) => box.right > left && box.left < left + CARD_WIDTH && box.bottom > box.top && box.top < lower)
  const top = Math.max(0, ...above.map((box) => Math.min(box.bottom, lower)))
  return lower - top - CARD_GAP - kept
}

/**
 * The key as a card of so many lines shows it: all of it where it has the room, otherwise its first rows and
 * one line that counts every state that has no row. Null where the room holds not even one row and that line:
 * the card is away then, and lies on nothing.
 */
export function keyWithRoom(key: StatesKey, lines: number): StatesKey | null {
  if (key.rows.length + (key.more > 0 ? 1 : 0) <= lines) return key
  if (lines < 2) return null
  const rows = key.rows.slice(0, Math.floor(lines) - 1)
  return { rows, more: key.more + key.rows.length - rows.length }
}
