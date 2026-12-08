import { flattenElement, pointInRing, toRegions } from '../flatten'
import type { Point } from '../flatten'
import type { Artwork } from '../parse'

/**
 * How far the middle of a picture's bulk stands from the middle of its box, in the picture's own units (x to the
 * right, y down).
 *
 * The bulk is what a person reads as the picture's body: of everything the picture fills, the rows that are at
 * least half as wide as its widest row and the columns at least half as tall as its tallest. An antenna, an ear,
 * a tail or a small sign beside the body fills less than that and falls out, whether it is drawn as a part of
 * its own or in one line with the body.
 */
export function bulkOffMiddle(art: Artwork): Point {
  const filled = filledCells(art)
  const rows = fullEnough(filled.map((row) => row.filter(Boolean).length))
  const columns = fullEnough(filled[0].map((_, x) => filled.filter((row) => row[x]).length))
  return { x: (columns.from + columns.to) / 2 - art.width / 2, y: (rows.from + rows.to) / 2 - art.depth / 2 }
}

/** The picture's box as cells one unit a side, row by row: true where the middle of a cell is filled. */
function filledCells(art: Artwork): boolean[][] {
  const cells = Array.from({ length: Math.ceil(art.depth) }, () => new Array<boolean>(Math.ceil(art.width)).fill(false))
  for (const element of art.elements) {
    if (element.fill === null) continue
    for (const region of toRegions(flattenElement(element.tag, element.geometry), element.fillRule)) {
      cells.forEach((row, y) =>
        row.forEach((_, x) => {
          const middle = { x: x + 0.5, y: y + 0.5 }
          if (pointInRing(region.outer, middle) && !region.holes.some((hole) => pointInRing(hole, middle))) row[x] = true
        }),
      )
    }
  }
  return cells
}

/** Where the lines begin and end that hold at least half of what the fullest line holds (`counts`: one a line). */
function fullEnough(counts: readonly number[]): { from: number; to: number } {
  const half = Math.max(...counts) / 2
  const lines = counts.flatMap((count, at) => (count > 0 && count >= half ? [at] : []))
  return lines.length ? { from: lines[0], to: lines[lines.length - 1] + 1 } : { from: 0, to: counts.length }
}
