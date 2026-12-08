import type { MarkerShape, MarkerSize } from './choice'
import type { Box, Point, Size } from './place'

/**
 * The forms of the marker on what is selected, each held ONCE, as numbers both painters read: the stage's
 * (src/scene/hereMarker/herePaint.ts, a canvas) and the small picture in Settings (an svg). A form is given in
 * a box of 1 x 1, y down, ITS TIP AT THE MIDDLE OF THE LOWER EDGE, as lines a painter joins: a round edge is
 * given as its points.
 *
 * A DROP is a round head whose sides run straight to the tip, with a white dot in the head: a map's marker.
 * A PIN is a ring with a hole on a needle that tapers to the tip: a breakpoint's mark is a filled eight-sided
 * sign on a thin stem, and a ring with a hole is not taken for it. An ARROW points down at its item.
 */

export interface Outline {
  /** The form's edge, a closed line that begins at the tip. */
  body: readonly Point[]
  /** The hole of a ring: what lies under the marker is seen through it. */
  hole: readonly Point[] | null
  /** The white dot in a drop's head. */
  dot: readonly Point[] | null
}

/** How large the marker is on the screen, at any zoom: its rims are part of it. */
export const SIZE_PX: Readonly<Record<MarkerSize, Size>> = {
  small: { width: 28, height: 36 },
  medium: { width: 32, height: 42 },
  large: { width: 40, height: 52 },
}

/** The rim that stands off the canvas. */
export const OUTER_RIM = 2
/** The rim between it and the marker's colour. */
export const INNER_RIM = 1

/** The room a form is drawn in, inside the two rims of a marker `size` large with its top left corner at (0, 0). */
export function formBox(size: Size): Box {
  const rims = OUTER_RIM + INNER_RIM
  return { x: rims, y: rims, width: size.width - 2 * rims, height: size.height - 2 * rims }
}

/** A round edge is given as a point for each of this many steps of a full turn. */
const TURN_STEPS = 48
/** The dot in a drop's head, as a share of the head. */
const DOT_OF_HEAD = 0.36
/** The hole of a pin's ring, as a share of the head. */
const HOLE_OF_HEAD = 0.46
/** Half of a pin's needle where it leaves the ring, as a share of the form's width. */
const NEEDLE_HALF = 0.11
/** Half of an arrow's shaft, as a share of the form's width. */
const SHAFT_HALF = 0.18
/** Where an arrow's head begins, from the top. */
const ARROW_HEAD_FROM = 0.46

const TIP: Point = { x: 0.5, y: 1 }

/**
 * A round head as wide as the form, at its top, as the points of a circle from `from` to `to` (angles of a
 * clock that reads 0 at the right and grows downward). `aspect`: the form's width over its height: the head
 * is a circle on the screen, so in the box of 1 x 1 it is `aspect` high.
 */
function round(aspect: number, share: number, from: number, to: number): Point[] {
  const steps = Math.max(2, Math.ceil((Math.abs(to - from) / (2 * Math.PI)) * TURN_STEPS))
  return Array.from({ length: steps + 1 }, (_, step) => {
    const angle = from + ((to - from) * step) / steps
    return { x: 0.5 + 0.5 * share * Math.cos(angle), y: (0.5 + 0.5 * share * Math.sin(angle)) * aspect }
  })
}

/** A head on the tip: from the tip to the head's edge `opens` to the right of straight down, round over the top, and back to the tip. */
function headOnTip(aspect: number, opens: number): Point[] {
  return [TIP, ...round(aspect, 1, Math.PI / 2 - opens, -1.5 * Math.PI + opens)]
}

const wholeTurn = (aspect: number, share: number): Point[] => round(aspect, share, 0, 2 * Math.PI).slice(1)

/** The form of a marker in a box of 1 x 1 that is drawn `aspect` times as wide as it is high (`aspect` under 1: a marker is taller than wide). */
export function outlineOf(shape: MarkerShape, aspect: number): Outline {
  if (shape === 'drop') {
    // The sides leave the head where a line from the tip touches it: the head's radius over the way from its middle to the tip.
    const touches = Math.acos(0.5 / (1 / aspect - 0.5))
    return { body: headOnTip(aspect, touches), hole: null, dot: wholeTurn(aspect, DOT_OF_HEAD) }
  }
  if (shape === 'pin') return { body: headOnTip(aspect, Math.asin(NEEDLE_HALF / 0.5)), hole: wholeTurn(aspect, HOLE_OF_HEAD), dot: null }
  const left = 0.5 - SHAFT_HALF
  const right = 0.5 + SHAFT_HALF
  const body: Point[] = [TIP, { x: 1, y: ARROW_HEAD_FROM }, { x: right, y: ARROW_HEAD_FROM }, { x: right, y: 0 }, { x: left, y: 0 }, { x: left, y: ARROW_HEAD_FROM }, { x: 0, y: ARROW_HEAD_FROM }]
  return { body, hole: null, dot: null }
}
