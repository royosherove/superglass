/**
 * The pace the eye follows in a film (the movie's brief, rule 4), and what is said of a way in by it. Pure:
 * what is measured on a picture (src/scene/movie/pace.ts) is handed in.
 */

/** The fastest the picture may move for the eye to follow, in its own widths a second, and the fastest the line of sight may turn, in degrees a second. */
export const PACE = { widths: 1 / 3, degrees: 30 } as const

/** How fast a way in moves the picture where it is fastest. */
export interface Fastest {
  /** The widths of the picture a second that the shapes in it move: the middle one of them. */
  widths: number
  /** The degrees a second that the line of sight turns. */
  degrees: number
}

/** How many times the eye's pace a way in goes at its fastest: over 1 is too fast. */
function timesTheEye({ widths, degrees }: Fastest): number {
  return Math.max(widths / PACE.widths, degrees / PACE.degrees)
}

/** Whether a pace is past what the eye follows. */
export function pastTheEye(fastest: Fastest): boolean {
  return timesTheEye(fastest) > 1
}

/** How long a way in that takes `seconds` would have to take for the eye to follow it: the same change spread over a longer time is as much slower. */
export function secondsThatDo(seconds: number, fastest: Fastest): number {
  return seconds * timesTheEye(fastest)
}
