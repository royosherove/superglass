import type { Vec3 } from '../model/types'
import { freehandLine, type LineLook } from './line'
import { chance, seedOf } from './seed'

/** The look of an edge in space, beside the look of every line (`FREEHAND`). */
const EDGE = {
  /** An edge shorter than this is drawn calmer, so that a low shape keeps its corners. */
  short: 40,
  /** The share of its push that a short edge keeps. */
  shortCalm: 0.5,
} as const

/** Numbers a cubic in space: x0 y0 z0 x1 y1 z1 x2 y2 z2 x3 y3 z3. */
export const CUBIC_IN_SPACE = 12

/**
 * The share of each of its two pushes across that an edge keeps: with it the two together reach as far as the
 * one push of a line on the ground does, and no further.
 */
const SHARE = Math.SQRT1_2

const NOTHING = new Float64Array(0)

/**
 * The two unit directions across a unit direction, square to it and to each other. For an upright they are the
 * two ground axes: x, then z. An edge that leans takes the ground axis that it follows less, made square to
 * it, and then the direction square to both.
 */
function acrossOf(x: number, y: number, z: number): readonly [Vec3, Vec3] {
  const byX = Math.abs(x) <= Math.abs(z)
  const follows = byX ? x : z
  const scale = 1 / Math.sqrt(1 - follows * follows)
  const first = { x: ((byX ? 1 : 0) - follows * x) * scale, y: -follows * y * scale, z: ((byX ? 0 : 1) - follows * z) * scale }
  return [first, { x: first.y * z - first.z * y, y: first.z * x - first.x * z, z: first.x * y - first.y * x }]
}

/**
 * The edge from A to B in space as a hand draws it: the line by hand, pushed both ways across at once. It is
 * the line routine asked twice over the edge's length, once for each direction across; where a point stands
 * along the edge is the first answer's. The edge runs past both its ends, as a side runs past its corners.
 * Answers a cubic of 12 numbers a pass, the first pass first, by the generator of the shape's id and the
 * number of the edge; the first pass of two is the edge of one pass. A length of nought or a number that is
 * not finite answers nothing and takes no number.
 */
export function freehandEdge(id: string, k: number, a: Vec3, b: Vec3, passes: 1 | 2): Float64Array {
  const length = Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y) + (b.z - a.z) * (b.z - a.z))
  if (!Number.isFinite(length) || length === 0) return NOTHING
  const way = { x: (b.x - a.x) / length, y: (b.y - a.y) / length, z: (b.z - a.z) / length }
  const [first, second] = acrossOf(way.x, way.y, way.z)
  // Both passes are asked for whatever is drawn, so that one generator gives the first pass the same numbers in both.
  const look: LineLook = { passes: 2, calm: length < EDGE.short ? EDGE.shortCalm : 1, over: true }
  const next = chance(seedOf(`${id}|edge|${k}`))
  const byFirst: number[] = []
  const bySecond: number[] = []
  freehandLine(next, 0, 0, length, 0, look, byFirst)
  freehandLine(next, 0, 0, length, 0, look, bySecond)
  const out = new Float64Array(passes * CUBIC_IN_SPACE)
  for (let point = 0; point < out.length / 3; point++) {
    const along = byFirst[point * 2]
    const pushFirst = byFirst[point * 2 + 1] * SHARE
    const pushSecond = bySecond[point * 2 + 1] * SHARE
    out[point * 3] = a.x + way.x * along + first.x * pushFirst + second.x * pushSecond
    out[point * 3 + 1] = a.y + way.y * along + first.y * pushFirst + second.y * pushSecond
    out[point * 3 + 2] = a.z + way.z * along + first.z * pushFirst + second.z * pushSecond
  }
  return out
}
