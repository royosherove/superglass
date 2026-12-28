import { dashesRound } from '../../freehand/dashes'
import { FILL, freehandFill } from '../../freehand/fillLines'
import type { FillBlock } from '../../freehand/fillLines'
import { lineColor } from '../../freehand/ink'
import { byHand, fillByHand, freehandLoad, freehandPlan, lineByHand } from '../../freehand/on'
import { freehandOutline } from '../../freehand/outline'
import { strokesOf } from '../../freehand/pieces'
import { bodyOutlines, outlineHeight } from '../../geometry/shapes3d'
import { joinRibbons, strokeRibbon } from '../../geometry/strokeRibbon'
import { NO_ZONE_WALLS, zoneDashLengths, zoneDashThick } from '../../geometry/zoneWall'
import type { StrokeRibbon } from '../../geometry/strokeRibbon'
import { backgroundOf } from '../../model/backgroundOf'
import { nodeLabelPlacement } from '../../model/defaults'
import type { CornerHanded } from '../../model/radiusWord'
import type { ArchDocument, ID, NodeItem, ShapeDash, ShapeKind, Size3 } from '../../model/types'
import type { ZoneFrame } from '../../model/zoneWords'
import { faceLabelBox, standingSize } from './labelLayout'
import { displayText } from './labelText'
import { fitScale, fontVariant, layoutText } from './textFit'

/**
 * The outline of a plain shape as a hand draws it, for the stage: plain numbers, no object of the renderer.
 *
 * The line is the one that an exported drawing has (src/export/flat/freehand.ts): the pen is asked with the
 * shape's id and with the rings of its body as seen from above, in the shape's own frame. So a shape keeps its
 * line when it is moved, turned, hovered or selected, and has the same line on the stage and in a file.
 *
 * A plain shape whose fill gets lines wears them in the same ribbon: slanted strokes of the pen on its top face,
 * cut to its outline, with the room of its name left free.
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
 * `frame` is what a zone draws in the place of its wall (`zoneFrame`).
 */
export function outlinePasses(doc: Pick<ArchDocument, 'settings' | 'nodes' | 'edges'>, kind: ShapeKind, frame?: ZoneFrame): OutlinePasses {
  const plan = freehandPlan(doc.settings, freehandLoad(doc))
  if (plan === null || !lineByHand(plan, kind, frame)) return 0
  return frame ? 1 : plan.passes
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
 * line in dashes ends where it began, and no dash lies doubled. `radius` is what the shape's style answers
 * for its corners: the pen goes round that corner, and along the chord of one that is cut.
 *
 * Nothing where there is no line to draw by hand: a width of nought, a size that is no size, a pen or a ribbon
 * that gives nothing. Who draws the shape then draws its exact border, or none.
 */
export function outlineByHand(id: ID, kind: ShapeKind, size: Size3, strokeWidth: number, passes: 1 | 2, dashes?: Pick<DashesByHand, 'ink' | 'gap'>, radius?: CornerHanded): StrokeRibbon | null {
  const { width, depth } = size
  // A line of no width is no line; a size that is no size has no ring: the geometry would draw one of its own smallest.
  if (!(strokeWidth > 0 && width > 0 && depth > 0 && Number.isFinite(width + depth))) return null
  const whole = strokesOf(freehandOutline(id, bodyOutlines(kind, width, depth, radius), passes))
  // The two ends of a piece of ribbon are half its width longer: a dash is cut that much shorter, and is seen as long as asked.
  const strokes = dashes ? dashesRound(whole, dashes.ink, dashes.gap, strokeWidth) : whole
  const ribbon = strokeRibbon(strokes, strokeWidth, outlineHeight(kind, size) + LINE_LIFT)
  return ribbon.indices.length > 0 ? ribbon : null
}

/**
 * Whether the fill of a shape gets lines by hand in a drawing (src/freehand/on.ts says so): by the colour that
 * its line is drawn in under the pen, against its fill.
 */
export function filledByHand(doc: Pick<ArchDocument, 'settings' | 'nodes' | 'edges'>, node: NodeItem): boolean {
  const plan = freehandPlan(doc.settings, freehandLoad(doc))
  // Asked of every shape at every change of the drawing: the colours are weighed for a shape of a filled kind alone.
  return byHand(plan, 'hatch', node.kind) && fillByHand(plan, node.kind, node.style.strokeWidth, lineColor(node, backgroundOf(doc), true), node.style.fill)
}

/** Asked at every render of a filled shape: reckoned once for a shape as it is. */
const blocks = new WeakMap<NodeItem, FillBlock | undefined>()

/** The room of a name on the face of that shape with its margin, as it lies level on the stage; none for a name that is not on the face, and for an empty one. */
function levelName(node: NodeItem): { width: number; depth: number } | undefined {
  const { fontSize, bold, italic, font } = node.style
  const label = displayText(node.label, font)
  if (label === '' || nodeLabelPlacement(node) !== 'face') return undefined
  const variant = fontVariant(bold, italic)
  const { maxWidth, maxHeight } = faceLabelBox(node.kind, standingSize(node), fontSize)
  const drawnAt = fontSize * fitScale(label, fontSize, maxWidth, maxHeight, variant, font)
  const laid = layoutText(label, drawnAt, maxWidth, variant, font)
  const margin = 2 * FILL.blockMargin * drawnAt
  return { width: laid.width + margin, depth: laid.height + margin }
}

/**
 * The block that the fill lines of a shape leave free for its name, in the frame of the shape: the room that the
 * stage lays the name in on its face (NodeLabel.tsx: its lines at the size they are fitted to), with a margin
 * all round. A name lies level on the stage however its shape is turned, and the fill lines turn with the
 * shape: the block is the box of the level name in the shape's own frame, so at a quarter turn its sides have
 * changed places.
 *
 * By the file alone: the same block in the flat view and in 3D, for a name that lies and one that stands up,
 * and while the name is typed. None for a name under its shape or in a corner, and for an empty name.
 */
export function nameBlock(node: NodeItem): FillBlock | undefined {
  if (blocks.has(node)) return blocks.get(node)
  const level = levelName(node)
  const turn = (node.rotation * Math.PI) / 180
  const [along, across] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))]
  const block = level && { x: 0, z: 0, width: level.width * along + level.depth * across, depth: level.width * across + level.depth * along }
  blocks.set(node, block)
  return block
}

/**
 * The line by hand of a shape with the lines of its fill, as the ONE ribbon of the shape: the pieces of
 * `outline` as they are, then the strokes of the fill, one pass each, half as wide as the line (`FILL`), at the
 * height of the line. `size` and `strokeWidth` are those that the line was made with; `block` is the room of the
 * name (`nameBlock`); `radius` is the one that the line was made with.
 *
 * The very ribbon of the line where the ground gives no fill line: the solid fill then stands alone.
 */
export function withFill(outline: StrokeRibbon, id: ID, kind: ShapeKind, size: Size3, strokeWidth: number, block?: FillBlock, radius?: CornerHanded): StrokeRibbon {
  const strokes = strokesOf(freehandFill(id, bodyOutlines(kind, size.width, size.depth, radius), strokeWidth, block))
  const fill = strokeRibbon(strokes, strokeWidth * FILL.widthShare, outlineHeight(kind, size) + LINE_LIFT)
  return fill.indices.length > 0 ? joinRibbons(outline, fill) : outline
}
