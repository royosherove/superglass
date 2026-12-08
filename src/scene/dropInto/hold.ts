/**
 * A dragged shape that rests: the timing of it, kept apart from what a rest offers so that a test holds it on a
 * clock of its own.
 *
 * The pointer rests when it has stayed within the slop of one point for `DROP_HOLD_MS`. A sample beyond the slop
 * moves the point and starts the clock anew, so a drag that passes over shapes never rests, and a hand that
 * creeps does not either.
 */

/**
 * How long a dragged shape must rest before the shape under it offers its diagram, in ms. The same figure as the
 * rest before a tooltip (ui/kit/Tooltip.tsx), a number of this folder: the two are tuned apart.
 */
export const DROP_HOLD_MS = 450

/** How far the pointer may wander from where it came to rest and still be resting, in px: a finger is never still. */
export function dropSlop(pointerType: string): number {
  return pointerType === 'touch' ? 8 : 4
}

export interface Point {
  x: number
  y: number
}

/** Calls back once, `ms` from now; the answer takes the call back. */
export type After = (ms: number, then: () => void) => () => void

export interface Rest {
  /** The pointer is here now. */
  move(at: Point): void
  /** Nothing rests from now on, until the next `move`. */
  stop(): void
}

/**
 * Tells `onRest` each time the pointer has rested, with the point it stands at when its time is up: a hand that
 * slows into its stop has come some px further than where it began to slow, and a tremble is counted from where
 * it stopped.
 */
export function createRest(after: After, slop: number, onRest: (at: Point) => void): Rest {
  /** The rest that is being counted: the point the pointer must stay near, and where it is now. */
  let resting: { from: Point; now: Point } | null = null
  let forget: (() => void) | null = null

  const stop = (): void => {
    forget?.()
    forget = null
    resting = null
  }

  return {
    move(now) {
      if (resting && Math.hypot(now.x - resting.from.x, now.y - resting.from.y) <= slop) {
        resting.now = now
        return
      }
      stop()
      const begun = { from: now, now }
      resting = begun
      forget = after(DROP_HOLD_MS, () => {
        forget = null
        onRest(begun.now)
      })
    },
    stop,
  }
}
