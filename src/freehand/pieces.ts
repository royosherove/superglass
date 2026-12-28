import { CUBIC, FREEHAND } from './line'

/** The most pieces a cubic is cut into, whatever is asked for. */
const MOST_PIECES = 64

/** Whether cubic `at` begins where the cubic before it ends, to the bit. */
export function goesOn(cubics: Float64Array, at: number): boolean {
  const start = at * CUBIC
  return cubics[start - 2] === cubics[start] && cubics[start - 1] === cubics[start + 1]
}

/** The cubics from `first` up to `end`, which go on from one another, as one line x z x z ...: the ends of every cubic as they are, `pieces - 1` points between them. */
function strokeOf(cubics: Float64Array, first: number, end: number, pieces: number): Float64Array {
  const line = new Float64Array(((end - first) * pieces + 1) * 2)
  line[0] = cubics[first * CUBIC]
  line[1] = cubics[first * CUBIC + 1]
  let at = 2
  for (let cubic = first; cubic < end; cubic++) {
    const start = cubic * CUBIC
    for (let piece = 1; piece < pieces; piece++) {
      const t = piece / pieces
      const s = 1 - t
      const weights = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]
      for (const axis of [0, 1]) line[at++] = weights[0] * cubics[start + axis] + weights[1] * cubics[start + 2 + axis] + weights[2] * cubics[start + 4 + axis] + weights[3] * cubics[start + 6 + axis]
    }
    line[at++] = cubics[start + 6]
    line[at++] = cubics[start + 7]
  }
  return line
}

/**
 * Cubics (8 numbers each: x0 z0 x1 z1 x2 z2 x3 z3) as strokes of straight pieces, each a line x z x z ...
 * Every cubic is cut into `each` pieces, from 1 to 64; cubics that share an end point to the bit are one
 * stroke. Numbers past the last whole cubic are not read.
 */
export function strokesOf(cubics: Float64Array, each: number = FREEHAND.pieces): Float64Array[] {
  const pieces = each >= 1 ? Math.floor(Math.min(each, MOST_PIECES)) : 1
  const count = Math.floor(cubics.length / CUBIC)
  const strokes: Float64Array[] = []
  let first = 0
  for (let end = 1; end <= count; end++) {
    if (end < count && goesOn(cubics, end)) continue
    strokes.push(strokeOf(cubics, first, end, pieces))
    first = end
  }
  return strokes
}
