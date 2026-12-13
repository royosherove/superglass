import { HOME_LOOP_TRAVEL } from './drawn'

/**
 * The clock of what travels round the loops while it plays. It goes by the watching: each frame by the frame's
 * time, and only while it plays. It knows no run and no data flow: a run in time covers hours in a second and a
 * story jumps from step to step, and neither says how long someone has watched. A loop takes the seconds of its
 * own lap, a short loop fewer than a long one (`lapSecondsOf`): the clock keeps the seconds that were watched,
 * apart for each speed that was in use, and says to each loop how far round its lap they bring it.
 */
export interface TravelClock {
  /** Whether it plays: while it does not, nothing travels. */
  readonly plays: boolean
  /**
   * How much of a lap is behind the first traveller of a loop whose lap takes `lapSeconds` at speed 1, from 0 up
   * to 1. A second that was watched counts at the speed it was watched at, and never for more of a lap than a
   * second of the least lap: no speed makes a lap quicker than that. 0 when it begins to play and while nothing plays.
   */
  readonly lapOf: (lapSeconds: number) => number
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
  let playing = false
  // The paces that were in use since it began to play and the seconds watched at each, side by side: a frame adds to a number that stands.
  const paces: number[] = []
  const watched: number[] = []
  return {
    get plays() {
      return playing
    },
    lapOf(lapSeconds) {
      let laps = 0
      for (let at = 0; at < paces.length; at++) laps += watched[at] * Math.min(paces[at] / lapSeconds, 1 / HOME_LOOP_TRAVEL.leastLap)
      return laps - Math.floor(laps)
    },
    step(plays, speed, delta) {
      if (!plays || !playing) {
        playing = plays
        paces.length = 0
        watched.length = 0
        return
      }
      const pace = travelPace(speed)
      const seconds = Number.isFinite(delta) ? Math.max(0, Math.min(delta, HOME_LOOP_TRAVEL.longestFrame)) : 0
      if (pace === 0 || seconds === 0) return
      const at = paces.indexOf(pace)
      if (at >= 0) watched[at] += seconds
      else {
        paces.push(pace)
        watched.push(seconds)
      }
    },
  }
}
