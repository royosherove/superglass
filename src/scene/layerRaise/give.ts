import { prefersReducedMotion } from '../stage/sheets/pulse'

/**
 * A layer that is dragged by its name lower than it can go gives a little: its sheet comes after the pointer,
 * less and less, and stops, so that the hand feels the stop. This file is the curve alone: px of the page in, px
 * of the page out. The drag asks it at each move of its pointer, turns the answer into units of the stage
 * (./drag.ts) and says it where the sheets read it (./sheetGive.ts).
 */

/** How far a sheet gives at the most, in px of the page. */
export const GIVE_MOST_PX = 6
/** How far under the stop the pointer has used the give up, in px of the page: a longer pull gives no more. */
export const GIVE_USED_UP_PX = 80

/**
 * How far a sheet comes after a pointer that is so many px of the page under the stop: nothing at the stop and
 * over it, more for a longer pull, each px adding less, and `GIVE_MOST_PX` at the most. Nothing where less motion
 * is asked: the layer stops.
 */
export function givePx(underPx: number, lessMotion: boolean = prefersReducedMotion()): number {
  if (lessMotion || !(underPx > 0)) return 0
  const share = Math.min(1, underPx / GIVE_USED_UP_PX)
  return GIVE_MOST_PX * share * (2 - share)
}
