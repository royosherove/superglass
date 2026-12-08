import type { ID } from '../../model/types'
import { HOVER_DELAY } from '../kit/Tooltip'

/*
 * The rule of rest of the watch's hover: when a pointer counts as resting on the mark of a breakpoint, when the
 * hover comes and when it leaves. Pure: the marks' rooms, the pointer's place and every time are handed in
 * (./follow.ts hears the page and the scene and asks this).
 */

/** How far round a mark the pointer still counts as on it, in pixels: the mark of a stop is 34 x 33, small for a track pad before a room. */
export const REACH = 6

interface Room {
  x: number
  y: number
  width: number
  height: number
}

/** The mark in whose reach a point of the stage lies: of two, the one whose middle is nearer. Null out of every reach. */
export function markUnder<Mark extends { box: Room }>(marks: readonly Mark[], x: number, y: number): Mark | null {
  let nearest: Mark | null = null
  let least = Infinity
  for (const mark of marks) {
    const { box } = mark
    if (x < box.x - REACH || y < box.y - REACH || x > box.x + box.width + REACH || y > box.y + box.height + REACH) continue
    const away = Math.hypot(x - (box.x + box.width / 2), y - (box.y + box.height / 2))
    if (away < least) {
      least = away
      nearest = mark
    }
  }
  return nearest
}

/** What the rule remembers from one thing that happens to the next. */
export interface Rest {
  /** The shape whose mark holds the pointer; null out of every reach. */
  on: ID | null
  /** Since when the pointer counts as resting there. */
  since: number
  /** The shape whose hover is up; null with none. */
  shown: ID | null
  /** When the pointer left the reach of the mark whose hover is up; null while it is in it. */
  leftAt: number | null
}

/** No pointer on a mark and no hover: how the rule begins, and what a press, a key, the wheel or a view that moves leave at once. */
export const NO_REST: Rest = { on: null, since: 0, shown: null, leftAt: null }

/**
 * The pointer moved: `on` is the shape whose mark now holds it. A move that stays inside a reach, or outside
 * every reach, changes nothing. One that comes into a reach begins a rest; one that comes BACK to the mark whose
 * hover is still up keeps that hover, with no second wait; one that leaves that mark begins the time the hover
 * stays for.
 */
export function pointerMoved(rest: Rest, on: ID | null, now: number): Rest {
  if (on === rest.on) return rest
  if (rest.shown === null) return { ...rest, on, since: now }
  return { ...rest, on, since: now, leftAt: on === rest.shown ? null : (rest.leftAt ?? now) }
}

/**
 * What the pointer rests on is new though the pointer did not move: the mark under it changed its room (one
 * that came under a pointer at rest is rested on from then; one that left it brings nothing), or the run came
 * to stand at a stop whose mark holds the pointer. The rest counts from this moment.
 */
export function restsAnew(rest: Rest, on: ID | null, now: number): Rest {
  const moved = pointerMoved(rest, on, now)
  return on === null || on === moved.shown ? moved : { ...moved, since: now }
}

/**
 * The rule at a moment: the hover comes once the pointer has rested in a reach for as long as a tooltip waits,
 * and leaves once the pointer has been out of that reach for as long as a card stays (`stay`: the person's own
 * setting; null: no clock takes it away).
 */
export function restedAt(rest: Rest, now: number, stay: number | null): Rest {
  if (rest.on !== null && rest.on !== rest.shown && now - rest.since >= HOVER_DELAY) return { ...rest, shown: rest.on, leftAt: null }
  if (rest.shown !== null && rest.leftAt !== null && stay !== null && now - rest.leftAt >= stay) return { ...rest, shown: null, leftAt: null }
  return rest
}

/** How long from `now` until the clock alone changes what `restedAt` answers; null where it never will. */
export function changesIn(rest: Rest, now: number, stay: number | null): number | null {
  const times: number[] = []
  if (rest.on !== null && rest.on !== rest.shown) times.push(rest.since + HOVER_DELAY)
  if (rest.shown !== null && rest.leftAt !== null && stay !== null) times.push(rest.leftAt + stay)
  return times.length > 0 ? Math.max(0, Math.min(...times) - now) : null
}
