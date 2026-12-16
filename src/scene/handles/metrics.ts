/**
 * Sizes of the handles, in CSS pixels on screen: handles keep a constant size whatever the zoom, so none of these
 * are world units. Kept in one place because they are tuned against each other (and against what other modules
 * draw around a selected shape: connection dots just outside each side, the floating toolbar above).
 */

/** Square resize handles. Corners are the primary ones; sides are a touch smaller so the frame stays light. */
export const CORNER_SIZE = 9
export const SIDE_SIZE = 7

/**
 * The round rotate knob. It floats just outside the north-east corner (this far east of it and this far beyond
 * the north side) rather than above the middle of the north side: that spot belongs to the north connection dot,
 * and staying this close to the shape keeps the knob below a toolbar floating above the selection.
 */
export const KNOB_SIZE = 16
export const KNOB_EAST = 15
export const KNOB_NORTH = 6

/** Border of every two-tone handle. */
export const BORDER = 1.5

/** Extra reach around a handle that still grabs it (added to its radius). Fingers get more than mice. */
export const HIT_PAD = 4.5
export const HIT_PAD_COARSE = 11

/** Default width of the lines drawn with the handles (the frame around a shape, the gizmo's stalk). */
export const FRAME_WIDTH = 1.25

/**
 * Pointer travel before a press on a handle becomes a drag, so a click (or double-click) changes nothing.
 * Fingers are far less steady than a mouse.
 */
export const DRAG_THRESHOLD = { mouse: 3, pen: 4, touch: 8 } as const

/**
 * The handle that changes the shape's height: an upright capsule this wide and twice as tall, on a post beside
 * the shape (heightStand.ts, HeightHandle.tsx). A form of its own: the rotate knob and the connection dots are
 * discs. Never wider than the rotate knob.
 */
export const HEIGHT_SIZE = 14
/**
 * How far to the right of its corner of the room the shape takes up the capsule's foot stands, on screen. The
 * rotate knob stands at that corner in one view of four: this is the least at which what is drawn of the two
 * keeps 5 px apart at rest from wherever the camera looks (5.3 px at the least, measured in the app; the one
 * under the pointer is drawn a pixel larger all round, so it is a pixel less then).
 */
export const HEIGHT_OUTSET = 36
/**
 * How near the capsule comes on a shape too small on screen for its corner handles (no knob stands there then):
 * the nearest at which what is drawn of it keeps 5 px off the connection dot outside a side, which stands 14 px
 * out, also while the capsule is lit. Seen along a side, the corner and that dot are one place on screen.
 */
export const HEIGHT_NEAR = 31
/**
 * How far above its foot the capsule and the plate that says the height reach, where the plate stands on the
 * capsule's right: the floating toolbar keeps clear. The plate's sentence under a resting pointer is three
 * lines (the last says what a double click does) and begins a line under the capsule's middle there; a plate
 * on the left stands that line higher (heightStand.ts `plateRise`, `heightReach`).
 */
export const HEIGHT_REACH = 64
/** One line of a plate's words as it is drawn (Readout.tsx: its type at 1.3), in whole pixels. */
export const PLATE_LINE = 16
/**
 * The plate beside a handle (Readout.tsx) stands this far to the side of its point and is as wide as its words,
 * up to `PLATE_WRAP`: there a sentence breaks into lines, so that it ends before what stands beside its handle
 * (heightStand.ts places the sentences round the height's handle by these two).
 */
export const PLATE_ASIDE = 14
export const PLATE_WRAP = 168
/** How far over its point a plate is hung, and how far to the right of it where it is hung straight beside it (Readout.tsx). */
export const PLATE_LIFT = 12
export const PLATE_BESIDE = KNOB_SIZE / 2 + 8
/** What the padding and the border of a plate add to its lines and to its words, and the fewest letters that a line of it holds. */
export const PLATE_EDGES = 8
export const PLATE_LETTERS = 20
/** How tall and how wide a plate of so many letters is reckoned on the page: rather a line too many and too wide than too few. */
export const plateTall = (letters: number): number => Math.ceil(letters / PLATE_LETTERS) * PLATE_LINE + PLATE_EDGES
export const plateWide = (letters: number): number => Math.min(1, letters / PLATE_LETTERS) * PLATE_WRAP + 2 * PLATE_EDGES
/**
 * How wide the page draws each printable ASCII letter of a plate, in thousandths of the size of its type: index 0
 * is the space (code 32), the last entry is `~`, and a digit is as wide as every other digit. Read from the `hmtx`
 * table of the label font at weight 600, in which Readout.tsx draws a plate; read them anew if the font changes.
 */
const PLATE_ADVANCES = [
  200, 302, 315, 642, 501, 802, 635, 153, 298, 298, 380, 465, 232, 364, 242, 417, 507, 507, 507,
  507, 507, 507, 507, 507, 507, 507, 304, 266, 465, 465, 465, 456, 789, 552, 542, 533, 545, 513,
  489, 537, 557, 243, 512, 549, 493, 627, 588, 544, 526, 521, 537, 513, 516, 557, 540, 771, 538,
  528, 480, 366, 417, 366, 439, 457, 213, 478, 498, 477, 498, 484, 333, 490, 491, 235, 231, 478,
  219, 747, 491, 490, 502, 502, 342, 446, 328, 489, 460, 677, 466, 446, 412, 334, 180, 334, 501,
]
const PLATE_WIDEST = Math.max(...PLATE_ADVANCES)
/** The type of a plate as Readout.tsx sets it at the usual text size: its size, the room after each letter, and what its padding adds to its words and to its lines. */
const PLATE_TYPE = 12
const PLATE_SPACING = 0.01 * PLATE_TYPE
const PLATE_PAD_WORDS = 14
const PLATE_PAD_LINES = 6
const wordsWide = (words: string): number =>
  [...words].reduce((wide, letter) => wide + ((PLATE_ADVANCES[letter.charCodeAt(0) - 32] ?? PLATE_WIDEST) * PLATE_TYPE) / 1000 + PLATE_SPACING, 0)
/**
 * How wide and how tall the page draws a plate for its words at the usual text size, never smaller and larger by
 * two pixels at the most: a sentence breaks after a space or a hyphen where the next word has no room on its line.
 * `plateTall` and `plateWide` reckon by a count of letters and rather a line too many, which suits a card that
 * only has to be whole on the stage; a plate that looks for room between lines is reckoned by its words.
 */
export function plateDrawn(words: string): { wide: number; tall: number } {
  const room = PLATE_WRAP - PLATE_PAD_WORDS
  let [lines, line] = [1, '']
  for (const piece of words.split(/(?<=[ -])/)) {
    // A space at the end of a line takes no room.
    if (line !== '' && wordsWide((line + piece).trimEnd()) > room) [lines, line] = [lines + 1, '']
    line += piece
  }
  return { wide: lines > 1 ? PLATE_WRAP : Math.min(PLATE_WRAP, Math.ceil(wordsWide(words) + PLATE_PAD_WORDS)), tall: lines * PLATE_LINE + PLATE_PAD_LINES }
}
/**
 * The move controls of a shape (the gizmo's arrows and square, the lift arrow) stand this far
 * outside a corner of the room the shape takes up (the south-west one as the 3D view opens: west and south of
 * it), level with its top: never on the shape, whose face is where it is grabbed to move it and where its name
 * is, and far enough for an arrow to run alongside a side without crossing the corner handle. See crowding.ts.
 */
export const GIZMO_OUTSET = 24

/* The arrows (3ds Max style gizmo; the upright one is also the lift arrow), measured from where they start. */
export const AXIS_FROM = 9
export const AXIS_TO = 44
export const ARROW_HEAD = 12
export const ARROW_HEAD_RADIUS = 4.25
export const SHAFT_RADIUS = 1
/** Half-width of the band along an arrow that grabs it (the usual extra reach is added on top). */
export const ARROW_GRAB_RADIUS = 2
/** The square between the X and Z arrows that moves freely on the layer plane: from PLANE_FROM to PLANE_TO on both. */
export const PLANE_FROM = 9
export const PLANE_TO = 23

/* Connector handles. */
export const END_SIZE = 12
/**
 * A connector's end is something to take hold of, on a thin line next to a shape: it is grabbed from a little
 * further out than other handles (pixels added to its radius, before the usual extra reach), and it wears a soft
 * ring while the pointer is on it.
 */
export const END_REACH = 3
export const END_HALO = 13
/** A square that sets the width of a picked loop stands this far outside the line at the middle of its arch: clear of the arrowhead, which lies about that middle. */
export const LOOP_SQUARE_OUT = 12
export const WAYPOINT_SIZE = 9
export const MID_SIZE = 7
/** The bend point in hand (Delete removes it): a larger dot, with a ring of the selection's colour round it. */
export const IN_HAND_SIZE = 11
export const IN_HAND_RING = 15
/**
 * Where a connector's end may stand (attach.ts has the rule and its other distances). The middle of a shape is
 * the shape as a whole: its outline shrunk to this part about its centre. An end let go there attaches
 * automatically; anywhere else on the shape it stands on the outline beside the pointer. A share, not pixels.
 */
export const MIDDLE_PART = 0.5
/** An end on a wall at the back of its shape follows the pointer while its dot there is this close to it (3D). */
export const SLIDE_REACH_PX = 14

/*
 * Crowding: which handles to drop when a shape or a leg is small on screen, so they never pile up and never
 * cover the shape they belong to (crowding.ts has the rule and what it promises).
 */
/** Over the shape itself a handle grabs only this far beyond what is drawn of it: its extra reach is all outside. */
export const INSIDE_PAD = 1
/** A side handle needs this much side on screen to sit between the two corner handles with air on both sides… */
export const MIN_SIDE_FOR_SIDE_HANDLE = 40
/** …and this much room across the shape, or it would crowd its twin on the opposite side. */
export const MIN_ACROSS_FOR_SIDE_HANDLE = 28
/** Below this (in either direction) the corner handles would crowd each other: the shape is just a shape. */
export const MIN_SIDE_FOR_CORNERS = 24
/** A leg needs this much length on screen to get a bend handle between its ends. */
export const MIN_LEG_FOR_BEND = 30

/**
 * Draw order. Everything here ignores depth, so order alone decides what is on top:
 * lines under halos under arrows under handles, and the handle in use above all.
 */
export const ORDER = { line: 1000, halo: 1010, arrow: 1020, grip: 1030, hot: 1040 } as const

/**
 * Which handle wins when several are under the pointer (lower wins). Small, precise handles beat long ones:
 * an arrow can be grabbed anywhere along its length, a corner only at the corner.
 */
export const PRIORITY = { point: 0, corner: 1, side: 2, plane: 3, arrow: 4, ghost: 5 } as const

/** A sight line closer than this to an axis (cosine) cannot tell positions along that axis apart: hide its handle. */
export const AXIS_BLIND_COSINE = 0.97
/**
 * Sine of the angle between the sight line and a layer plane below which the plane is seen too edge-on to drag
 * anything on it: handles that work on the plane (resize, rotate, bends, the gizmo's square) step aside.
 */
export const PLANE_BLIND_SINE = 0.1
