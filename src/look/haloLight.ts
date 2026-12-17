import { isDark, parseHex } from '../model/colors'
import type { Color } from '../model/types'
import { HALO_HUE_LEAST } from './glow'

/** How much of a hue a colour has, 0 (black, grey, white) … 1: how far its strongest channel lies from its weakest. */
function hueOf(ink: Color): number {
  const { r, g, b } = parseHex(ink)
  return (Math.max(r, g, b) - Math.min(r, g, b)) / 255
}

/**
 * True where a halo in the colour `ink` reads as light on `canvas`: on a dark canvas always; on a light one for
 * ink that is not dark (`isDark`, the rule that the ink of a page goes by) and for dark ink with a hue of its
 * own (`HALO_HUE_LEAST`), which glows in its colour. Dark ink with no hue round a thing on a light canvas reads
 * as a shadow or a smudge, so such a thing wears no halo there.
 */
export function haloReadsAsLight(ink: Color, canvas: Color): boolean {
  return isDark(canvas) || !isDark(ink) || hueOf(ink) >= HALO_HUE_LEAST
}
