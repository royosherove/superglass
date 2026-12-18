import { READS } from '../look/palette'
import { contrast, inkFor, resolveStroke } from '../model/colors'
import type { Color, NodeItem } from '../model/types'

/**
 * Whether a line that is drawn by hand and has no colour of its own takes the ink of the canvas. Off: it keeps
 * the colour that the exact drawing gives it, a shade of the shape's fill.
 */
export const INK_BY_HAND: boolean = true

/** How far the ink must stand from the fill of a shape to be its line: what a wash needs against its ground. */
export const INK_FROM_FILL = READS.wash

/**
 * The colour of the line of a shape, for the stage and for an exported drawing alike. `drawnByHand` says that
 * the shape's outline is the pen's (src/freehand/on.ts decides that).
 *
 * A line that a person gave a colour keeps it, always. A line that says `auto` is the colour of the exact
 * drawing; drawn by hand it is the ink of the canvas, near-black on a light canvas and near-white on a dark
 * one, where that ink is told from the shape's fill. On a fill that is too near the ink (a white box on a dark
 * canvas, a black one on a light canvas) the line stays the shade of the fill, which is told from it.
 */
export function lineColor(node: NodeItem, background: Color, drawnByHand: boolean): Color {
  const exact = resolveStroke(node, background)
  if (!INK_BY_HAND || !drawnByHand || node.style.stroke !== 'auto') return exact
  const ink = inkFor(background)
  return contrast(ink, node.style.fill) >= INK_FROM_FILL ? ink : exact
}
