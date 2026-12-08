import { flattenElement } from '../../art/flatten'
import { GLYPH_GRID } from '../../glyphs'
import { inkFor } from '../../model/colors'
import { LOOP_LOGICS, loopLogicOf } from '../../model/loopLogic'
import type { Color, EdgeItem, Vec2, Vec3 } from '../../model/types'
import { loopSignAt } from '../../scene/edges/loopSignPlace'
import { drawnMark } from '../../scene/factory/marks'
import { DRAWING_SHARE, DRAWING_STROKE, RING_LINE, RING_PAPER, signPx } from '../../scene/factory/signRules'
import { ellipse, polygon } from './path'
import type { Box, PathCommand } from './path'
import type { FlatPart, FlatSign } from './types'

/**
 * The sign a loop wears for the logic it says, on a flat page: the ring the stage draws on the loop's line
 * (src/scene/edges/LoopSign.tsx), so that an SVG, a PDF and a deck show the loop as a person saw it.
 *
 * It is the stage's sign by its rules and by its numbers, each read where the stage reads it: which connector
 * says what, and in which drawing (src/model/loopLogic.ts); where on the loop's line the sign stands
 * (`loopSignAt`); the outlines of the drawing (`drawnMark`); the ring's line, the paper round it and the share
 * of the ring the drawing takes (signRules.ts). It is in the page's ink on the page's colour, as on the stage it
 * is in the diagram's ink on the canvas.
 *
 * It is described once, as outlines of the flat exporters' own path model, so that every format draws one sign.
 */

/**
 * How many units across the ring is. The stage counts a sign in pixels of its window, where one unit of the
 * drawing is one pixel at 100 per cent, and gives a taller window a larger sign. A page has no window: it takes
 * the sign of the smallest one, and that sign grows and shrinks with the picture, as an arrowhead does.
 */
const ACROSS = signPx(0)

/**
 * The strokes of a drawing of the app's set, moved from its grid into the square `size` across whose middle is
 * (x, y). A drawing nobody has is the plain dot, as on the stage.
 */
function strokesOf(drawing: string, x: number, y: number, size: number): PathCommand[] {
  const scale = size / GLYPH_GRID
  return drawnMark(drawing).flatMap(([tag, attrs]) =>
    flattenElement(tag, attrs).flatMap((stroke) =>
      polygon(
        stroke.points.map((point) => ({ x: x - size / 2 + point.x * scale, y: y - size / 2 + point.y * scale })),
        stroke.closed,
      ),
    ),
  )
}

/**
 * The sign of this connector on a page of the colour `page`, or nothing: only a loop that says a logic wears
 * one. `line` is the connector's line as it is drawn, point by point; `middle` is the middle of its shape.
 */
export function loopSign(edge: Pick<EdgeItem, 'source' | 'target' | 'logic'>, line: readonly Vec3[], middle: Vec2, page: Color): FlatSign | undefined {
  const logic = loopLogicOf(edge)
  const at = logic && loopSignAt(line, middle)
  if (!logic || !at) return undefined
  const { words, drawing } = LOOP_LOGICS[logic]
  const [x, y] = [at.x, at.z]
  const ink = inkFor(page)
  const ring = ACROSS / 2
  const inside = ACROSS * DRAWING_SHARE
  const stroked = (role: string, path: PathCommand[], strokeWidth: number): FlatPart => ({ role, path, fill: null, stroke: ink, strokeWidth, dash: null })
  return {
    logic,
    words,
    x,
    y,
    radius: ring + RING_PAPER,
    parts: [
      { role: 'paper', path: ellipse(x, y, ring + RING_PAPER, ring + RING_PAPER), fill: page, stroke: null, strokeWidth: 0, dash: null },
      stroked('ring', ellipse(x, y, ring - RING_LINE / 2, ring - RING_LINE / 2), RING_LINE),
      stroked('drawing', strokesOf(drawing, x, y, inside), (DRAWING_STROKE * inside) / GLYPH_GRID),
    ],
  }
}

/** Everything a sign draws, as a box in plan coordinates. */
export function signBox(sign: FlatSign): Box {
  return { minX: sign.x - sign.radius, minY: sign.y - sign.radius, maxX: sign.x + sign.radius, maxY: sign.y + sign.radius }
}
