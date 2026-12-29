import { TAKE_POINTER_MOST } from './take'
import type { At } from './take'

/**
 * The track of one thing that comes to stand on the stage, changes and goes again, and says so itself as it
 * does: a card (./takeCard.ts), the small 3D model (./takeModel.ts). An entry is what stands from its time on, or null from where nothing stands. Pure.
 */

/** At the most this many entries of such a track are in one take: as many as the track of the pointer may hold. */
export const TAKE_STANDING_MOST = TAKE_POINTER_MOST

/** The track of one take while it is made. */
export interface StandingNoted<T> {
  /** In the order of their time, in whole milliseconds. */
  readonly track: ReadonlyArray<At<T | null>>
  /** What stands changed `ms` after the press. */
  changed: (ms: number) => void
  /**
   * The recorder looked. What stands is noted where it changed since the look before and differs from the last
   * that was noted, with the time of the change. A card that gives its place to another in one step of the page
   * is one entry so. At the bound the track ends with an entry of nothing and takes no more.
   */
  looked: () => void
}

/** Begins the track: what stands at the press is its first entry, at nought. `now` says what stands. */
export function noteStanding<T>(now: () => T | null, same: (a: T, b: T) => boolean): StandingNoted<T> {
  const track: Array<At<T | null>> = []
  let noted: T | null = null
  let changedAt: number | null = 0
  const looked = (): void => {
    if (changedAt === null || track.length >= TAKE_STANDING_MOST) return
    const ms = Math.floor(changedAt)
    const stands = now()
    changedAt = null
    if (stands === noted || (stands !== null && noted !== null && same(stands, noted))) return
    noted = stands
    track.push({ ms, is: track.length < TAKE_STANDING_MOST - 1 ? stands : null })
  }
  looked()
  return { track, changed: (ms) => void (changedAt = ms), looked }
}

/**
 * That track as a take holds it. Where something came under the pointer and nothing ever stood, it is one entry
 * of nothing: a take without the track was made before it was noted, and nobody knows what stood in it.
 */
export function standingOf<T>({ track }: StandingNoted<T>, pointed: boolean): ReadonlyArray<At<T | null>> {
  return track.length > 0 || !pointed ? track : [{ ms: 0, is: null }]
}
