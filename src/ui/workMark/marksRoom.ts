import { LEGEND_LINE, LEGEND_WAITS_ROW } from '../factory/legendContent'

/**
 * The room of the legend's marks where the card holds more than the stage leaves it:
 * a person who marked a shape follows its work by the line that says where a colour comes from, so the marks
 * stand whole in rows of their own, and the block of what work waits for is one row before a mark is hidden.
 */

/** One row of marks where they stand close, in px: the height of a tile's small picture (MarkTile.tsx). */
export const MARK_ROW_HEIGHT = 16
/** The rows the marks take at the most where the card is short of room: what the lens lists keeps the rest. */
export const MARK_ROWS_MOST = 3

/**
 * How many rows of marks a room this tall holds under the title's line, with the block of what work waits for
 * as its one row: none where a view's card leaves the legend those two alone (the marks are then counted on
 * the title's line).
 */
export function marksRows(room: number): number {
  return Math.max(0, Math.min(MARK_ROWS_MOST, Math.floor((room - LEGEND_LINE - LEGEND_WAITS_ROW) / MARK_ROW_HEIGHT)))
}

/** One line of what the lens lists, in px: with less room than this it would be a strip that names nothing. */
export const LIST_LINE = 24

/**
 * Whether a room this tall still holds a line of what the lens lists, with the marks in `rows` rows under it:
 * where it does not, that list is not drawn (as it is not where the block of what work waits for is one row
 * under the title's line), and what the lens finds is still on the stage.
 */
export function listFitsWithMarks(room: number, rows: number): boolean {
  return room - LEGEND_LINE - LEGEND_WAITS_ROW - rows * MARK_ROW_HEIGHT >= LIST_LINE
}

/** Where a mark's line was laid out: its upper edge and its right edge, from the list's own. */
export interface MarkBox {
  top: number
  right: number
}

/**
 * How many of the marks, in their order, are shown whole in `rows` rows of a list `width` wide. All of them
 * where they fit; else those of the rows that fit which leave the end of the last row free for the count of
 * the rest (`more` px wide with its gap), so that no mark is drawn cut and none is left out unsaid.
 */
export function marksShown(boxes: readonly MarkBox[], rows: number, width: number, more: number): number {
  const fits = boxes.filter((box) => box.top < rows * MARK_ROW_HEIGHT - 0.5).length
  if (fits === boxes.length) return fits
  const last = (rows - 1) * MARK_ROW_HEIGHT - 0.5
  let shown = fits
  while (shown > 0 && boxes[shown - 1].top > last && boxes[shown - 1].right > width - more) shown -= 1
  return shown
}
