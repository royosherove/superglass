import type { Vec2 } from '../model/types'
import { freehandLine } from './line'
import { chance, seedOf } from './seed'

/*
 * The fill lines of a shape drawn by hand: slanted lines cut to its outline. This file makes the lines and
 * draws nothing: a painter that fills a shape with lines asks here and nowhere else.
 */

/** Every number of the fill lines, in units of the drawing where it is a length. */
export const FILL = {
  /** The slant of a line: 45 degrees, up to the right as seen from above. Its cosine and its sine, both above nought. */
  slantCosine: 0.7071067811865476,
  slantSine: 0.7071067811865476,
  /** Two lines lie this many line widths apart. */
  gapWidths: 5,
  /** The most lines of one shape: on a larger shape they lie a 64th of its span apart. */
  lines: 64,
  /** The most rings of one shape that are filled; a shape of more gets no lines. */
  rings: 4,
  /** The most points that are read of one ring; a ring of more is thinned evenly. */
  points: 2048,
  /** The most pieces that the lines of one shape are cut into; an outline that makes more gets no lines. */
  pieces: 256,
  /** The share of its push that the pen keeps on a fill line. */
  calm: 0.5,
  /** How wide a fill line is drawn, as a share of the width of the line of its shape: as wide, it fights the outline and the name. */
  widthShare: 0.5,
  /** The room that the block of a name keeps round the name, as a share of the size that the name is drawn at. */
  blockMargin: 0.35,
} as const

/** The block of the name of a shape, in the frame of the shape: its middle and its size. No fill line runs through it. */
export interface FillBlock {
  x: number
  z: number
  width: number
  depth: number
}

/** One fill line: what is left of it inside the outline. */
export interface FillLine {
  /** Its number, counted from the middle of the shape: line k lies k gaps from there. */
  number: number
  /** Its pieces in their order along the line, four numbers each: ax az bx bz. */
  pieces: number[]
}

/** The rings of an outline as the fill reckons with them: every point by how far it lies along the slant and across it. */
interface Outline {
  along: number[][]
  across: number[][]
  /** The reach of the outline across the slant. */
  low: number
  high: number
}

/** A stretch of a line, by how far along the slant it begins and ends. */
type Stretch = readonly [from: number, to: number]

/**
 * The outline as it is reckoned with: at most `FILL.points` of a ring, read once each. Null for no ring, for
 * more than `FILL.rings`, for a ring of under 3 points and for a number that is not finite, a reach along or
 * across the slant too.
 */
function outlineRead(rings: readonly (readonly Vec2[])[]): Outline | null {
  if (rings.length === 0 || rings.length > FILL.rings) return null
  const outline: Outline = { along: [], across: [], low: Infinity, high: -Infinity }
  for (const ring of rings) {
    const count = ring.length
    const read = Math.min(count, FILL.points)
    if (read < 3) return null
    const along: number[] = []
    const across: number[] = []
    for (let i = 0; i < read; i++) {
      const point = ring[count > read ? Math.floor((i * count) / read) : i]
      if (!point) return null
      const x = point.x
      const z = point.z
      if (!Number.isFinite(x) || !Number.isFinite(z)) return null
      const on = x * FILL.slantCosine - z * FILL.slantSine
      const off = x * FILL.slantSine + z * FILL.slantCosine
      if (!Number.isFinite(on) || !Number.isFinite(off)) return null
      along.push(on)
      across.push(off)
      outline.low = Math.min(outline.low, off)
      outline.high = Math.max(outline.high, off)
    }
    outline.along.push(along)
    outline.across.push(across)
  }
  return outline
}

/**
 * The numbers of the lines that lie strictly inside a reach, from the middle outward: 0, 1, -1, 2, -2. A reach
 * of 64 gaps holds 64 at the most; a number more, which only rounding can give, is the outermost and is dropped.
 */
function numbersWithin(low: number, high: number, gap: number): number[] {
  const first = Math.floor(low / gap) + 1
  const last = Math.ceil(high / gap) - 1
  if (!Number.isFinite(first) || !Number.isFinite(last)) return []
  const numbers: number[] = []
  for (let k = first; k <= last && numbers.length <= FILL.lines; k++) numbers.push(k)
  numbers.sort((a, b) => Math.abs(a) - Math.abs(b) || b - a)
  return numbers.slice(0, FILL.lines)
}

/**
 * Where a line that lies `off` across the slant is inside the outline, by even-odd: every crossing of a side,
 * in order along the line, taken two by two. A corner counts once: a side is crossed where one end lies up to
 * the line and the other beyond it.
 */
function stretchesInside(outline: Outline, off: number): Stretch[] {
  const crossings: number[] = []
  for (let r = 0; r < outline.across.length; r++) {
    const across = outline.across[r]!
    const along = outline.along[r]!
    for (let i = 0; i < across.length; i++) {
      const j = i + 1 === across.length ? 0 : i + 1
      const from = across[i]! - off
      const to = across[j]! - off
      if (from <= 0 === to <= 0) continue
      crossings.push(along[i]! + (from / (from - to)) * (along[j]! - along[i]!))
    }
  }
  crossings.sort((a, b) => a - b)
  const stretches: Stretch[] = []
  for (let i = 0; i + 1 < crossings.length; i += 2) stretches.push([crossings[i]!, crossings[i + 1]!])
  return stretches
}

/** The stretch of a line that lies `off` across the slant inside a block, or null where the line misses it. */
function stretchInBlock(block: FillBlock, off: number): Stretch | null {
  const acrossX = off * FILL.slantSine
  const acrossZ = off * FILL.slantCosine
  // Along the line x grows and z falls: the line enters the block at its least x or its most z, whichever comes later.
  const from = Math.max((block.x - block.width / 2 - acrossX) / FILL.slantCosine, (acrossZ - block.z - block.depth / 2) / FILL.slantSine)
  const to = Math.min((block.x + block.width / 2 - acrossX) / FILL.slantCosine, (acrossZ - block.z + block.depth / 2) / FILL.slantSine)
  return from < to ? [from, to] : null
}

/** A stretch without what a block covers of it: one stretch, two, or none. */
function without(stretch: Stretch, covered: Stretch | null): Stretch[] {
  if (!covered || covered[1] <= stretch[0] || covered[0] >= stretch[1]) return [stretch]
  const left: Stretch[] = []
  if (covered[0] > stretch[0]) left.push([stretch[0], covered[0]])
  if (covered[1] < stretch[1]) left.push([covered[1], stretch[1]])
  return left
}

function isBlock(block: FillBlock): boolean {
  return Number.isFinite(block.x) && Number.isFinite(block.z) && Number.isFinite(block.width) && Number.isFinite(block.depth) && block.width >= 0 && block.depth >= 0
}

/**
 * The fill lines of a shape, clean: straight lines at the slant of `FILL`, cut to the outline by even-odd, with
 * the block of the name left out. The outline is handed in clean, in the frame of the shape (its middle at the
 * origin), as rings that need not name their first point again.
 *
 * Two lines lie five line widths apart, or a 64th of the span of the outline across them where that is more:
 * so a shape has `FILL.lines` at the most. Line k lies k gaps from the middle and the lines come from the
 * middle outward (0, 1, -1, 2, -2), so a shape that grows keeps the lines it had and gets new ones at its rim
 * while the gap is five line widths. A piece shorter than the line is wide is dropped.
 *
 * Empty where the outline cannot be filled (no ring, more than `FILL.rings`, a ring of under 3 points, no
 * area, more than `FILL.pieces` pieces), where a number is not finite, where the width is nought or less and
 * where the block is no block: the solid fill of the shape then stands alone.
 */
export function fillLines(rings: readonly (readonly Vec2[])[], lineWidth: number, block?: FillBlock): FillLine[] {
  if (!Number.isFinite(lineWidth) || lineWidth <= 0 || (block && !isBlock(block))) return []
  const outline = outlineRead(rings)
  if (!outline) return []
  const gap = Math.max(lineWidth * FILL.gapWidths, (outline.high - outline.low) / FILL.lines)
  if (!Number.isFinite(gap)) return []

  const lines: FillLine[] = []
  let count = 0
  for (const number of numbersWithin(outline.low, outline.high, gap)) {
    const off = number * gap
    const covered = block ? stretchInBlock(block, off) : null
    const pieces: number[] = []
    for (const inside of stretchesInside(outline, off)) {
      for (const [from, to] of without(inside, covered)) {
        if (!(to - from >= lineWidth)) continue
        pieces.push(
          from * FILL.slantCosine + off * FILL.slantSine,
          off * FILL.slantCosine - from * FILL.slantSine,
          to * FILL.slantCosine + off * FILL.slantSine,
          off * FILL.slantCosine - to * FILL.slantSine,
        )
      }
    }
    count += pieces.length / 4
    if (count > FILL.pieces) return []
    if (pieces.length > 0) lines.push({ number, pieces })
  }
  return lines
}

/**
 * The fill lines of a shape as a hand draws them: every piece of `fillLines` as one free stroke of one pass, a
 * cubic of 8 numbers (x0 z0 x1 z1 x2 z2 x3 z3), in the order of the lines. The pieces of line k take their
 * numbers in order from the one generator of `<id>|fill|<k>`: a line that stays through a resize keeps its hand.
 */
export function freehandFill(id: string, rings: readonly (readonly Vec2[])[], lineWidth: number, block?: FillBlock): Float64Array {
  const out: number[] = []
  for (const line of fillLines(rings, lineWidth, block)) {
    const next = chance(seedOf(`${id}|fill|${line.number}`))
    const pieces = line.pieces
    for (let i = 0; i < pieces.length; i += 4) freehandLine(next, pieces[i]!, pieces[i + 1]!, pieces[i + 2]!, pieces[i + 3]!, { passes: 1, calm: FILL.calm }, out)
  }
  return Float64Array.from(out)
}
