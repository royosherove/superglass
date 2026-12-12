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
export const WIDTH_OF_SHAPE = 1.4
/** The model is never narrower than this on the screen, in pixels: a shape far away still gets a model that can be read. */
export const LEAST_WIDTH = 200
/** Nor wider than this: beside a large shape the model stays a small thing. */
export const MOST_WIDTH = 320
/** The model's greatest height on the screen, in its widths. */
export const HEIGHT_OF_WIDTH = 0.7
/** The clear pixels between the shape's box and the model: the connection dot of the shape's far side stands in them and stays in reach. */
export const GAP = 28
/** The model keeps this far inside the canvas, in pixels. */
export const EDGE = 8
/**
 * How many times the model is moved by what its box, as the camera draws it, is off its place. Without
 * perspective the first move is exact; under the lens each move leaves a tenth of what the one before left, or
 * less: after four the box is within a tenth of a pixel of its place.
 */
export const SETTLES = 4
/** After those moves a box is where it was sent, to within this much of a pixel. */
export const SETTLED_WITHIN = 0.5
/**
 * The clear pixels between the model and its own shape's name. Fewer than `GAP`: a name on one line stands in
 * the gap and moves no model.
 */
export const NAME_AIR = 4

/** The model stays while the pointer is within this many pixels of the outline round its shape's box and its own. */
export const KEPT_GROW = 6
/** It goes this long after the pointer left that area: milliseconds. */
export const GONE_MS = 150
/** It takes no press in its first milliseconds: a press that was on its way to what is behind lands there. */
export const NO_RAY_MS = 250
/**
 * Where the model answers the pointer's ray from. Handles and connection dots answer from -1e6 and stay first;
 * every shape and connector answers from its true distance, which is never under zero, and comes after.
 */
export const PRESS_FROM = -5e4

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
