import type { ID } from '../../model/types'
import { REST_MS, STILL_MS, STILL_PX } from './measures'

interface Step {
  x: number
  y: number
  at: number
}

/** The clock of a pointer's rest on a shape. Times are milliseconds of one clock; places are pixels. */
export interface Rest {
  /** The shape under the pointer is this one now, or none. */
  hovers: (nodeId: ID | null, now: number) => void
  /** The hand moved the pointer. */
  moves: (x: number, y: number, now: number) => void
  /** A press, the end of a gesture or a move of the view: the hand did not point at what is under the pointer now. */
  breaks: () => void
  /** When the pointer will have come to rest if nothing more happens; null where it cannot: no shape, or the hand has not pointed. */
  due: () => number | null
  /** The shape the pointer rests on at `now`, or null. */
  on: (now: number) => ID | null
  /** Whether the pointer came onto the shape under it after the last break: it did not stay on it through a press. */
  cameAnew: () => boolean
}

/**
 * A pointer rests on a shape when that shape has been under it for `REST_MS` without a break, the pointer
 * travelled `STILL_PX` at the most in the last `STILL_MS`, and the hand has moved since the last break. So a
 * pointer that crosses a shape raises nothing, and neither does a shape that a gesture or the view brought under it.
 */
export function createRest(): Rest {
  let shape: ID | null = null
  let since = 0
  let pointed = false
  let anew = false
  let trail: Step[] = []

  /** The moment from which the last `STILL_MS` hold no more than `STILL_PX` of travel. */
  const stillAt = (): number => {
    let travelled = 0
    for (let i = trail.length - 1; i > 0; i--) {
      travelled += Math.hypot(trail[i].x - trail[i - 1].x, trail[i].y - trail[i - 1].y)
      if (travelled > STILL_PX) return trail[i].at + STILL_MS
    }
    return Number.NEGATIVE_INFINITY
  }

  const due = (): number | null => (shape !== null && pointed ? Math.max(since + REST_MS, stillAt()) : null)

  return {
    hovers(nodeId, now) {
      if (nodeId === shape) return
      shape = nodeId
      since = now
      anew = nodeId !== null
    },
    moves(x, y, now) {
      pointed = true
      // One step older than the window stays: the travel into the window starts from it.
      const first = trail.findIndex((step) => step.at > now - STILL_MS)
      trail = [...trail.slice(Math.max(0, (first === -1 ? trail.length : first) - 1)), { x, y, at: now }]
    },
    breaks() {
      pointed = false
      anew = false
      trail = []
    },
    due,
    on(now) {
      const at = due()
      return at !== null && now >= at ? shape : null
    },
    cameAnew: () => anew,
  }
}

/**
 * What the scene says of the model that stands: the pointer is on it; it stands right of, left of or below its
 * shape, not above it; it is in hand: grown under the pointer, or not yet left by it.
 */
const said = { pointerOn: false, notAbove: false, inHand: false }
const listeners = new Set<() => void>()

/** True while the pointer is on a small model: the model is the first thing a press there would land on. */
export const pointerOnModel = (): boolean => said.pointerOn

/**
 * True while the card of the pointer (src/ui/whatIs) would lie on a small model: the pointer is on the model, the
 * model is in hand and grown, or it does not stand above its shape: beside the shape and below it is where that
 * card comes.
 */
export const cardWouldCoverModel = (): boolean => said.pointerOn || said.inHand || said.notAbove

/** The scene says what has changed of the model that stands. Whoever listens hears where that moves the card. */
export function sayOfModel(change: Partial<typeof said>): void {
  const before = cardWouldCoverModel()
  Object.assign(said, change)
  if (cardWouldCoverModel() !== before) for (const listener of listeners) listener()
}

/** Calls the listener whenever `cardWouldCoverModel` changes its answer; what it returns ends that. */
export function onCardWouldCoverModel(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
