import { clamp } from '../../model/geometry'

/**
 * The ladder a carried shape climbs: which floor of the stack the pointer means, from how far it has travelled
 * along the stack in pixels of the screen. It is handed pixels and asks no camera, so the same rule holds at every
 * zoom, from every angle and at every Spread (at Spread 0 all sheets stand in one place, and the rungs stand
 * `RUNG_MIN_PX` apart). Whoever asks hands in one sheet a floor: layers that stand side by side are one rung.
 *
 * A rung stands where its floor's sheets stand on the screen, however far away that is, and the pointer means
 * the rung it is nearest: on a sheet it means that sheet's floor. Three things keep that easy on the hand:
 * - where the sheets crowd together (a squeezed or far-away stack) a rung would be too small a target, so a rung
 *   is never nearer than `RUNG_MIN_PX` to the one before it, counted outward from the shape's own layer;
 * - the first step is short however far apart the sheets stand (zoomed in, or a small drawing): the press is on
 *   the shape's own sheet, so that rung is left `RUNG_REACH_PX` from the press at the most;
 * - and so is the step past either end of the stack, where a layer would be made: no sheet stands there to aim
 *   at, so that rung begins `RUNG_REACH_PX` past the end layer's at the most.
 */

export const RUNG_MIN_PX = 48
export const RUNG_REACH_PX = 60
/** How far past the edge between two rungs the pointer goes before the target changes: a tremble changes nothing. */
const RUNG_HOLD_PX = 8
/**
 * How much less than the hold still counts as the hold. The travel is read along the stack, which on the screen
 * is seldom exactly straight up: a pointer that went 68 px up the screen has gone 67.9999 along it, and would
 * else change the target one px later than the rule says. Under half a px, so an edge that falls between two px
 * still counts from the later of them.
 */
const RUNG_SLACK_PX = 0.25

export interface Ladder {
  /**
   * Where each rung stands, in pixels of travel from the press along the stack's direction on the screen, bottom
   * to top. The shape's own rung is 0, the rungs above it are positive and those below negative; the first and
   * the last are the layers that would be made beyond the ends of the stack.
   */
  rungs: number[]
  /** Where the pointer passes from one rung to the next: `edges[i]` lies between rung `i` and rung `i + 1`. */
  edges: number[]
}

/**
 * The ladder of one carry.
 *
 * @param sheets where each sheet stands along the stack's direction on the screen, bottom to top, with one more
 *   beyond each end where a layer would be made; null for one that is behind the camera, whose rung then stands
 *   the least distance from the one before it
 * @param own which of them is the sheet the carried shape stands on
 */
export function ladderOf(sheets: readonly (number | null)[], own: number): Ladder {
  const origin = sheets[own] ?? 0
  const rungs = sheets.map(() => 0)
  const place = (index: number, before: number, outward: 1 | -1): number => {
    const sheet = sheets[index]
    const gap = sheet === null ? RUNG_MIN_PX : Math.max((sheet - origin - before) * outward, RUNG_MIN_PX)
    return before + gap * outward
  }
  for (let index = own + 1; index < sheets.length; index++) rungs[index] = place(index, rungs[index - 1], 1)
  for (let index = own - 1; index >= 0; index--) rungs[index] = place(index, rungs[index + 1], -1)

  const last = rungs.length - 1
  const edges = rungs.slice(0, last).map((_, lower) => {
    const [inner, outer] = lower >= own ? [lower, lower + 1] : [lower + 1, lower]
    const halfWay = (rungs[outer] - rungs[inner]) / 2
    const short = inner === own || outer === 0 || outer === last
    return rungs[inner] + (short ? clamp(halfWay, -RUNG_REACH_PX, RUNG_REACH_PX) : halfWay)
  })
  return { rungs, edges }
}

/**
 * The travel at which the rung in hand is left on one side (`toward`: 1 up the stack, -1 down it): `RUNG_HOLD_PX`
 * past its edge there. Null past an end of the stack, where no rung follows and nothing lets go.
 */
export function letsGoAt({ edges }: Ladder, rung: number, toward: 1 | -1): number | null {
  const edge = edges[toward === 1 ? rung : rung - 1]
  return edge === undefined ? null : edge + toward * (RUNG_HOLD_PX - RUNG_SLACK_PX)
}

/**
 * The rung the pointer means: the one between whose edges its travel lies, except that the rung in hand is left
 * only once the pointer is `RUNG_HOLD_PX` past its edge.
 */
export function rungAt(ladder: Ladder, travel: number, current: number): number {
  const meant = ladder.edges.filter((edge) => travel >= edge).length
  if (meant === current) return current
  const outward = meant > current ? 1 : -1
  const letsGo = letsGoAt(ladder, current, outward)
  return letsGo !== null && (travel - letsGo) * outward >= 0 ? meant : current
}
