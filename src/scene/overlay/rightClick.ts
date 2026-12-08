import { CLICK_TRAVEL } from '../../pointer/gestures'

/**
 * Tells a right-click from a right-drag.
 *
 * The right button both orbits / pans the camera (drag) and opens the context menu (click), so the menu may only
 * open once the button comes back up without the pointer having travelled. The browser's own `contextmenu` event
 * is no help: macOS fires it when the button goes down, Windows when it comes up, and neither knows about drags.
 */

/** A right-button press counts as a click while the pointer stays within this many pixels of where it went down. */
export const CLICK_SLOP = CLICK_TRAVEL

/** How long after a right button is released a `contextmenu` event is still put down to that press. */
const AFTERMATH_MS = 400

/** The part of a PointerEvent / MouseEvent the tracker reads. */
export interface PressEvent {
  pointerId: number
  button: number
  clientX: number
  clientY: number
  timeStamp: number
  ctrlKey?: boolean
}

export interface RightClickTracker {
  /** Feed every pointerdown on the stage. Returns true when a right-button press is now being followed. */
  down: (e: PressEvent) => boolean
  move: (e: PressEvent) => void
  /** Feed the pointerup. Returns where to open the menu when the press was a click, null when it was a drag. */
  up: (e: PressEvent) => { x: number; y: number } | null
  /** Forget the press in progress (pointer cancelled, window lost focus). */
  cancel: () => void
  /** True while a right-button press is being followed. */
  pressed: () => boolean
  /**
   * True when a `contextmenu` event with this time stamp comes from a right-button press the tracker has seen,
   * whether still held (macOS) or just released (Windows, Linux). Such an event must not open a second menu.
   */
  owns: (timeStamp: number) => boolean
}

/**
 * `alsoFollows` names a press of another button that is a right press all the same (a Mac's Ctrl + press on the
 * canvas): it is followed, and answered when the button comes up, as the right button's is.
 */
export function createRightClickTracker(slop = CLICK_SLOP, alsoFollows: (e: PressEvent) => boolean = () => false): RightClickTracker {
  let press: { pointerId: number; x: number; y: number; dragged: boolean } | null = null
  let releasedAt = Number.NEGATIVE_INFINITY

  const travelled = (e: PressEvent): boolean =>
    press !== null && Math.hypot(e.clientX - press.x, e.clientY - press.y) > slop

  return {
    down(e) {
      press = e.button === 2 || alsoFollows(e) ? { pointerId: e.pointerId, x: e.clientX, y: e.clientY, dragged: false } : null
      return press !== null
    },
    move(e) {
      // Latched: dragging away and back again is still a drag.
      if (press && e.pointerId === press.pointerId && travelled(e)) press.dragged = true
    },
    up(e) {
      if (!press || e.pointerId !== press.pointerId) return null
      const click = !press.dragged && !travelled(e)
      const at = { x: e.clientX, y: e.clientY }
      press = null
      releasedAt = e.timeStamp
      return click ? at : null
    },
    cancel() {
      press = null
    },
    pressed: () => press !== null,
    owns: (timeStamp) => press !== null || timeStamp - releasedAt < AFTERMATH_MS,
  }
}
