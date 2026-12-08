import type { Relief } from '../../art/relief'
import { artOutlines, outlinesKnown } from './artOutline'

/**
 * Pictures traced ahead of the moment their outlines are asked for.
 *
 * Tracing what a picture paints (artOutline.ts) takes a few milliseconds a picture. That is nothing for the one
 * shape the pointer comes to rest on, and far too long for one frame when a lens rings every shape of a diagram
 * at the press of a key: two hundred pictures held that frame for half a second. What takes longer than a frame
 * waits for idle time (docs/design/ai-factory-spec.md 5.5). So a picture whose outlines may be asked for is
 * traced here, a few at a time in the moments the page has nothing else to do, and what is traced is remembered
 * where everybody asks for it (`artOutlines`).
 */

/** A turn traces pictures until this many milliseconds are gone, and always at least one. */
export const TRACE_TURN_MS = 6
/** A page that is never idle (a run playing on a slow machine) still gives a turn this often, in milliseconds. */
const IDLE_WAIT_MS = 200

/** The pictures something on the stage is waiting for, each with whom to tell when it is traced: these go first. */
const wanted = new Map<Relief, Set<() => void>>()
/** The pictures nobody is waiting for yet, in the order they came. */
const ahead = new Set<Relief>()
let booked = false

/**
 * Has a picture traced in idle time, unless it is traced already. With `then`, something on the stage is drawn
 * without its outlines meanwhile: the picture goes before those nobody waits for, and `then` is called once it
 * is traced (to draw a frame), not before this call returns.
 */
export function traceAhead(relief: Relief, then?: () => void): void {
  if (outlinesKnown(relief)) return
  if (then) {
    ahead.delete(relief)
    const tell = wanted.get(relief)
    if (tell) tell.add(then)
    else wanted.set(relief, new Set([then]))
  } else if (!wanted.has(relief)) ahead.add(relief)
  book()
}

/** How many pictures wait to be traced. */
export function tracesWaiting(): number {
  return wanted.size + ahead.size
}

function book(): void {
  if (booked) return
  booked = true
  if (typeof requestIdleCallback === 'function') requestIdleCallback(turn, { timeout: IDLE_WAIT_MS })
  else setTimeout(turn, 0)
}

/** The next picture to trace, taken out of the list it was in; whoever waits for it is added to `tell`. */
function take(tell: Set<() => void>): Relief | null {
  const first = wanted.entries().next()
  if (!first.done) {
    const [relief, waiting] = first.value
    wanted.delete(relief)
    for (const then of waiting) tell.add(then)
    return relief
  }
  const next = ahead.values().next()
  if (next.done) return null
  ahead.delete(next.value)
  return next.value
}

function turn(deadline?: IdleDeadline): void {
  booked = false
  const began = performance.now()
  // In idle time the browser says how long it has. Where it has no such thing, or the page was not idle within
  // the wait, the turn is a short one of its own.
  const left = (): number => (deadline && !deadline.didTimeout ? deadline.timeRemaining() : TRACE_TURN_MS - (performance.now() - began))
  const tell = new Set<() => void>()
  try {
    do {
      const relief = take(tell)
      if (!relief) break
      artOutlines(relief)
    } while (left() > 1)
  } finally {
    // A picture that cannot be traced says so here, once; the others still get their turn.
    if (tracesWaiting() > 0) book()
    for (const then of tell) then()
  }
}
