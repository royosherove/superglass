
/**
 * Where each row of the palette sits, so that only the rows near the visible part of the list need to exist
 * in the page. The list can hold every command there is; drawing them all on each keystroke is what would
 * make it sluggish.
 */

export const ROW_HEIGHT = 32
export const HEADING_HEIGHT = 30
/** Empty space above the first row and below the last one. */
export const LIST_PADDING = 4
/** The height the list has in a window that leaves it its whole room: what it is taken to have before it has been measured. */
export const FIRST_VIEWPORT = 408
/** How many command rows stand whole in that height: what a person sees of a search before they scroll. */
export const ROWS_AT_ONCE = Math.floor((FIRST_VIEWPORT - LIST_PADDING) / ROW_HEIGHT)
/** Rows this far (in pixels) above and below the visible part are drawn as well, so scrolling never shows a gap. */
const OVERSCAN = 240

export interface ListLayout {
  /** The top of each row, in pixels from the top of the list. */
  tops: number[]
  heights: number[]
  /** The height of the whole list, with the line at its end where there is one. */
  total: number
}

/**
 * @param lineAtEnd true where the list ends with a line that is no row: it has the height of a heading
 */
export function layoutRows(rows: readonly { type: string }[], lineAtEnd = false): ListLayout {
  const tops: number[] = []
  const heights: number[] = []
  let y = LIST_PADDING
  for (const row of rows) {
    const height = row.type === 'heading' ? HEADING_HEIGHT : ROW_HEIGHT
    tops.push(y)
    heights.push(height)
    y += height
  }
  return { tops, heights, total: rows.length === 0 ? 0 : y + (lineAtEnd ? HEADING_HEIGHT : 0) + LIST_PADDING }
}

/** The rows to draw for a scroll position: indices from `start` up to, not including, `end`. */
export function visibleRange(layout: ListLayout, scrollTop: number, viewport: number): { start: number; end: number } {
  const from = scrollTop - OVERSCAN
  const to = scrollTop + viewport + OVERSCAN
  const count = layout.tops.length
  let start = 0
  while (start < count && layout.tops[start] + layout.heights[start] < from) start++
  let end = start
  while (end < count && layout.tops[end] <= to) end++
  return { start, end }
}

/**
 * The scroll position that brings row `index` fully into view, moving as little as possible. A row directly
 * under a heading brings the heading along, so scrolling up never hides which group the top row belongs to, and
 * the last row brings along what stands under it, so the list comes to rest at its very end.
 */
export function scrollToReveal(
  layout: ListLayout,
  rows: readonly { type: string }[],
  index: number,
  scrollTop: number,
  viewport: number,
): number {
  if (index < 0 || index >= rows.length) return scrollTop
  const underHeading = index > 0 && rows[index - 1].type === 'heading'
  // The padding counts as part of the first and the last row, so the list comes to rest at its very ends.
  const top = (underHeading ? layout.tops[index - 1] : layout.tops[index]) - LIST_PADDING
  const bottom = index === rows.length - 1 ? layout.total : layout.tops[index] + layout.heights[index] + LIST_PADDING
  if (top < scrollTop) return top
  if (bottom > scrollTop + viewport) return Math.min(top, bottom - viewport)
  return scrollTop
}

/** The index of the row that covers the height `y` (pixels from the top of the list), or -1 between rows or outside. */
export function rowAt(layout: ListLayout, y: number): number {
  let low = 0
  let high = layout.tops.length - 1
  while (low <= high) {
    const mid = (low + high) >> 1
    if (y < layout.tops[mid]) high = mid - 1
    else if (y >= layout.tops[mid] + layout.heights[mid]) low = mid + 1
    else return mid
  }
  return -1
}
