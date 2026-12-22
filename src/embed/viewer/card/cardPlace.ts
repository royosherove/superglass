import type { ScreenRect } from '../../../ui/inspector/anchor'

/*
 * Where the card of a shape stands in the frame of an embedded diagram: in a corner, clear of everything that
 * stands over the stage and does not yield, such as the bar of the reader and the plate that says where the
 * reader is. From its corner the card moves toward the middle of the frame, down or up, until it is clear of
 * them; a corner where it then has no room is not taken. Of the corners left it takes one that does not cover
 * its shape, of those one that covers least of the neighbours that its map names, and of those the nearest to
 * its shape. A frame too small for a card has none, and so has one where no corner has room.
 */

export interface Size {
  width: number
  height: number
}

/** How wide the card is. */
export const CARD_WIDTH = 240
/** How far the card stands from the edges of the frame and from what stands over the stage. */
export const FROM_EDGE = 8
/** How far under the top of the frame the bar of the reader ends, with the room under it: a card is never taller than the frame is under that. */
export const UNDER_THE_BAR = 56
/** The least frame that has a card. */
export const LEAST_FRAME: Size = { width: 360, height: 260 }

export const roomForACard = (frame: Size): boolean => frame.width >= LEAST_FRAME.width && frame.height >= LEAST_FRAME.height

/** What is around a card. */
export interface Around {
  /** The shape that the card is of. */
  shape: ScreenRect
  /** The boxes that stand and that the card keeps clear of. One more thing that stands is one more entry. */
  stands: readonly ScreenRect[]
  /** The neighbours of the shape that the map of the card names. */
  neighbours: readonly ScreenRect[]
}

/** A corner of the frame, as the distances that a style lays the card by. */
export type CardPlace = { top: number; left: number } | { top: number; right: number } | { bottom: number; left: number } | { bottom: number; right: number }

const CORNERS = [
  { upper: true, onLeft: true },
  { upper: true, onLeft: false },
  { upper: false, onLeft: true },
  { upper: false, onLeft: false },
] as const
type Corner = (typeof CORNERS)[number]

const shared = (from: number, to: number, otherFrom: number, otherTo: number): number => Math.max(0, Math.min(to, otherTo) - Math.max(from, otherFrom))
const covered = (a: ScreenRect, b: ScreenRect): number => shared(a.left, a.right, b.left, b.right) * shared(a.top, a.bottom, b.top, b.bottom)
const apart = (a: ScreenRect, b: ScreenRect): number => Math.hypot(a.left + a.right - b.left - b.right, a.top + a.bottom - b.top - b.bottom)
/** A box with the room that the card keeps from it on every side. */
const withRoom = ({ left, top, right, bottom }: ScreenRect): ScreenRect => ({ left: left - FROM_EDGE, top: top - FROM_EDGE, right: right + FROM_EDGE, bottom: bottom + FROM_EDGE })

/** The box of a card in a corner, clear of what stands; null where the corner has no room for it. */
function boxIn(frame: Size, card: Size, { upper, onLeft }: Corner, stands: readonly ScreenRect[]): ScreenRect | null {
  const left = onLeft ? FROM_EDGE : frame.width - FROM_EDGE - card.width
  const from = (top: number): ScreenRect => ({ left, top, right: left + card.width, bottom: top + card.height })
  const kept = stands.map(withRoom)
  let box = from(upper ? FROM_EDGE : frame.height - FROM_EDGE - card.height)
  // Each step leaves a box behind for good, so there are no more steps than boxes.
  for (let steps = 0; steps <= kept.length; steps++) {
    const inTheWay = kept.find((stood) => covered(box, stood) > 0)
    if (!inTheWay) return box.top >= FROM_EDGE && box.bottom <= frame.height - FROM_EDGE ? box : null
    box = from(upper ? inTheWay.bottom : inTheWay.top - card.height)
  }
  return null
}

function placeOf(frame: Size, box: ScreenRect, { upper, onLeft }: Corner): CardPlace {
  const down = upper ? { top: box.top } : { bottom: frame.height - box.bottom }
  return onLeft ? { ...down, left: FROM_EDGE } : { ...down, right: FROM_EDGE }
}

/** The corner for a card of this size with this around it, in a frame that has room for a card; null where no corner has room. */
export function cornerFor(frame: Size, card: Size, { shape, stands, neighbours }: Around): CardPlace | null {
  const tried = CORNERS.flatMap((corner) => {
    const box = boxIn(frame, card, corner, stands)
    return box ? [{ corner, box, onShape: covered(box, shape), onNeighbours: neighbours.reduce((sum, one) => sum + covered(box, one), 0), far: apart(box, shape) }] : []
  })
  tried.sort((a, b) => a.onShape - b.onShape || a.onNeighbours - b.onNeighbours || a.far - b.far)
  return tried.length > 0 ? placeOf(frame, tried[0].box, tried[0].corner) : null
}
