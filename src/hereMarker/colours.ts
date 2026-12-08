import { isDark, selectionColor } from '../model/colors'
import type { Swatch } from '../model/defaults'
import type { AutoColor, Color } from '../model/types'
import { MARK_COLOURS } from '../workMark/colours'

/**
 * The colours of the marker on what is selected. The canvas is the DRAWING's and the marker's colour the
 * PERSON's, so no colour can be promised to stand off the canvas by itself: every marker wears two rims round
 * its colour, a white one and a dark one, and the outer is the one that stands off the canvas in hand.
 */

/** The work's colours a marker would be taken for something else in: green is the ring of a shape at work, brick red is near a breakpoint's mark. */
const MEAN_SOMETHING_ELSE: readonly string[] = ['green', 'brick']

/** The colours offered first. A person may still type any code. */
export const READY_COLOURS: readonly Swatch[] = MARK_COLOURS.filter(({ id }) => !MEAN_SOMETHING_ELSE.includes(id))

export const RIM_WHITE: Color = '#ffffff'
export const RIM_DARK: Color = '#0b1728'

/** The colour a marker is painted in on a canvas: the person's own, or for `'auto'` the selection's there, so that the marker and the outline say one thing. */
export function colourOn(colour: AutoColor, canvas: Color): Color {
  return colour === 'auto' ? selectionColor(canvas) : colour
}

/** The two rims round a marker on a canvas: the outer stands off the canvas, the inner off the outer. */
export function rimsOn(canvas: Color): { outer: Color; inner: Color } {
  return isDark(canvas) ? { outer: RIM_WHITE, inner: RIM_DARK } : { outer: RIM_DARK, inner: RIM_WHITE }
}
