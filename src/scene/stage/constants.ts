import { CLICK_TRAVEL } from '../../pointer/gestures'

/** Tuning for the camera rig, the lights and the layer sheets. Angles are in radians unless a name says otherwise. */

const DEG = Math.PI / 180

/** Vertical field of view of the 3D lens, in degrees. */
export const FOV_DEG = 35
/** tan(fov / 2) of the 3D lens. */
export const FULL_TAN = Math.tan((FOV_DEG / 2) * DEG)
/**
 * tan(fov / 2) of the narrowest lens the perspective camera is ever given. At one degree it is indistinguishable
 * from a parallel projection, which lets 2D ↔ 3D and perspective ↔ orthographic changes swap cameras with no jump.
 */
export const FLAT_TAN = Math.tan(0.5 * DEG)

/** The default 3D viewpoint: over the south-east corner, looking north-west, like a page tilted away from you. */
export const ISO_AZIMUTH = 35 * DEG
export const ISO_POLAR = 55 * DEG
/** How far below the horizon the camera may go: enough to inspect layers under the ground layer. */
export const MAX_POLAR = 120 * DEG

/** Zoom limits as screen pixels per world unit (0.02 = 2 %, 16 = 1600 %). */
export const MIN_SCALE = 0.02
export const MAX_SCALE = 16
/** "Fit" never zooms in past this: three boxes should not fill the whole stage. */
export const MAX_FIT_SCALE = 2
/**
 * Space left around what "fit" frames, as a fraction of its size. A diagram should fill the stage, so this is
 * only what keeps it off the edges:
 */
export const FIT_PADDING = {
  /** Everything, in the 2D view: the shapes and connectors themselves. */
  content: 0.06,
  /** Everything, in the 3D view with the sheets on: the sheets already keep the shapes well inside their edges. */
  sheets: 0.03,
  /** A selection: room for its handles and the toolbar that floats over it. */
  selection: 0.12,
} as const
/**
 * Height kept free at the top and at the bottom of the stage when the interface is showing, in CSS pixels: the
 * floating bars along the bottom edge (38 px tall, 12 px from the edge) and a little air. Kept free at the top
 * as well so that what is framed stays in the middle.
 */
export const BAR_ROOM = 56
/**
 * The corner the view bars take in the 3D view, in CSS pixels from the stage's bottom right-hand corner: the
 * Camera bar over the Zoom and grid bar, each 38 px tall and 258 px wide, 6 px apart and 12 px from the edges
 * (ui/chrome/chrome.css), and a little air. The Camera bar stands above the strip `BAR_ROOM` keeps free.
 */
export const BAR_CORNER = { width: 276, height: 100 } as const
/**
 * The corner the view cube keeps in the 3D view, in CSS pixels from the stage's top right-hand corner: the cube
 * is 60 px across and its middle stands 68 px from both edges (ViewCube.tsx), so as it turns it reaches this
 * far in and down at the most.
 */
export const CUBE_CORNER = { width: 120, height: 120 } as const

/** Durations of programmatic camera moves, in seconds. */
export const DURATION = {
  /** 2D ↔ 3D. */
  mode: 0.6,
  /** Top / Front / Side / Iso and the view cube. */
  view: 0.5,
  fit: 0.45,
  /** Saved views. */
  pose: 0.6,
  /** Perspective ↔ orthographic. */
  projection: 0.45,
  /** Keyboard zoom / pan / orbit steps: short, so held keys read as continuous motion. */
  nudge: 0.18,
} as const

/** One notch of a mouse wheel zooms by 20 % (natural log), on every platform. */
export const NOTCH_STEP = Math.log(1.2)
/** A wheel that reports lines rather than pixels (Firefox) turns this many a notch. */
export const LINES_PER_NOTCH = 3
/**
 * Wheel events that do not say how many notches they are (Cmd / Ctrl + two fingers on a trackpad, a free-spinning
 * wheel): natural-log zoom per pixel of scroll. 100 px is about 20 %.
 */
export const WHEEL_RATE = 0.0018
/** Trackpad pinch arrives as ctrl + wheel with much smaller deltas. */
export const PINCH_RATE = 0.011
/** A single wheel event never zooms by more than this (natural log), however fast the wheel was spun. */
export const WHEEL_MAX_STEP = 0.45
/** Time constant of the wheel-zoom glide, in seconds. */
export const ZOOM_GLIDE = 0.055

/**
 * Pointer travel (CSS px) before a press becomes a camera drag, so a right-click never nudges the view.
 * The mouse value matches the context menu's own idea of a click (overlay/rightClick.ts): a press is either
 * a click that opens the menu or a drag that moves the camera, never both.
 */
export const DRAG_THRESHOLD = { mouse: CLICK_TRAVEL, touch: 6 } as const

/** How long drags trail the pointer, in seconds: 2D stays glued to the hand, 3D gets a little weight. */
export const DRAG_SMOOTH = { flat: 0.02, spatial: 0.06 } as const

/** How often the zoom read-out in the UI is refreshed while the camera moves, in milliseconds. */
export const ZOOM_PUBLISH_INTERVAL = 100

/**
 * How often the rig looks whether the part of the stage that the cards of the interface leave free has changed,
 * in milliseconds: no more often than the page's layout is read for it (four times a second).
 */
export const FREE_WATCH = 260
/**
 * For this long after a stage opens or takes another document, a change of its free part is followed at once
 * and not with a move, in milliseconds: the interface is still being laid out, and a first picture that slides
 * aside a moment after it appears reads as a fault.
 */
export const FREE_SETTLE = 2500
/**
 * A free part that is no more than this many pixels another on every side is not followed: a card that is a
 * hair wider or narrower for the words it holds just now (a digit more, a scroll bar) has not come, gone or
 * grown, and the drawing must not twitch with it. Every view's card has one width (Story's 320 px, Simulate's
 * 340, Observe's 360), so a card that is another view's is followed: they differ by 20
 * px and more. A fit that is asked for frames into the part as it is.
 */
export const FREE_STEP = 8
/** And for this long after the stage changes size, which frames at once itself: what its cards then ask for is part of the same change. */
export const FREE_SETTLE_RESIZED = 700

/** Angles within this of zero / each other count as equal (radians). */
export const ANGLE_EPSILON = 1e-4
