import type { Vec2 } from '../model/types'
import { FREEHAND, freehandLine, freehandSides } from './line'
import { freehandLoop } from './loop'
import { chance, seedOf } from './seed'

/** The most rings of one shape that are drawn by hand; a shape of more is drawn exact. */
export const OUTLINE_RINGS = 4

/** The word of a seed text that says how a ring is drawn. */
const DRAWN_AS = { sides: 'side', round: 'loop' } as const

/** The two passes over one ring, each as cubics of 8 numbers. */
interface Passes {
  first: number[]
  second: number[]
}

/**
 * One ring by hand. A ring of a few points is drawn side by side, each side by `<sides>|<its place>`; a ring
 * of more is a loop, each pass by `<loop>|<the pass>`. Null where the pen gives nothing.
 */
function ringByHand(sides: string, loop: string, ring: readonly Vec2[], passes: 1 | 2, calm: number): Passes | null {
  if (!Number.isFinite(calm) || calm < 0) return null
  const held = Math.min(1, calm)
  // A ring that names its first point again at its end is the ring without it.
  const last = ring[ring.length - 1]
  const open = ring.length > 1 && last !== undefined && last.x === ring[0]!.x && last.z === ring[0]!.z ? ring.slice(0, -1) : ring
  if (open.length < 3) return null

  const first: number[] = []
  const second: number[] = []
  if (open.length <= FREEHAND.sides) {
    freehandSides(sides, open, passes, held, first)
    // The sides come as the first pass of every side, then the second pass of every side.
    if (passes === 2) second.push(...first.splice(first.length / 2))
  } else {
    freehandLoop(open, chance(seedOf(`${loop}|1`)), false, held, first)
    if (passes === 2) freehandLoop(open, chance(seedOf(`${loop}|2`)), true, held, second)
  }
  return first.length > 0 ? { first, second } : null
}

/**
 * A closed ring as a hand draws it, handed in clean: the first pass, then the second where two are asked.
 * Cubics of 8 numbers each (x0 z0 x1 z1 x2 z2 x3 z3). The same text and ring give the same line, always.
 * `calm` is the share of its push that the pen keeps, from 0 to 1.
 *
 * Empty where the ring has under 3 points, a number is not finite or the calm is no share: the caller then
 * draws the ring exact.
 */
export function freehandRing(seedText: string, ring: readonly Vec2[], passes: 1 | 2, calm = 1): Float64Array {
  const drawn = ringByHand(seedText, seedText, ring, passes, calm)
  return drawn ? Float64Array.from([...drawn.first, ...drawn.second]) : new Float64Array(0)
}

/**
 * The outline of a shape as a hand draws it. `rings` are its clean outlines in the shape's own frame (its
 * middle at the origin, not turned), so a shape that is moved or turned keeps every curve. `id` is the
 * shape's: a side is seeded by `<id>|side|<ring>|<its place>`, a pass of a loop by `<id>|loop|<ring>|<pass>`.
 * Cubics of 8 numbers each; the first pass of every ring comes before the second pass of any, so the line of
 * one pass is the head of the line of two.
 *
 * Empty for no ring, for more than `OUTLINE_RINGS`, and where one ring cannot be drawn: a shape is drawn by
 * hand whole or exact whole.
 */
export function freehandOutline(id: string, rings: readonly (readonly Vec2[])[], passes: 1 | 2): Float64Array {
  if (rings.length === 0 || rings.length > OUTLINE_RINGS) return new Float64Array(0)
  const first: number[] = []
  const second: number[] = []
  for (let r = 0; r < rings.length; r++) {
    const drawn = ringByHand(`${id}|${DRAWN_AS.sides}|${r}`, `${id}|${DRAWN_AS.round}|${r}`, rings[r]!, passes, 1)
    if (!drawn) return new Float64Array(0)
    first.push(...drawn.first)
    second.push(...drawn.second)
  }
  return Float64Array.from([...first, ...second])
}

/**
 * One free stroke from A to B as a hand draws it: one pass, a cubic of 8 numbers, that does not run past its
 * ends. Empty for a stroke of no length or a number that is not finite.
 */
export function freehandStroke(seedText: string, ax: number, az: number, bx: number, bz: number, calm = 1): Float64Array {
  const out: number[] = []
  freehandLine(chance(seedOf(seedText)), ax, az, bx, bz, { passes: 1, calm }, out)
  return Float64Array.from(out)
}
