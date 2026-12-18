import { freehandLoad, freehandPlan, lineByHand } from '../../freehand/on'
import { freehandOutline } from '../../freehand/outline'
import { strokesOf } from '../../freehand/pieces'
import { bodyOutlines, outlineHeight } from '../../geometry/shapes3d'
import { strokeRibbon } from '../../geometry/strokeRibbon'
import type { StrokeRibbon } from '../../geometry/strokeRibbon'
import type { ArchDocument, ID, ShapeDash, ShapeKind, Size3 } from '../../model/types'

/**
 * The outline of a plain shape as a hand draws it, for the stage: plain numbers, no object of the renderer.
 *
 * The line is the one that an exported drawing has (src/export/flat/freehand.ts): the pen is asked with the
 * shape's id and with the rings of its body as seen from above, in the shape's own frame. So a shape keeps its
 * line when it is moved, turned, hovered or selected, and has the same line on the stage and in a file.
 */

/** The name of the object that is the line by hand of a shape, for whoever reads the stage. */
export const LINE_BY_HAND = 'line-by-hand'

/** How far above the top edge of its shape the line lies, so that it never ties with the face under it. */
export const LINE_LIFT = 0.05

/**
 * Whether the body of a shape keeps the width of its line under a line by hand: a can's, whose bands and lid
 * ring are built with its border and stay exact, in the line's colour. The band of its border is then painted
 * as its fill. Every other body is asked with no line at all.
 */
export function keepsDetails(kind: ShapeKind): boolean {
  return kind === 'cylinder'
}

/** How often the outline of a shape is drawn by hand: nought where it is exact. */
export type OutlinePasses = 0 | 1 | 2

/** How often the outline of a shape of that kind, with the dash it says, is drawn by hand in a drawing (src/freehand/on.ts says so). */
export function outlinePasses(doc: Pick<ArchDocument, 'settings' | 'nodes' | 'edges'>, kind: ShapeKind, dash?: ShapeDash): OutlinePasses {
  const plan = freehandPlan(doc.settings, freehandLoad(doc))
  return plan !== null && lineByHand(plan, kind, dash) ? plan.passes : 0
}

/**
 * The line by hand round a shape as one flat ribbon, `strokeWidth` wide, a hair above its top edge. `size` is
 * what the outline of the shape is traced by: a zone's with its wall, so that its line lies on the wall's top.
 *
 * Nothing where there is no line to draw by hand: a width of nought, a size that is no size, a pen or a ribbon
 * that gives nothing. Who draws the shape then draws its exact border, or none.
 */
export function outlineByHand(id: ID, kind: ShapeKind, size: Size3, strokeWidth: number, passes: 1 | 2): StrokeRibbon | null {
  const { width, depth } = size
  // A line of no width is no line; a size that is no size has no ring: the geometry would draw one of its own smallest.
  if (!(strokeWidth > 0 && width > 0 && depth > 0 && Number.isFinite(width + depth))) return null
  const strokes = strokesOf(freehandOutline(id, bodyOutlines(kind, width, depth), passes))
  const ribbon = strokeRibbon(strokes, strokeWidth, outlineHeight(kind, size) + LINE_LIFT)
  return ribbon.indices.length > 0 ? ribbon : null
}
