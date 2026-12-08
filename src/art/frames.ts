import { GLYPH_GRID } from '../glyphs'
import type { GlyphNode } from '../glyphs'
import { flattenPath } from './flatten'
import { mixColours as mix, signPath, TILE_GLYPH_LINE as GLYPH_LINE, TILE_OUTLINES as OUTLINES, TILE_ROUND as ROUND, tileNumber as written } from './tile'
import type { TileOutline as Outline } from './tile'

/**
 * A tile as a GRAMMAR has it (./grammar.ts gives the numbers): a frame in the paper's colour, a line of ink along
 * it, a line inside it, the concept's sign in the middle.
 *
 * It is the maker of tiles of ./tile.ts with other numbers: the outlines, the line, the mixing of colours and the
 * way a sign and a number are written are that file's own (its foot), so that there is one maker of tiles and
 * not two. What is here is what only a grammar needs: the two frames that are no silhouette of a basic shape,
 * a square with a corner of its own, a line in dashes, the bars under a sign.
 *
 * This file loads with the first set that is made from a grammar and never with the app (the lead's ruling
 * 300 a): nothing of the first download imports it.
 */


/** The frames a tile made from a grammar can have: a closed list (the contract of an icon set, ./check.ts). */
export const TILE_FRAMES = ['square', 'rounded', 'circle', 'hexagon', 'diamond', 'shield', 'cylinder', 'cloud', 'tab', 'person'] as const
export type TileFrame = (typeof TILE_FRAMES)[number]

/** The numbers a grammar gives the maker for one tile. */
export interface TileNumbers {
  frame: TileFrame
  /** The body's colour and the colour of every line, as "#rrggbb". */
  paper: string
  ink: string
  /** How wide the lines are: 1 to 4 (a tile of the app's own is drawn with 2). */
  pen: number
  /** The line inside the frame is drawn in dashes. */
  dash: boolean
  /** How round the corners of a `square` frame are: 0 to 16. */
  corner: number
  /** Short bars under the sign: what tells two concepts apart that carry one sign in one frame. */
  bars: number
}

/** A square whose corners have the radius `r`, from (`at`, `at`) to (96 - `at`, 96 - `at`), as path data. */
function squarePath(at: number, r: number): string {
  const far = 96 - at
  if (!(r > 0)) return `M${at} ${at}H${far}V${far}H${at}Z`
  const a = `A${written(r)} ${written(r)} 0 0 1`
  return `M${written(at + r)} ${at}H${written(far - r)}${a} ${far} ${written(at + r)}V${written(far - r)}${a} ${written(far - r)} ${far}H${written(at + r)}${a} ${at} ${written(far - r)}V${written(at + r)}${a} ${written(at + r)} ${at}Z`
}

/** The frames that are no silhouette of a basic shape, drawn once as the silhouettes above are. */
const SHIELD: Outline = {
  width: 96,
  depth: 108,
  height: 18,
  body: 'M48 1L95 17V54C95 80 74 98 48 107C22 98 1 80 1 54V17Z',
  inner: 'M48 8.4L88 22V54C88 75.5 70.5 91 48 99.5C25.5 91 8 75.5 8 54V22Z',
  glyph: { x: 48, y: 50, size: 42 },
}
const TAB: Outline = {
  width: 104,
  depth: 96,
  height: 18,
  body: 'M13 1H39L51 13H91A12 12 0 0 1 103 25V83A12 12 0 0 1 91 95H13A12 12 0 0 1 1 83V13A12 12 0 0 1 13 1Z',
  inner: 'M13 8H36.1L48.1 20H91A5 5 0 0 1 96 25V83A5 5 0 0 1 91 88H13A5 5 0 0 1 8 83V13A5 5 0 0 1 13 8Z',
  glyph: { x: 52, y: 55, size: 44 },
}

function frameOutline(frame: TileFrame, corner: number): Outline {
  switch (frame) {
    case 'rounded':
      return OUTLINES.square
    case 'circle':
      return OUTLINES.circle
    case 'hexagon':
      return OUTLINES.hexagon
    case 'diamond':
      return OUTLINES.diamond
    case 'cylinder':
      return OUTLINES.can
    case 'cloud':
      return OUTLINES.cloud
    case 'person':
      return OUTLINES.figure
    case 'shield':
      return SHIELD
    case 'tab':
      return TAB
    default: {
      const r = Math.max(0, Math.min(16, corner))
      return { ...OUTLINES.square, body: squarePath(1, r), inner: squarePath(8, Math.max(0, r - 5)) }
    }
  }
}

/** How long a dash and the gap after it are, in units of the pen. */
const DASH_LENGTH = 3.2
const DASH_GAP = 2.4

/**
 * A line as dashes: the artwork format has no word for a dashed line, so each dash is a short stretch of the
 * line written out, all of them in the path data of one path.
 */
function dashed(d: string, pen: number): string {
  const dash = DASH_LENGTH * pen + 2
  const gap = DASH_GAP * pen + 2
  let out = ''
  for (const ring of flattenPath(d)) {
    const points = ring.closed && ring.points.length > 0 ? [...ring.points, ring.points[0]] : ring.points
    /** How far into the dash, or into the gap after it, the line is. */
    let run = 0
    let drawing = true
    let open = false
    for (let i = 1; i < points.length; i++) {
      let from = points[i - 1]
      const to = points[i]
      let left = Math.hypot(to.x - from.x, to.y - from.y)
      if (!(left > 0)) continue
      if (drawing && !open) {
        out += `M${written(from.x)} ${written(from.y)}`
        open = true
      }
      while (left > 0) {
        const room = (drawing ? dash : gap) - run
        if (left < room) {
          run += left
          if (drawing) out += `L${written(to.x)} ${written(to.y)}`
          break
        }
        const share = room / left
        const at = { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share }
        if (drawing) out += `L${written(at.x)} ${written(at.y)}`
        else out += `M${written(at.x)} ${written(at.y)}`
        open = !drawing
        from = at
        left -= room
        run = 0
        drawing = !drawing
      }
    }
  }
  return out
}

/**
 * A tile as a grammar has it: the frame in the paper's colour with a line of ink along it, a line of ink inside
 * it (in dashes where the grammar says so), the sign in the middle and the bars under it, as artwork text. The
 * same text for the same numbers, every time; read with no problem, and the first element is its body.
 *
 * `sign` is the elements of the concept's sign (a glyph's), or null for a tile with none.
 */
export function framedTile(numbers: TileNumbers, sign: readonly GlyphNode[] | null): string {
  const outline = frameOutline(numbers.frame, numbers.corner)
  const pen = Math.max(1, Math.min(4, numbers.pen))
  const inner = numbers.dash ? dashed(outline.inner, pen) : outline.inner
  const lines = [
    `  <path d="${outline.body}" fill="${numbers.paper}" stroke="${numbers.ink}" stroke-width="${written(pen)}" ${ROUND} data-role="body" data-raise="0"/>`,
    `  <path d="${inner}" fill="none" stroke="${mix(numbers.paper, numbers.ink, 0.6)}" stroke-width="${written(Math.max(1, pen * 0.6))}" ${ROUND}/>`,
  ]
  const scale = outline.glyph.size / GLYPH_GRID
  const glyph = sign ? signPath(sign, outline.glyph) : ''
  if (glyph) lines.push(`  <path d="${glyph}" fill="none" stroke="${numbers.ink}" stroke-width="${written(GLYPH_LINE * scale * (pen / 2))}" ${ROUND}/>`)
  if (numbers.bars > 0) {
    // Short bars side by side under the sign, inside the square the sign is drawn in.
    const count = Math.min(6, Math.floor(numbers.bars))
    const width = 5
    const step = 9
    const y = outline.glyph.y + outline.glyph.size / 2 + 3 + pen
    let d = ''
    for (let i = 0; i < count; i++) {
      const x = outline.glyph.x - ((count - 1) * step) / 2 + i * step - width / 2
      d += `M${written(x)} ${written(y)}H${written(x + width)}`
    }
    lines.push(`  <path d="${d}" fill="none" stroke="${numbers.ink}" stroke-width="${written(Math.max(1.5, pen))}" ${ROUND}/>`)
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${outline.width} ${outline.depth}" data-height="${outline.height}">\n${lines.join('\n')}\n</svg>\n`
}
