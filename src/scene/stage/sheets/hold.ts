/**
 * Press and hold a layer (its name tab on the stage, its row in the layers pane): the timing of it, kept apart
 * from what a hold does so that it can be tested.
 *
 * A hold begins when the button has been down for `HOLD_MS` and the pointer has not moved `HOLD_SLOP` pixels.
 * Until then the press is whatever it was before there were holds (a click that makes the layer active, the
 * start of a drag that reorders rows): this file changes nothing about it and only watches. Once the hold has
 * begun, the pointer may move freely (onto the pin), and letting go ends it.
 */

/** How long the button must be down before the hold begins, in milliseconds. */
export const HOLD_MS = 350
/** A press that has moved this far (CSS pixels) before then is a drag or a sloppy click, never a hold. */
export const HOLD_SLOP = 4

/** The part of a PointerEvent the tracker reads. */
export interface PressEvent {
  pointerId: number
  pointerType: string
  button: number
  clientX: number
  clientY: number
}

export interface HoldCallbacks<T> {
  /** The hold has begun on this thing. */
  begin: (target: T) => void
  /** The hold is over: the button was let go at `at` (client pixels), or the press was lost (`at` is null). */
  end: (target: T, at: { x: number; y: number } | null) => void
}

/** What a press turned out to be when it ended. */
export type PressOutcome = 'press' | 'hold' | null

export interface HoldTracker<T> {
  /**
   * A button went down on `target`. Only the main button of a mouse is timed: a finger or a pen held still asks
   * for the menu, as it always did. Returns true when the press is now being watched.
   */
  down: (e: PressEvent, target: T) => boolean
  move: (e: PressEvent) => void
  /**
   * The button was let go. 'hold' when a hold was in progress and has now ended, 'press' when the press never
   * became one, null when the event is not this press's.
   */
  up: (e: PressEvent) => PressOutcome
  /** The press was lost (pointer cancelled, the window lost focus, Escape): a hold in progress ends with nothing kept. */
  cancel: () => void
  /** The thing being held, once the hold has begun; null before that and after. */
  held: () => T | null
  /** True from `down` until the press ends, held or not. */
  watching: () => boolean
}

export interface HoldOptions {
  ms?: number
  slop?: number
}

/** Times presses, one at a time. */
export function createHoldTracker<T>(callbacks: HoldCallbacks<T>, options: HoldOptions = {}): HoldTracker<T> {
  const ms = options.ms ?? HOLD_MS
  const slop = options.slop ?? HOLD_SLOP
  let press: { pointerId: number; x: number; y: number; target: T; timer: ReturnType<typeof setTimeout> | null; held: boolean } | null = null

  const forget = () => {
    if (press?.timer) clearTimeout(press.timer)
    press = null
  }

  const cancel = () => {
    if (!press) return
    const { held, target } = press
    forget()
    if (held) callbacks.end(target, null)
  }

  return {
    down(e, target) {
      // A second button or another pointer while one press is watched ends that one first.
      cancel()
      if (e.pointerType !== 'mouse' || e.button !== 0) return false
      const watched = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, target, timer: null as ReturnType<typeof setTimeout> | null, held: false }
      watched.timer = setTimeout(() => {
        if (press !== watched) return
        watched.timer = null
        watched.held = true
        callbacks.begin(target)
      }, ms)
      press = watched
      return true
    },
    move(e) {
      if (!press || press.held || e.pointerId !== press.pointerId) return
      // It moved before the time was up: a drag, or a click that slipped. Not a hold, whatever it does next.
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) >= slop) forget()
    },
    up(e) {
      if (!press || e.pointerId !== press.pointerId) return null
      const { held, target } = press
      forget()
      if (!held) return 'press'
      callbacks.end(target, { x: e.clientX, y: e.clientY })
      return 'hold'
    },
    cancel,
    held: () => (press?.held ? press.target : null),
    watching: () => press !== null,
  }
}
