import type { ID } from '../../model/types'
import { REST_MS, STILL_MS, STILL_PX } from './measures'
import type { Placed, ScreenBox } from './place'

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

/** What a frame of the stage knows of the view and the keys under a model that stands. */
export interface ViewNow {
  /** The view has moved since the hand last pointed. */
  moved: boolean
  /** It has moved only in frames in which the person zoomed. */
  onlyZoomed: boolean
  /** The person zoomed in the frame that the stage draws now. */
  zooming: boolean
  /** A key went down since the frame before. */
  keyed: boolean
  /** The model has begun to go. */
  going: boolean
}

/**
 * Whether the standing model is taken away at once: the view moved under a pointer at rest and not by a zoom of
 * the person alone, or a key went down that brought no zoom. A model that has begun to go is taken by a zoom too.
 */
export const viewTakes = ({ moved, onlyZoomed, zooming, keyed, going }: ViewNow): boolean => (moved && (!onlyZoomed || going)) || (keyed && !zooming)

/** No model stands: nothing of the canvas is kept. */
const NOTHING: readonly ScreenBox[] = []

/**
 * What the scene says of the model that stands: the shape that it is over, null from where it begins to go; the
 * pointer is on it; it is in hand: grown under the pointer,
 * or not yet left by it; and what it keeps of the canvas (`keptFor`), nothing where none stands.
 */
const said: { shape: ID | null; pointerOn: boolean; inHand: boolean; keeps: readonly ScreenBox[] } = { shape: null, pointerOn: false, inHand: false, keeps: NOTHING }
const listeners = new Set<() => void>()
/** Who hears of the model itself: that it stands, over which shape, and that it is in hand. */
const standsListeners = new Set<() => void>()

/** The shape over which a small model stands; null where none does, and from the moment a model begins to go. */
export const modelShape = (): ID | null => said.shape

/** True while the pointer is on a small model: the model is the first thing a press there would land on. */
export const pointerOnModel = (): boolean => said.pointerOn

/** True while the model is in hand: the pointer is on it, or has not yet left the box of the grown one. No card of the pointer (src/ui/whatIs) is there then. */
export const modelInHand = (): boolean => said.pointerOn || said.inHand

/**
 * What the model that stands keeps of the canvas, in its pixels: boxes that the card of the pointer (src/ui/whatIs)
 * lies on none of, so that the hand can always go from the shape onto its model. Nothing where no model stands, and
 * from the moment a model begins to go.
 */
export const modelKeeps = (): readonly ScreenBox[] => said.keeps

/**
 * The boxes a placed model keeps: its own as it stands, its own as it stands grown under the pointer (`grown`;
 * null where it does not grow), and the way from its shape to it: what lies between the shape and the larger of
 * the two on the model's side of the shape, as wide as the shape and the model together.
 */
export function keptFor(small: Placed, grown: Placed | null): ScreenBox[] {
  const boxes = grown ? [small.box, grown.box] : [small.box]
  const { shape, side } = small
  const all = [shape, ...boxes]
  const from = { x: Math.min(...all.map((box) => box.x)), y: Math.min(...all.map((box) => box.y)) }
  const span = { width: Math.max(...all.map((box) => box.x + box.width)) - from.x, height: Math.max(...all.map((box) => box.y + box.height)) - from.y }
  const model = boxes[boxes.length - 1]
  // The model's near side stands off the shape's: the way begins at the one that comes first on the canvas.
  const upright = side === 'above' || side === 'below'
  const first = side === 'above' || side === 'left' ? model : shape
  const begins = upright ? first.y + first.height : first.x + first.width
  const ends = upright ? (side === 'above' ? shape.y : model.y) : side === 'left' ? shape.x : model.x
  const way = upright ? { x: from.x, y: begins, width: span.width, height: Math.max(0, ends - begins) } : { x: begins, y: from.y, width: Math.max(0, ends - begins), height: span.height }
  return [...boxes, way]
}

/** Whether what is kept was said for a model that stands where `small` stands: its box as it stands is the first of the boxes. */
export function saidFor(small: Placed): boolean {
  const [box] = said.keeps
  return box !== undefined && box.x === small.box.x && box.y === small.box.y && box.width === small.box.width && box.height === small.box.height
}

/** The scene says what has changed of the model that stands. Whoever listens hears when that puts it in hand or out of it, or has another stand, or none. */
export function sayOfModel(change: Partial<typeof said>): void {
  const before = modelInHand()
  const shape = said.shape
  Object.assign(said, change)
  const handed = modelInHand() !== before
  if (handed) for (const listener of listeners) listener()
  if (handed || said.shape !== shape) for (const listener of standsListeners) listener()
}

/** Calls the listener whenever `modelInHand` changes its answer; what it returns ends that. */
export function onModelInHand(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Calls the listener whenever another model stands or none, and whenever the hand takes it or lets it go; what it returns ends that. */
export function onModelStands(listener: () => void): () => void {
  standsListeners.add(listener)
  return () => {
    standsListeners.delete(listener)
  }
}
