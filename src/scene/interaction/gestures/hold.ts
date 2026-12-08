import type { Gesture } from '../gesture'
import { dragThreshold, travelled } from '../pointer'
import type { PointerSample, PressInfo } from '../pointer'

/**
 * A press that has already done its work (selecting a connector) and now simply keeps the pointer until it is
 * released, so that the camera does not take the same press for the start of a pan or an orbit.
 *
 * A finger is the exception: it may be the first of two (a pinch), and the camera can only make a pinch of
 * fingers it has seen land. So a finger leaves the camera alone, and dragging it pans or orbits as it does on
 * empty space.
 *
 * `undo` takes back what the press did, for when it is called off while it is still only a press (a second
 * finger made it a pinch, something else claimed it, Escape): then the press never happened, and it has not
 * selected anything either, the same as a press on a shape (gestures/move.ts).
 */
export function createHoldGesture(press: PressInfo, undo: () => void = () => {}): Gesture {
  return {
    pointerId: press.pointerId,
    ownsCamera: press.pointerType !== 'touch',
    dragging: false,
    pending: false,
    move() {},
    release: () => 'done',
    cancel: undo,
    interrupt() {},
  }
}

/**
 * A press that belongs to the camera (Option-drag orbits in the 3D view, wherever it starts) but still counts
 * as a click when the pointer never travels: `onTap` runs on release then. The camera is left alone throughout.
 *
 * With `keepsPointer` it is a press on something that takes clicks and cannot be dragged (a piece of work of a
 * run): the press is kept from the camera until it is released, as `createHoldGesture` keeps a press on a
 * connector, so that dragging it pans and orbits nothing. A finger still leaves the camera listening, for the
 * same reason as there: it may be the first finger of a pinch.
 */
export function createTapGesture(press: PressInfo, onTap: (p: PointerSample) => void, keepsPointer = false): Gesture {
  let dragging = false
  return {
    pointerId: press.pointerId,
    ownsCamera: keepsPointer && press.pointerType !== 'touch',
    pending: false,
    get dragging() {
      return dragging
    },
    move(p) {
      if (!dragging && travelled(press, p) >= dragThreshold(press.pointerType)) dragging = true
    },
    release(p) {
      if (!dragging) onTap(p)
      return 'done'
    },
    cancel() {},
    interrupt() {},
  }
}

/**
 * The same gesture, with something extra to do when it ends as a plain click (the pointer never travelled).
 */
export function withTap(gesture: Gesture, onTap: (p: PointerSample) => void): Gesture {
  return {
    get pointerId() {
      return gesture.pointerId
    },
    get ownsCamera() {
      return gesture.ownsCamera
    },
    get dragging() {
      return gesture.dragging
    },
    get pending() {
      return gesture.pending
    },
    move: (p) => gesture.move(p),
    release(p) {
      const clicked = !gesture.dragging
      const outcome = gesture.release(p)
      if (clicked && outcome === 'done') onTap(p)
      return outcome
    },
    cancel: () => gesture.cancel(),
    interrupt: () => gesture.interrupt(),
    modifiers: (p) => gesture.modifiers?.(p),
    press: gesture.press ? (id, p) => gesture.press?.(id, p) : undefined,
  }
}
