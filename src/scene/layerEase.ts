/**
 * How a layer comes and goes in the 3D view: the one rule by which its strength eases. The stage steps it frame by
 * frame (./layerDive.ts), and a recording works out the strength at any moment from it (../record/takeStrength.ts).
 */

/** A strength settles at about this rate (per second, exponential). */
const EASE_RATE = 9
/** So near its end an easing is over. */
const AT_ITS_END = 0.004

/** The strength that `from` has come to on its way to `to` after `seconds`. */
export function easedStrength(from: number, to: number, seconds: number): number {
  const next = from + (to - from) * (1 - Math.exp(-Math.max(0, seconds) * EASE_RATE))
  return Math.abs(to - next) < AT_ITS_END ? to : next
}
