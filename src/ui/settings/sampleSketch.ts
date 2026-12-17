import { inkFor } from '../../model/colors'
import { SKETCH_CANVAS } from './zoneWallSketch'

/** The size of a small still picture of a choice, in pixels of the page. */
export const SAMPLE = { width: 240, height: 72 } as const

/** What a sample is drawn with: the colour that reads on the canvas of a new drawing. */
export const SAMPLE_INK = inkFor(SKETCH_CANVAS)

/** How far the far edge of a sheet stands to the right of its near edge, and how deep a sheet is, seen from a little above. */
const SHEET = { lean: 16, deep: 20 } as const

/** The outline of a sheet seen from a little above: `left` and `right` are the ends of its near edge, `top` is its far edge. */
export const sheetOutline = (left: number, right: number, top: number): string =>
  `M${left + SHEET.lean} ${top}H${right + SHEET.lean}L${right} ${top + SHEET.deep}H${left}Z`

/** The one word of a sample of a text size. */
export const SAMPLE_WORD = 'Order'
