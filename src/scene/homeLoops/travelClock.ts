import { HOME_LOOP_TRAVEL } from './drawn'

/**
 * The clock of what travels round the loops while it plays. It goes by the watching: each frame by the frame's
 * time, times the speed in use, and only while it plays. It knows no run and no data flow: a run in time covers
 * hours in a second and a story jumps from step to step, and neither says how long someone has watched.
 */
export interface TravelClock {
  /** How much of a lap is behind the first traveller, from 0 up to 1; null while nothing plays. */
  readonly lap: number | null
  /**
   * Moves the clock on by one frame. The frame in which it begins to play adds nothing: its time is all the time
   * the stage slept, and so the travellers stand at their first places each time it begins.
   */
  step(plays: boolean, speed: number, delta: number): void
}

/** How fast the travellers go at a speed: as fast as the speed, never faster than the most, and not at all at a speed that is no number above zero. */
export function travelPace(speed: number): number {
  return Number.isFinite(speed) && speed > 0 ? Math.min(speed, HOME_LOOP_TRAVEL.mostPace) : 0
}

export function createTravelClock(): TravelClock {
  let lap: number | null = null
  return {
    get lap() {
      return lap
    },
    step(plays, speed, delta) {
      if (!plays) {
        lap = null
        return
      }
      if (lap === null) {
        lap = 0
        return
      }
      const watched = Number.isFinite(delta) ? Math.max(0, Math.min(delta, HOME_LOOP_TRAVEL.longestFrame)) : 0
      const on = lap + (watched * travelPace(speed)) / HOME_LOOP_TRAVEL.lapSeconds
      lap = on - Math.floor(on)
    },
  }
}
