import { CUBIC } from '../../freehand/line'
import { byHand } from '../../freehand/on'
import type { FreehandPlan } from '../../freehand/on'
import { freehandOutline } from '../../freehand/outline'
import { bodyOutlines } from '../../geometry/shapes3d'
import type { ID, ShapeKind } from '../../model/types'
import type { PathCommand } from './path'
import type { FlatPart } from './types'

/**
 * The outline of a shape as a hand draws it, for the flat drawing that the SVG and the PDF are written from.
 *
 * The line is the stage's: the pen (src/freehand/outline.ts) is asked with the shape's id and with the rings
 * that the stage draws the shape on (`bodyOutlines`), in the shape's own frame. So a shape has one line in
 * every view and in every file, and keeps it when it is moved or turned.
 */

/** The role of a part that is a line drawn by hand: it has no fill, and its strokes have round ends. */
export const FREEHAND_ROLE = 'freehand'

/**
 * The cubics of the pen (8 numbers each: x0 z0 x1 z1 x2 z2 x3 z3) as a path. A cubic that begins to the bit
 * where the one before it ended goes on from there; every other one begins with a move.
 */
export function cubicsPath(cubics: Float64Array): PathCommand[] {
  const path: PathCommand[] = []
  let endX = Number.NaN
  let endY = Number.NaN
  for (let at = 0; at + CUBIC <= cubics.length; at += CUBIC) {
    const [x0, y0, x1, y1, x2, y2, x, y] = cubics.subarray(at, at + CUBIC) as unknown as [number, number, number, number, number, number, number, number]
    if (x0 !== endX || y0 !== endY) path.push({ op: 'M', x: x0, y: y0 })
    path.push({ op: 'C', x1, y1, x2, y2, x, y })
    endX = x
    endY = y
  }
  return path
}

/** What the pen needs of a shape: its id is the seed of its line, its kind and size give the rings. */
export interface DrawnShape {
  id: ID
  kind: ShapeKind
  width: number
  depth: number
}

/**
 * The parts of a shape with its outline drawn by hand, where the plan of the drawing says so for its kind
 * (src/freehand/on.ts). The one part that has a fill and a line becomes two: the clean fill with no line, then
 * the line by hand with no fill, in the colour and the width that the part's line had.
 *
 * The parts come back as they were handed in where there is no plan, where the kind is not drawn by hand, where
 * the size is not finite or nought, where the pen gives nothing, and where the symbol is not ONE outline with a
 * fill: a can or a figure is drawn in several parts, which are not the rings of the stage.
 */
export function partsByHand(parts: FlatPart[], shape: DrawnShape, plan: FreehandPlan | null): FlatPart[] {
  if (plan === null || !byHand(plan, shape.kind === 'zone' ? 'zone' : 'outline', shape.kind)) return parts
  const outlined = parts.filter((part) => part.fill !== null && part.stroke !== null && part.strokeWidth > 0)
  if (outlined.length !== 1) return parts
  const [body] = outlined
  // A size that is no size has no ring: the geometry would draw one of its own smallest.
  if (!(shape.width > 0 && shape.depth > 0 && Number.isFinite(shape.width + shape.depth))) return parts
  const line = cubicsPath(freehandOutline(shape.id, bodyOutlines(shape.kind, shape.width, shape.depth), plan.passes))
  if (line.length === 0) return parts
  return parts.flatMap((part) =>
    part === body
      ? [
          { ...part, stroke: null, strokeWidth: 0 },
          { role: FREEHAND_ROLE, path: line, fill: null, stroke: part.stroke, strokeWidth: part.strokeWidth, dash: null },
        ]
      : [part],
  )
}
