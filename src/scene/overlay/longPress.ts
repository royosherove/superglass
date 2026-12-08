/**
 * A finger (or a pen) held still on the stage asks for the context menu, as a right-click does with a mouse.
 *
 * Not every browser says so itself: Chromium sends a `contextmenu` event for a long press, Safari on iPadOS and
 * iOS sends none. So the press is timed here, and whichever comes first, this or the browser's own event, opens
 * the menu; the other is then recognised as the same press and left alone.
 */

/** How long a finger must stay down before the menu opens. */
export const LONG_PRESS_MS = 500

/** A press still counts as held still while it stays within this many pixels: a finger is never perfectly still. */
export const LONG_PRESS_SLOP = 8

/** How long after the finger lifts a `contextmenu` event is still put down to that press (Windows sends it then). */
const AFTERMATH_MS = 400

/** The part of a PointerEvent the tracker reads. */
export interface HoldEvent {
  pointerId: number
  pointerType: string
  isPrimary: boolean
  button: number
  clientX: number
  clientY: number
  timeStamp: number
}

export interface LongPressTracker {
  /**
   * Feed every pointerdown on the stage. A first finger or a pen starts being followed; anything else (a
   * second finger joining for a pinch, a mouse button) ends the press being followed.
   * Returns true when a press is now being followed.
   */
  down: (e: HoldEvent) => boolean
  move: (e: HoldEvent) => void
  up: (e: HoldEvent) => void
  /** Forget the press in progress (pointer cancelled, or the menu has been opened for it some other way). */
  cancel: () => void
  /** True while a press is being timed. */
  holding: () => boolean
  /**
   * True when a `contextmenu` event with this time stamp comes from a press this tracker has already answered,
   * whether the finger is still down or has just lifted. Such an event must not open a second menu.
   */
  owns: (timeStamp: number) => boolean
}

export interface LongPressOptions {
  ms?: number
  slop?: number
}

/** Calls `onHold` with where the finger is once it has been held still for long enough. */
export function createLongPressTracker(onHold: (at: { x: number; y: number }) => void, options: LongPressOptions = {}): LongPressTracker {
  const ms = options.ms ?? LONG_PRESS_MS
  const slop = options.slop ?? LONG_PRESS_SLOP
  let press: { pointerId: number; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null
  /** The pointer whose hold has been answered and is still down. */
  let answered: number | null = null
  let releasedAt = Number.NEGATIVE_INFINITY

  const cancel = () => {
    if (press) clearTimeout(press.timer)
    press = null
  }

  return {
    down(e) {
      cancel()
      // A new press is a new story: whatever was answered before is over.
      answered = null
      releasedAt = Number.NEGATIVE_INFINITY
      if ((e.pointerType !== 'touch' && e.pointerType !== 'pen') || !e.isPrimary || e.button !== 0) return false
      const { pointerId, clientX: x, clientY: y } = e
      const timer = setTimeout(() => {
        press = null
        answered = pointerId
        onHold({ x, y })
      }, ms)
      press = { pointerId, x, y, timer }
      return true
    },
    move(e) {
      if (press && e.pointerId === press.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) > slop) cancel()
    },
    up(e) {
      if (press && e.pointerId === press.pointerId) cancel()
      if (answered === e.pointerId) {
        answered = null
        releasedAt = e.timeStamp
      }
    },
    cancel,
    holding: () => press !== null,
    owns: (timeStamp) => answered !== null || timeStamp - releasedAt < AFTERMATH_MS,
  }
}
