import { Path, PlaneGeometry, Shape, ShapeGeometry } from 'three'
import type { BufferGeometry } from 'three'
import { BADGE_CORNER } from './badgeLayout'

/**
 * The badge's two pieces, drawn once for a chip of half-side 1 and scaled per shape: the plate, and the mark
 * on it (a rim, and two stacked sheets: "there are layers in here"). The pieces tile the chip, the plate
 * having holes where the mark is, so they lie in one plane without fighting over it at any distance.
 *
 * Both lie flat, facing up, with the top of the mark toward north (−Z), like a label seen from above.
 */

/** Width of the rim, in half-sides. */
const RIM = 0.13
/** The upper sheet: a diamond seen at a slant. Its centre, half-width and half-height, in half-sides. */
const SHEET = { y: 0.2, halfWidth: 0.58, halfHeight: 0.31 }
/** The lower sheet shows as a chevron under the upper one: how far below it, and how thick the stroke is. */
const UNDER = { drop: 0.3, thickness: 0.17 }

type Outline = Array<[number, number]>

/** A rounded square of the given half-side, counter-clockwise. */
function roundedSquare<T extends Path>(path: T, half: number, radius: number): T {
  const r = Math.min(radius, half)
  path.moveTo(half - r, -half)
  path.absarc(half - r, -half + r, r, -Math.PI / 2, 0, false)
  path.absarc(half - r, half - r, r, 0, Math.PI / 2, false)
  path.absarc(-half + r, half - r, r, Math.PI / 2, Math.PI, false)
  path.absarc(-half + r, -half + r, r, Math.PI, Math.PI * 1.5, false)
  path.closePath()
  return path
}

function polygon<T extends Path>(path: T, points: Outline): T {
  points.forEach(([x, y], index) => (index === 0 ? path.moveTo(x, y) : path.lineTo(x, y)))
  path.closePath()
  return path
}

/** The upper sheet. */
function sheetOutline(): Outline {
  const { y, halfWidth, halfHeight } = SHEET
  return [
    [0, y + halfHeight],
    [halfWidth, y],
    [0, y - halfHeight],
    [-halfWidth, y],
  ]
}

/** The edge of the lower sheet: a band that follows the two lower sides of the upper one. */
function underOutline(): Outline {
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

function flat(geometry: BufferGeometry): BufferGeometry {
  return geometry.rotateX(-Math.PI / 2)
}

function buildPlate(): BufferGeometry {
  const plate = roundedSquare(new Shape(), 1 - RIM, BADGE_CORNER - RIM)
  plate.holes.push(polygon(new Path(), sheetOutline()), polygon(new Path(), underOutline()))
  return flat(new ShapeGeometry(plate, 6))
}

function buildMark(): BufferGeometry {
  const rim = roundedSquare(new Shape(), 1, BADGE_CORNER)
  rim.holes.push(roundedSquare(new Path(), 1 - RIM, BADGE_CORNER - RIM))
  return flat(new ShapeGeometry([rim, polygon(new Shape(), sheetOutline()), polygon(new Shape(), underOutline())], 6))
}

/** The chip without its rim and with holes where the mark is. Shared: do not modify or dispose. */
export const BADGE_PLATE = buildPlate()
/** The rim and the mark. Shared: do not modify or dispose. */
export const BADGE_MARK = buildMark()
/** A square of half-side 1, lying flat: what the pointer hits. Shared: do not modify or dispose. */
export const BADGE_TARGET = flat(new PlaneGeometry(2, 2))
