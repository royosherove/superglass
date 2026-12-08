import { clamp } from '../../model/geometry'
import { letsGoAt, RUNG_MIN_PX, RUNG_REACH_PX } from './rungs'
import type { Ladder } from './rungs'

/**
 * How a carried shape feels in the hand: it moves the way the drag goes, as if it were held in jelly, and
 * as the pointer nears the layer it is going to, it comes free of the jelly and moves to that layer.
 *
 * The layer that holds the shape is the ladder's rung, as it always was (./rungs.ts): this file only says how far
 * the shape GIVES toward the hand while that layer holds it, and by which curve it flies to the next one when the
 * layer lets go. Pure: px of the ladder in, px and heights out. The keeper draws it (scene/layerMotion/motion.ts),
 * the carry feeds it (./carry.ts).
 */

/** The share of the hand's pull the shape follows by, between two layers. */
const JELLY_FOLLOWS = 0.5
/** How much stiffer the jelly is where the layer lets go than at rest: the shape slows as the pull grows. */
const JELLY_STIFFENS = 0.5
/** How far the shape gives past an end of the stack at the most, in px of the ladder: there no layer lets go. */
const JELLY_PAST_END_PX = 12
/** How long the shape takes to the layer that holds it next, once its layer has let go. */
export const RELEASE_MS = 260
/**
 * How far past its place the shape flies before it comes back: the number of the "back" ease. An eighth of the
 * jump, so that a room sees the shape settle.
 */
const RELEASE_PAST = 1.94
/** The share of a jump the curve goes past its place at the most, by that number: where the "back" ease turns. */
const RELEASE_PAST_SHARE = (4 * RELEASE_PAST ** 3) / (27 * (RELEASE_PAST + 1) ** 2)
/** And never further than this, in px of the ladder (never fewer than the screen's): a long flight does not swing. */
const RELEASE_PAST_MOST_PX = 12

/** How hard the hand pulls a shape away from the layer that holds it. */
export interface Pull {
  /** Which way: 1 up the stack, -1 down it. */
  toward: 1 | -1
  /** From 0 on the layer's rung to 1 where the layer lets go; past an end, to 1 where the give is used up. */
  share: number
  /** The hand is beyond the last rung of that side: no layer follows, and nothing lets go. */
  pastEnd: boolean
}

/** How far a shape is held over a place, in units of the diagram and in layers of the stack (at a Spread of 0 only in layers). */
export interface Held {
  units: number
  layers: number
}

/** The pull of a hand that has travelled so far along the ladder on the shape that `rung` holds. */
export function pullAt(ladder: Ladder, travel: number, rung: number): Pull {
  const from = travel - ladder.rungs[rung]
  const toward = from < 0 ? -1 : 1
  const letsGo = letsGoAt(ladder, rung, toward)
  const reach = letsGo === null ? RUNG_REACH_PX : Math.abs(letsGo - ladder.rungs[rung])
  return { toward, share: clamp(Math.abs(from) / reach, 0, 1), pastEnd: letsGo === null }
}

/**
 * How far the jelly gives under a pull, in px of the ladder from the rung, toward the hand. Between two layers:
 * half the reach in all and never more than half of `RUNG_MIN_PX`, three quarters of the hand's speed at rest and
 * a quarter where the layer lets go. Past an end: slower and slower to nothing, `JELLY_PAST_END_PX` at the most.
 */
export function givesPx(ladder: Ladder, rung: number, { toward, share, pastEnd }: Pull): number {
  if (pastEnd) return toward * JELLY_PAST_END_PX * share * (2 - share)
  const reach = Math.abs((letsGoAt(ladder, rung, toward) ?? ladder.rungs[rung]) - ladder.rungs[rung])
  return toward * JELLY_FOLLOWS * Math.min(reach, RUNG_MIN_PX) * share * (1 + JELLY_STIFFENS * (1 - share))
}

/** The step from one place of a row to the next on that side; past an end of the row the last step, mirrored. */
function stepFrom(row: readonly number[], index: number, toward: 1 | -1): number {
  const next = index + toward
  return next >= 0 && next < row.length ? row[next] - row[index] : row[index] - row[index - toward]
}

/**
 * How far over a sheet the pull holds a shape: the jelly's give as a share of the ladder's step to the next rung
 * on that side, times the step between the two sheets' heights. By the sheets, never by a measure of px to a
 * unit, so it holds at every zoom, angle and Spread as the ladder does.
 *
 * @param heights the height of every sheet along the stack, as the ladder has them
 * @param sheet which of them holds this shape: the rung's, or another carried shape's own
 */
export function heldAt(heights: readonly number[], ladder: Ladder, rung: number, pull: Pull, sheet: number = rung): Held {
  const layers = givesPx(ladder, rung, pull) / Math.abs(stepFrom(ladder.rungs, rung, pull.toward))
  return { units: Math.abs(layers) * stepFrom(heights, sheet, pull.toward), layers }
}

/**
 * The share of a jump a released shape still has before it, `t` from 0 as its layer lets go to 1: off at speed,
 * a little past its place, and back (the form of the "back" ease of scene/liveChanges.ts, with a number of its own).
 * `swing`: how much of the way past its place is drawn, 1 the whole of it (`swingOf`).
 */
export function releaseAhead(t: number, swing: number = 1): number {
  const u = clamp(t, 0, 1) - 1
  const ahead = -((RELEASE_PAST + 1) * u * u * u + RELEASE_PAST * u * u)
  return ahead < 0 ? ahead * swing : ahead
}

/** How much of its swing a flight of so many px of the ladder is drawn with: all of it, or as much as keeps it within `RELEASE_PAST_MOST_PX`. */
export function swingOf(flightPx: number): number {
  return Math.min(1, RELEASE_PAST_MOST_PX / (RELEASE_PAST_SHARE * Math.abs(flightPx)))
}

/** The greatest share of a jump a release covers in one ms: its speed as it sets off. A film's bound reads it. */
export const RELEASE_SPEED_MOST = (RELEASE_PAST + 3) / RELEASE_MS
