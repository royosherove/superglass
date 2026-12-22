import type { ScreenRect } from '../../../ui/inspector/anchor'

/*
 * Where the card of a shape stands in the frame of an embedded diagram: in the corner nearest to its shape
 * that does not cover the shape. An upper corner is under the bar of the reader, which stands in the upper
 * middle of the frame, so the card never covers the bar. Where every corner covers some of the shape, the card
 * takes the one that covers least. A frame too small for a card has none.
 */

export interface Size {
  width: number
  height: number
}

/** How wide the card is. */
export const CARD_WIDTH = 240
/** How far the card stands from the edges of the frame. */
export const FROM_EDGE = 8
/** How far under the top of the frame a card in an upper corner stands: under the bar of the reader. */
export const UNDER_THE_BAR = 56
/** The least frame that has a card. */
export const LEAST_FRAME: Size = { width: 360, height: 260 }

export const roomForACard = (frame: Size): boolean => frame.width >= LEAST_FRAME.width && frame.height >= LEAST_FRAME.height

/** A corner of the frame, as the distances that a style lays the card by. */
export type CardPlace = { top: number; left: number } | { top: number; right: number } | { bottom: number; left: number } | { bottom: number; right: number }

const CORNERS = [
  { upper: true, onLeft: true },
  { upper: true, onLeft: false },
  { upper: false, onLeft: true },
  { upper: false, onLeft: false },
] as const
type Corner = (typeof CORNERS)[number]

function boxIn(frame: Size, card: Size, { upper, onLeft }: Corner): ScreenRect {
  const left = onLeft ? FROM_EDGE : frame.width - FROM_EDGE - card.width
  const top = upper ? UNDER_THE_BAR : frame.height - FROM_EDGE - card.height
  return { left, top, right: left + card.width, bottom: top + card.height }
}

const shared = (from: number, to: number, otherFrom: number, otherTo: number): number => Math.max(0, Math.min(to, otherTo) - Math.max(from, otherFrom))
const covered = (a: ScreenRect, b: ScreenRect): number => shared(a.left, a.right, b.left, b.right) * shared(a.top, a.bottom, b.top, b.bottom)
const apart = (a: ScreenRect, b: ScreenRect): number => Math.hypot(a.left + a.right - b.left - b.right, a.top + a.bottom - b.top - b.bottom)

const placeOf = ({ upper, onLeft }: Corner): CardPlace => {
  const down = upper ? { top: UNDER_THE_BAR } : { bottom: FROM_EDGE }
  return onLeft ? { ...down, left: FROM_EDGE } : { ...down, right: FROM_EDGE }
}

/** The corner for a card of this size at a shape that stands here, in a frame that has room for a card. */
export function cornerFor(frame: Size, shape: ScreenRect, card: Size): CardPlace {
  const tried = CORNERS.map((corner) => {
    const box = boxIn(frame, card, corner)
    return { corner, covers: covered(box, shape), far: apart(box, shape) }
  })
  tried.sort((a, b) => a.covers - b.covers || a.far - b.far)
  return placeOf(tried[0].corner)
}
