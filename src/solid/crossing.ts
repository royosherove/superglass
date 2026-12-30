/** How two stretches of an outline lie to each other. */
import type { Point } from '../art/flatten'

/** Twice the area of the three points: above 0 where they turn the way `ringArea` counts as positive, 0 on one line. */
export const turnOf = (a: Point, b: Point, c: Point): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)

/** True when the stretches a-b and c-d cross each other away from their ends. */
export function crosses(a: Point, b: Point, c: Point, d: Point): boolean {
  return turnOf(a, b, c) * turnOf(a, b, d) < 0 && turnOf(c, d, a) * turnOf(c, d, b) < 0
}
