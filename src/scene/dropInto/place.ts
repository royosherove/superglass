import type { Box } from '../factory/plateLayout'
import { overlaps } from '../factory/tagRules'
import { easeOut } from '../stage/math'

/**
 * The measures of an offer on the stage, pure: how far the frame stands outside its shape at each moment, and
 * where the words stand by it.
 */

/** How far outside the shape the frame stands once it has grown, in px. */
export const FRAME_PX = 8
/** How long the frame takes to grow from the shape's outline, in ms. */
export const DROP_GROW_MS = 150
/** After a drop went inside: how long the frame takes to close onto the shape that took it, in ms. */
export const DROP_SETTLE_MS = 150
/** After a drop went inside: how long the mark of a diagram stays lit on that shape, in ms. */
export const DROP_LIT_MS = 600
/** How far the words keep from the frame, in px. */
const WORDS_CLEAR_PX = 8
/** How far the words keep from the stage's sides, in px. */
const STAGE_EDGE_PX = 4

/** A box of the stage, in px from its top left corner. */
export interface StageBox {
  left: number
  top: number
  right: number
  bottom: number
}

/**
 * How far outside its shape the frame stands `ms` after it began, in px; null where it is no longer drawn. While
 * an offer shows it grows from the outline and stays; after a drop (`closing`) it closes onto the outline and is
 * gone. Where less motion is asked it is whole at once and gone at once.
 */
export function frameReach(ms: number, closing: boolean, lessMotion: boolean): number | null {
  if (closing) return lessMotion || ms >= DROP_SETTLE_MS ? null : FRAME_PX * (1 - easeOut(Math.max(0, ms) / DROP_SETTLE_MS))
  return lessMotion || ms >= DROP_GROW_MS ? FRAME_PX : FRAME_PX * easeOut(Math.max(0, ms) / DROP_GROW_MS)
}

/**
 * Where the words stand: over the frame and clear of it, centred on it, inside the stage; under it where the
 * stage has no room over it (its top, or a bar of the interface, is in the way). Never on the frame.
 */
export function wordsPlace(frame: StageBox, size: { width: number; height: number }, stage: { width: number; height: number }, bars: readonly Box[]): { left: number; top: number } {
  const most = Math.max(STAGE_EDGE_PX, stage.width - size.width - STAGE_EDGE_PX)
  const left = Math.min(most, Math.max(STAGE_EDGE_PX, (frame.left + frame.right) / 2 - size.width / 2))
  const over = frame.top - WORDS_CLEAR_PX - size.height
  const room = over >= STAGE_EDGE_PX && !bars.some((bar) => overlaps(bar, { x: left, y: over, ...size }))
  return { left, top: room ? over : frame.bottom + WORDS_CLEAR_PX }
}
