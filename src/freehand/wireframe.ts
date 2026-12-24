/**
 * THE ONE PLACE that says how see-through the fill of a shape is in a wireframe: the 3D view of a drawing whose
 * lines are drawn by hand, with the plain shapes thinned to a wash so that the pen edges behind them show.
 *
 * It answers for the fill, and for what a name on that fill is read against. The line round the top, the foot,
 * the uprights and the side lines keep their strength, and a shape that wears no wire keeps its whole fill:
 * thinned, it would have no edge left to be seen by.
 */

/** What stays of the fill of a shape in a wireframe: enough to tell its colour, little enough to see through three. */
export const WIREFRAME_WASH = 0.2

/** An opacity as a painter means it: above nought and 1 at the most. */
function isOpacity(value: unknown): value is number {
  return typeof value === 'number' && value > 0 && value <= 1
}

/** Where a fill is thinned: the wireframe is switched on, the view is 3D and the shape wears a wire in this drawing. */
function thinned(on: boolean, in3d: boolean, wired: boolean): boolean {
  return on && in3d && wired
}

/**
 * The opacity of the fill of a shape: the wash of its own where the wireframe is switched on, the view is 3D and
 * the shape wears a wire in this drawing; else the opacity as it came. A value that is no opacity goes back as
 * it came, so the answer is never above what was given and nothing that drew before is refused.
 */
export function wireframeFill(on: boolean, in3d: boolean, wired: boolean, opacity: number): number {
  return thinned(on, in3d, wired) && isOpacity(opacity) ? opacity * WIREFRAME_WASH : opacity
}

/**
 * The shape as what lies on its face is read. Where its fill is the wash, what stands behind the letters of its
 * name is the canvas, so the shape goes on with the canvas as its fill: the rule that chooses the ink of a text
 * for its ground then answers for the canvas, and a colour that a person chose stays, as that rule has it.
 * Everywhere else it is the shape that came, the same one.
 */
export function wireframeFace<S extends { style: { fill: string } }>(on: boolean, in3d: boolean, wired: boolean, shape: S, canvas: string): S {
  return thinned(on, in3d, wired) ? { ...shape, style: { ...shape.style, fill: canvas } } : shape
}
