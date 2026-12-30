import { Path, PlaneGeometry, Shape, ShapeGeometry } from 'three'
import type { BufferGeometry } from 'three'
import { CHIP_CORNER, CHIP_RIM, lowerSheet, upperSheet } from '../../cornerMark/insideChip'
import type { ChipOutline } from '../../cornerMark/insideChip'

/**
 * The badge's two pieces, drawn once for a chip of half-side 1 and scaled per shape: the plate, and the mark
 * on it (a rim, and two stacked sheets: "there are layers in here"). The pieces tile the chip, the plate
 * having holes where the mark is, so they lie in one plane without fighting over it at any distance.
 *
 * Both lie flat, facing up, with the top of the mark toward north (−Z), like a label seen from above.
 */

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

function polygon<T extends Path>(path: T, points: ChipOutline): T {
  points.forEach(([x, y], index) => (index === 0 ? path.moveTo(x, y) : path.lineTo(x, y)))
  path.closePath()
  return path
}

function flat(geometry: BufferGeometry): BufferGeometry {
  return geometry.rotateX(-Math.PI / 2)
}

function buildPlate(): BufferGeometry {
  const plate = roundedSquare(new Shape(), 1 - CHIP_RIM, CHIP_CORNER - CHIP_RIM)
  plate.holes.push(polygon(new Path(), upperSheet()), polygon(new Path(), lowerSheet()))
  return flat(new ShapeGeometry(plate, 6))
}

function buildMark(): BufferGeometry {
  const rim = roundedSquare(new Shape(), 1, CHIP_CORNER)
  rim.holes.push(roundedSquare(new Path(), 1 - CHIP_RIM, CHIP_CORNER - CHIP_RIM))
  return flat(new ShapeGeometry([rim, polygon(new Shape(), upperSheet()), polygon(new Shape(), lowerSheet())], 6))
}

/** The chip without its rim and with holes where the mark is. Shared: do not modify or dispose. */
export const BADGE_PLATE = buildPlate()
/** The rim and the mark. Shared: do not modify or dispose. */
export const BADGE_MARK = buildMark()
/** A square of half-side 1, lying flat: what the pointer hits. Shared: do not modify or dispose. */
export const BADGE_TARGET = flat(new PlaneGeometry(2, 2))
