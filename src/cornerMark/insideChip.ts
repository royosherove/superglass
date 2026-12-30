/**
 * The chip on a shape that opens a diagram inside, as numbers that every painter reads: a rounded square with a rim,
 * and on it two stacked sheets ("there are layers in here"). Its half-side is 1, its middle at 0, 0, y upward.
 */

/** Width of the rim, in half-sides. */
export const CHIP_RIM = 0.13
/** The radius of the chip's own corners, in half-sides. */
export const CHIP_CORNER = 0.36

export type ChipOutline = Array<[number, number]>

/** The upper sheet: a diamond seen at a slant. Its centre, half-width and half-height, in half-sides. */
const SHEET = { y: 0.2, halfWidth: 0.58, halfHeight: 0.31 }
/** The lower sheet shows as a chevron under the upper one: how far below it, and how thick the stroke is. */
const UNDER = { drop: 0.3, thickness: 0.17 }

/** The upper sheet. */
export function upperSheet(): ChipOutline {
  const { y, halfWidth, halfHeight } = SHEET
  return [
    [0, y + halfHeight],
    [halfWidth, y],
    [0, y - halfHeight],
    [-halfWidth, y],
  ]
}

/** The edge of the lower sheet: a band that follows the two lower sides of the upper one. */
export function lowerSheet(): ChipOutline {
  const { y, halfWidth, halfHeight } = SHEET
  const top = y - UNDER.drop
  // The band is `thickness` wide measured across the stroke, so it is this much taller measured straight down.
  const tall = UNDER.thickness * Math.hypot(halfWidth, halfHeight) / halfWidth
  return [
    [-halfWidth, top],
    [0, top - halfHeight],
    [halfWidth, top],
    [halfWidth, top - tall],
    [0, top - halfHeight - tall],
    [-halfWidth, top - tall],
  ]
}
