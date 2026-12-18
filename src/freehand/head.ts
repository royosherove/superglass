import { FREEHAND, freehandLine } from './line'
import { chance, seedOf } from './seed'

/** The end of a connector at which a head stands: a word of the head's seed text. */
export type HeadEnd = 'start' | 'end'

/** The two strokes of a head: the letter of each in its seed text, and the side to which it turns off the line. */
const STROKES = [
  ['a', 1],
  ['b', -1],
] as const

/**
 * An open arrowhead as a hand draws it, lying level: two strokes from the tip backwards, each turned
 * `FREEHAND.headTurn` degrees off the line to its own side and `length` long, each a free line of two passes.
 * `alongX` and `alongZ` say which way the head points and need not be of length 1. Answers 4 cubics of 8 numbers
 * (x0 z0 x1 z1 x2 z2 x3 z3): the two passes of the first stroke, then those of the second. A pen of one pass
 * (`passes`) answers 2: the first pass of each stroke. A direction or a length of nought, or a number that is
 * not finite: no cubic.
 */
export function freehandHead(id: string, end: HeadEnd, tipX: number, tipZ: number, alongX: number, alongZ: number, length: number, passes: 1 | 2 = 2): Float64Array {
  const pointing = Math.sqrt(alongX * alongX + alongZ * alongZ)
  if (![tipX, tipZ, pointing, length].every(Number.isFinite) || pointing === 0 || length <= 0) return new Float64Array(0)
  const backX = (-alongX / pointing) * length
  const backZ = (-alongZ / pointing) * length
  const cubics: number[] = []
  for (const [letter, side] of STROKES) {
    const endX = tipX + backX * FREEHAND.headCosine - side * backZ * FREEHAND.headSine
    const endZ = tipZ + backZ * FREEHAND.headCosine + side * backX * FREEHAND.headSine
    freehandLine(chance(seedOf(`${id}|head|${end}|${letter}`)), tipX, tipZ, endX, endZ, { passes, calm: FREEHAND.headCalm }, cubics)
  }
  return Float64Array.from(cubics)
}
