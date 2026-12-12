/*
 * The measures of the small model that stands over a shape with a diagram inside: every number of it, in one place.
 */

/** How long one shape is under the pointer, without a break, before its model comes: milliseconds. */
export const REST_MS = 300
/** A pointer rests where it travelled this far at the most, in pixels... */
export const STILL_PX = 10
/** ...in this many of the last milliseconds. */
export const STILL_MS = 150

/** The model's width on the screen, in widths of its shape's box there. */
export const WIDTH_OF_SHAPE = 1.2
/** The model is never narrower than this on the screen, in pixels: a shape far away still gets a model that can be read. */
export const LEAST_WIDTH = 140
/** Nor wider than this: beside a large shape the model stays a small thing. */
export const MOST_WIDTH = 240
/** The model's greatest height on the screen, in its widths. */
export const HEIGHT_OF_WIDTH = 0.7
/** The clear pixels between the shape's box and the model: the connection dot of the shape's far side stands in them and stays in reach. */
export const GAP = 28
/** The model keeps this far inside the canvas, in pixels. */
export const EDGE = 8

/** The width of a connector in the model, in pixels of the screen at every size. */
export const LINE_PX = 1.5
/** The tray's rim, in lengths of the longer side of what stands on it. */
export const RIM_OF_BASE = 0.035

/** The tray is drawn first of the model, after everything of the stage: it clears the depth, so nothing cuts what follows. */
export const TRAY_ORDER = 1199
/** What of the model is solid follows the tray. */
export const SOLID_ORDER = 1200
/** What of it is see-through comes last. */
export const SEE_THROUGH_ORDER = 1201

/** The models kept for a next rest hold this many shapes together at the most. */
export const MOST_SHAPES_KEPT = 180
