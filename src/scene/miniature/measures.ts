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

/** The model swells from nothing to its size in this long: milliseconds. No longer than `NO_RAY_MS`: it takes a press only when it is whole. */
export const POP_MS = 240
/** Once the pointer has left it and its shape for `GONE_MS` it shrinks to nothing in this long: both together are no longer than `REST_MS`. */
export const GO_MS = 120
/** The least size the model is drawn at while it comes and goes, in its own sizes: under a pixel, and never nought. */
export const SPECK = 0.001
/** A frame of the stage that took longer than this is slow, in milliseconds: the movement that begins after it is done in one frame. */
export const SLOW_FRAME_MS = 50

/** One turn of the standing model about its upright axis takes this long: milliseconds. */
export const TURN_MS = 20_000
/** A step of the turn comes no sooner than this after the frame before it began: milliseconds. */
export const TURN_STEP_MS = 30
/** ...and no sooner after that frame ended than this many times what the frame took of the main thread. */
export const TURN_STEP_OF_FRAME = 3
/** The turn rests once the pointer has not moved for this long, in milliseconds, and turns on with its next move. */
export const TURN_RESTS_MS = 60_000
/**
 * The upright round that holds the turning model has this many points at its foot and as many at its head. They
 * stand 1 / cos(pi / 16), 2 per cent, farther out than the farthest corner swings, so the lines between them
 * pass outside the swing.
 */
export const ROUND_POINTS = 16

/** Under the pointer the model is this many times its size... */
export const GROWN_TIMES = 2
/** ...or the largest size under that which has a place on its side of the shape, tried in steps of this. */
export const GROWN_STEP = 0.1
/** It moves to its grown place, and back to its small one, in this long: milliseconds. */
export const GROW_MS = 180
