import type { ID } from '../model/types'

/*
 * For which shape the dots that show the way of its connectors may move now: one fact for the whole page, for
 * whoever draws them. It reads nothing itself: its writers say which card with a small map is up, whether a
 * run plays, whether a step moves, whether less motion is asked and whether the drawing is a large one, and it
 * is made with a clock.
 */

export interface Flowing {
  /** What the card that is up is of. */
  of: { shape: ID }
  /** The moment since which this answer stands, by the place's clock: the beat is counted from it. */
  since: number
  /** False where less motion is asked and on a large drawing: nothing travels. */
  travel: boolean
}

export interface FlowingPlace {
  /** The shape whose dots may move now; null while no card with a small map is up, while a run plays and while a step moves. The same object until it changes. */
  flowingNow(): Flowing | null
  /** Calls `listener` whenever the answer changes. Answers the function that stops it. */
  onFlowing(listener: () => void): () => void
  /** Says which card with a small map is up; null when none is. */
  tellShown(of: Flowing['of'] | null): void
  /** Says whether a run plays. */
  tellPlaying(is: boolean): void
  /** Says whether a step of a run moves. */
  tellMoving(is: boolean): void
  /** Says whether less motion is asked. */
  tellLessMotion(is: boolean): void
  /** Says whether the drawing is a large one (./large.ts). */
  tellLarge(is: boolean): void
}

const same = (a: Flowing | null, b: Flowing | null): boolean => a === b || (a !== null && b !== null && a.of.shape === b.of.shape && a.since === b.since && a.travel === b.travel)

/** Makes the place. `clock` gives the time in milliseconds: it is asked only at the moment an answer names a shape that the answer before did not. */
export function flowingPlace(clock: () => number): FlowingPlace {
  let shown: Flowing['of'] | null = null
  let playing = false
  let moving = false
  let lessMotion = false
  let large = false
  let flowing: Flowing | null = null
  const listeners = new Set<() => void>()

  /** The answer as the writers leave it: its moment is kept while it names the same shape. */
  function answer(): Flowing | null {
    if (shown === null || playing || moving) return null
    const since = flowing?.of.shape === shown.shape ? flowing.since : clock()
    return { of: shown, since, travel: !lessMotion && !large }
  }

  /** Takes the answer anew after a writer spoke; the listeners are told where it changed. */
  function settle(): void {
    const next = answer()
    if (same(flowing, next)) return
    flowing = next
    listeners.forEach((listener) => listener())
  }

  return {
    flowingNow: () => flowing,
    onFlowing(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    tellShown(of) {
      shown = of
      settle()
    },
    tellPlaying(is) {
      playing = is
      settle()
    },
    tellMoving(is) {
      moving = is
      settle()
    },
    tellLessMotion(is) {
      lessMotion = is
      settle()
    },
    tellLarge(is) {
      large = is
      settle()
    },
  }
}
