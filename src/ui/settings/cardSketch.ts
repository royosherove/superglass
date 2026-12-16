import { CARD_STAYS, stayMs } from '../whatIs/staysFor'
import type { CardStay } from '../whatIs/staysFor'
import type { CardAppears } from './cardAppearsChoices'
import { outline, smallDrawing } from './gestureSketch'
import type { Face, Spot } from './zoneWallSketch'

/**
 * The card of a shape at one moment of its play: what the small picture of Settings' part "Card of a shape"
 * paints (./CardPicture.tsx). The small drawing of the gestures' picture (./gestureSketch.ts) with its two
 * shapes side by side, a pointer that rests on one of them, and that shape's card: where it appears and for how
 * long it stays once the pointer has left the shape, as a person chose them. Pure: the moment is handed in.
 */

/** The picture's size on the page. */
export const CARD_SKETCH = { width: 176, height: 72 } as const

/** The card: a plate, and how far it keeps from the edge of the picture in a corner. */
export const CARD = { width: 44, height: 22, fromEdge: 4 } as const
/** How far right of the tip of the pointer and how far under the shape a card stands that appears beside it. */
const BESIDE = { right: 8, under: 3 }

/** Where the middle of the floor lies on the picture, and how far round the drawing is turned: its two shapes stand side by side. */
const MIDDLE: Spot = [80, 34]
const TURN = 0.45
/** Where the pointer comes from: bare canvas under the floor. */
const COMES_FROM: Spot = [84, 66]

/**
 * A play by the clock, in milliseconds from its beginning: the pointer comes to rest on the shape, a moment later
 * the card comes, the pointer leaves for the bare floor, and from then the time that a person chose is counted.
 */
const [RESTS, CARD_COMES, LEAVES, HAS_LEFT] = [500, 800, 1200, 1500]
/** After the card has gone: a moment with no card, then the pointer goes back to where it came from. */
const [BARE, GOES_BACK] = [400, 400]
/** Where no clock takes the card away the pointer rests as long as the longest time, then moves on to the other shape, whose card stands this long. */
const LONGEST = Math.max(...CARD_STAYS.map(({ ms }) => ms ?? 0))
const [MOVES_ON, OTHER_STANDS] = [400, 900]

/** How long one play of a choice takes, in milliseconds. */
export function cardPlayMs(stay: CardStay): number {
  const stays = stayMs(stay)
  return stays === null ? HAS_LEFT + LONGEST + MOVES_ON + OTHER_STANDS + GOES_BACK : HAS_LEFT + stays + BARE + GOES_BACK
}

/** The moment of a play at which the picture stands when it does not play: the pointer has just left the shape and the card stands. */
export const cardStill = (stay: CardStay): number => HAS_LEFT / cardPlayMs(stay)

export interface CardSketch {
  /** The small drawing in painting order: its floor, then the shape at the left and the shape at the right. */
  faces: Face[]
  /** Where the tip of the pointer is. */
  pointer: Spot
  /** The card that stands, by its top left corner, or none. */
  card: Spot | null
}

/** A glide from 0 to 1 that starts and ends gently, between two times. */
function glide(from: Spot, to: Spot, at: number, begins: number, ends: number): Spot {
  const part = Math.min(1, Math.max(0, (at - begins) / (ends - begins)))
  const eased = part * part * (3 - 2 * part)
  return [from[0] + (to[0] - from[0]) * eased, from[1] + (to[1] - from[1]) * eased]
}

/** The box round an outline: its left, top, right and foot. */
function boxOf(ring: readonly Spot[]): { left: number; top: number; right: number; foot: number } {
  const [xs, ys] = [ring.map(([x]) => x), ring.map(([, y]) => y)]
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), foot: Math.max(...ys) }
}

/** Where the card of a shape stands: in the corner of the picture nearest to the shape and clear of it, or right of the tip of the pointer under the shape. */
function cardPlace(appears: CardAppears, shape: readonly Spot[], tip: Spot): Spot {
  const box = boxOf(shape)
  if (appears === 'beside') return [tip[0] + BESIDE.right, box.foot + BESIDE.under]
  const middle: Spot = [(box.left + box.right) / 2, (box.top + box.foot) / 2]
  const corners: Spot[] = [CARD.fromEdge, CARD_SKETCH.width - CARD.width - CARD.fromEdge].flatMap((left) => [CARD.fromEdge, CARD_SKETCH.height - CARD.height - CARD.fromEdge].map((top): Spot => [left, top]))
  const far = ([left, top]: Spot): number => Math.hypot(left + CARD.width / 2 - middle[0], top + CARD.height / 2 - middle[1])
  const clear = ([left, top]: Spot): boolean => left > box.right || left + CARD.width < box.left || top > box.foot || top + CARD.height < box.top
  return corners.filter(clear).sort((a, b) => far(a) - far(b))[0]
}

/**
 * What the picture shows of a shape's card at a moment of its play, from 0 to 1 of `cardPlayMs`. The pointer comes
 * to rest on the shape at the right, its card comes where `appears` says, the pointer leaves for the bare floor
 * and the card stays for the time of `stay`, counted from the leaving. Where no clock takes the card away it
 * stays until the pointer is on the other shape, whose card comes in its place. The play ends where it began.
 */
export function cardSketch(appears: CardAppears, stay: CardStay, moment: number): CardSketch {
  const at = moment * cardPlayMs(stay)
  const { floor, shapes } = smallDrawing(MIDDLE, TURN)
  const [other, shape] = shapes.map(outline).sort((a, b) => boxOf(a).left - boxOf(b).left)
  /** On a shape: the middle of its top. Off it: the bare floor just under its left corner. */
  const on = (ring: readonly Spot[]): Spot => [(boxOf(ring).left + boxOf(ring).right) / 2, boxOf(ring).top + 7]
  const off: Spot = [boxOf(shape).left + 3, boxOf(shape).foot + 4]
  const faces = [floor, ...shapes.flat()]
  const stays = stayMs(stay)

  if (at < LEAVES) return { faces, pointer: glide(COMES_FROM, on(shape), at, 0, RESTS), card: at >= CARD_COMES ? cardPlace(appears, shape, on(shape)) : null }
  const goes = HAS_LEFT + (stays ?? LONGEST)
  if (at < goes) return { faces, pointer: glide(on(shape), off, at, LEAVES, HAS_LEFT), card: cardPlace(appears, shape, on(shape)) }
  if (stays !== null) return { faces, pointer: glide(off, COMES_FROM, at, goes + BARE, goes + BARE + GOES_BACK), card: null }
  // No clock: the card stands until the pointer is on the other shape, whose card comes in its place and goes with the pointer.
  const [onOther, leavesOther] = [goes + MOVES_ON, goes + MOVES_ON + OTHER_STANDS]
  if (at < onOther) return { faces, pointer: glide(off, on(other), at, goes, onOther), card: cardPlace(appears, shape, on(shape)) }
  if (at < leavesOther) return { faces, pointer: on(other), card: cardPlace(appears, other, on(other)) }
  return { faces, pointer: glide(on(other), COMES_FROM, at, leavesOther, leavesOther + GOES_BACK), card: null }
}
