import { dashesRound } from '../../freehand/dashes'
import { freehandLoad, freehandPlan, lineByHand } from '../../freehand/on'
import { freehandOutline } from '../../freehand/outline'
import { strokesOf } from '../../freehand/pieces'
import { bodyOutlines, outlineHeight } from '../../geometry/shapes3d'
import { strokeRibbon } from '../../geometry/strokeRibbon'
import { NO_ZONE_WALLS, zoneDashLengths, zoneDashThick } from '../../geometry/zoneWall'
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

/**
 * How often the outline of a shape of that kind is drawn by hand in a drawing (src/freehand/on.ts says so). A
 * line in dashes is drawn once where it is drawn by hand: a second pass would fill the gaps of the first.
 */
export function outlinePasses(doc: Pick<ArchDocument, 'settings' | 'nodes' | 'edges'>, kind: ShapeKind, dash?: ShapeDash): OutlinePasses {
  const plan = freehandPlan(doc.settings, freehandLoad(doc))
  if (plan === null || !lineByHand(plan, kind, dash)) return 0
  return dash ? 1 : plan.passes
}

/** The dashes of a line by hand: how wide the line is, how long a dash is as it is seen, and the gap after it. */
export interface DashesByHand {
  wide: number
  ink: number
  gap: number
}

/**
 * The frame of a zone that says a dash, where the pen draws it: as wide as the exact frame of today (the kerb
 * of a walled zone; the zone's own line with walls not shown), in the pattern of that frame.
 */
export function zoneDashesByHand(size: Size3, strokeWidth: number, walls: number, dash: ShapeDash): DashesByHand {
  const wide = walls > NO_ZONE_WALLS ? zoneDashThick(size, strokeWidth, walls) : strokeWidth
  return { wide, ...zoneDashLengths(wide, dash) }
}

/**
 * The line by hand round a shape as one flat ribbon, `strokeWidth` wide, a hair above its top edge. `size` is
 * what the outline of the shape is traced by: a zone's with its wall, so that its line lies on the wall's top.
 * With `dashes` the line is cut into dashes that are seen `ink` long with `gap` between them, once round: a
 * line in dashes ends where it began, and no dash lies doubled.
 *
 * Nothing where there is no line to draw by hand: a width of nought, a size that is no size, a pen or a ribbon
 * that gives nothing. Who draws the shape then draws its exact border, or none.
 */
export function outlineByHand(id: ID, kind: ShapeKind, size: Size3, strokeWidth: number, passes: 1 | 2, dashes?: Pick<DashesByHand, 'ink' | 'gap'>): StrokeRibbon | null {
  const { width, depth } = size
  // A line of no width is no line; a size that is no size has no ring: the geometry would draw one of its own smallest.
  if (!(strokeWidth > 0 && width > 0 && depth > 0 && Number.isFinite(width + depth))) return null
  const whole = strokesOf(freehandOutline(id, bodyOutlines(kind, width, depth), passes))
  // The two ends of a piece of ribbon are half its width longer: a dash is cut that much shorter, and is seen as long as asked.
  const strokes = dashes ? dashesRound(whole, dashes.ink, dashes.gap, strokeWidth) : whole
  const ribbon = strokeRibbon(strokes, strokeWidth, outlineHeight(kind, size) + LINE_LIFT)
  return ribbon.indices.length > 0 ? ribbon : null
}
