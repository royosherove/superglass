/**
 * What the flat exporters assume of the label font, Barlow Semi Condensed, beside its advance widths.
 *
 * The widths themselves are in one table, the one the stage wraps names by (scene/nodes/fontMetrics.ts):
 * `glyphWidth` of ../text.ts asks it. They let the exporters measure and wrap text exactly where no canvas is
 * available (Node, tests), and tell the PDF exporter which characters the embedded font can draw.
 */

/** The italic cuts are the upright ones narrowed by this factor (within 1% for every glyph but "a"). */
export const ITALIC_WIDTH_FACTOR = 0.97

/** Height of the capital letters, as a fraction of the font size. */
export const CAP_HEIGHT = 0.7
