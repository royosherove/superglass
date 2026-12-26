import { countAt } from './take'
import type { Take } from './take'

/**
 * The mark of the pointer of a take: for a take and a moment, where a drawn arrow stands and whether a ring is
 * shown around its tip, and the drawing of both. The arrow is a shape of the app's own: never the pointer of the
 * system, and no picture file. A film of a take draws it on a copy of each of its pictures
 * (../export/recording.ts), and a replay on a canvas of the page that lies over the stage
 * (../ui/record/LookMarks.tsx); the stage itself never draws it.
 *
 * Pure: no store, no stage and no page. The drawing goes to the pen that it is handed.
 */

/**
 * The sizes of the mark, in pixels of the screen as the take was recorded: the height of the arrow, the radius
 * of the ring as it appears and at its widest, and the widths of the edge of the arrow and of the ring. A film
 * scales them with its picture, so the arrow is as large beside the drawing as a pointer was on the screen.
 */
export const POINTER_MARK = { arrow: 24, ringFrom: 6, ringTo: 20, edge: 1.5, ring: 2.5 } as const

/** A ring is shown for this long from a press, growing. */
export const RING_MS = 300

/** The arrow is white with a dark edge, and the ring the same: both read on a light drawing and on a dark one. */
const PAPER = '#ffffff'
const INK = '#111827'

/**
 * The outline of the arrow from its tip, in parts of its height: down the left edge, in to the notch, around
 * the tail, and along the wing back to the tip.
 */
const ARROW: ReadonlyArray<readonly [x: number, y: number]> = [
  [0, 0],
  [0, 0.86],
  [0.2, 0.68],
  [0.34, 1],
  [0.47, 0.945],
  [0.33, 0.635],
  [0.6, 0.635],
]

export interface PointerMark {
  /** The tip of the arrow, as shares of the box of the stage from its left edge and from its top. */
  readonly x: number
  readonly y: number
  /** How far the ring of a press has grown, from 0 to 1; null where none is shown. */
  readonly ring: number | null
}

/** Whether a take holds where a hand moved the pointer: only then can a film show it. */
export function holdsPointer(take: Take): boolean {
  return (take.pointer?.length ?? 0) > 0
}

/**
 * The mark `ms` after the press on Record: the arrow where the pointer was last noted, with a ring while a press
 * is younger than `RING_MS`, however soon the button was let go. Null before the pointer first moved over the
 * canvas and from where it left the canvas.
 */
export function markAt(take: Take, ms: number): PointerMark | null {
  const track = take.pointer ?? []
  const noted = countAt(track, ms)
  const place = noted === 0 ? null : track[noted - 1].is
  if (!place) return null
  for (let at = noted - 1; at >= 0 && ms - track[at].ms < RING_MS; at -= 1) {
    // A press: the button is down in this entry and was not in the one before it.
    if (track[at].is?.down && !track[at - 1]?.is?.down) return { x: place.x, y: place.y, ring: (ms - track[at].ms) / RING_MS }
  }
  return { x: place.x, y: place.y, ring: null }
}

/** What the mark is drawn with: the part of the 2D context of a canvas that it needs. */
export type MarkPen = Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'closePath' | 'arc' | 'fill' | 'stroke' | 'fillStyle' | 'strokeStyle' | 'lineWidth' | 'lineJoin'>

/**
 * Draws the mark with the tip of its arrow at (`left`, `top`) in the pixels of the pen, the ring first so that
 * the arrow lies on it. `scale`: how many pixels of the pen one pixel of the screen is.
 */
export function drawMark(pen: MarkPen, ring: number | null, left: number, top: number, scale: number): void {
  if (ring !== null) {
    const radius = (POINTER_MARK.ringFrom + (POINTER_MARK.ringTo - POINTER_MARK.ringFrom) * ring) * scale
    // A dark line under a white one of the same circle: a white ring with a dark edge on both sides.
    for (const [colour, width] of [
      [INK, POINTER_MARK.ring + 2 * POINTER_MARK.edge],
      [PAPER, POINTER_MARK.ring],
    ] as const) {
      pen.beginPath()
      pen.arc(left, top, radius, 0, 2 * Math.PI)
      pen.strokeStyle = colour
      pen.lineWidth = width * scale
      pen.stroke()
    }
  }
  const height = POINTER_MARK.arrow * scale
  pen.beginPath()
  ARROW.forEach(([x, y], at) => (at === 0 ? pen.moveTo(left, top) : pen.lineTo(left + x * height, top + y * height)))
  pen.closePath()
  pen.fillStyle = PAPER
  pen.fill()
  pen.strokeStyle = INK
  pen.lineWidth = POINTER_MARK.edge * scale
  pen.lineJoin = 'round'
  pen.stroke()
}
