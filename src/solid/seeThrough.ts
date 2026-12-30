/**
 * THE ORDER IN WHICH THE SEE-THROUGH PARTS OF A FIGURE ARE DRAWN: each is laid over what stands behind it, so what is
 * behind comes first, and that depends on where the viewer stands. Every painter of a figure asks here: the stage, the
 * picture of its front and the 3D model file.
 *
 * Where the viewer stands is said by a CORNER of the figure's box, one of eight: two parts that a level or an upright
 * plane parts are in the right order for every place on that side of it, so eight orders are all there are.
 */
import type { SeeThrough, SolidArrays } from './build'

/** One of the eight corners of a figure's box: 1 for the right, 2 for above and 4 for the front, added together. */
export type SeenFrom = number
export const CORNERS = 8
/** The corner that a figure is seen from where nobody turns it: its front, from above on the right. */
export const FROM_THE_FRONT: SeenFrom = 7

export const seenFrom = (x: number, y: number, z: number): SeenFrom => (x > 0 ? 1 : 0) + (y > 0 ? 2 : 0) + (z > 0 ? 4 : 0)

/** More parts than this are not held against each other: they are ordered by their middles alone. */
const HELD = 64
/** Two parts stand beside each other along an axis where they share no more than this of the thinner one: a neck may sink into its bottle. */
const SHARED = 0.25

interface Box {
  low: number[]
  high: number[]
}

const orders = new WeakMap<SolidArrays, Array<readonly SeeThrough[]>>()

/** The see-through parts of a solid from the furthest to the nearest, as they are seen from a corner. */
export function farToNear(solid: SolidArrays, from: SeenFrom): readonly SeeThrough[] {
  const parts = solid.seeThrough ?? []
  if (parts.length < 2) return parts
  let known = orders.get(solid)
  if (!known) orders.set(solid, (known = []))
  return (known[from] ??= ordered(parts, solid.positions, from))
}

function ordered(parts: readonly SeeThrough[], positions: Float32Array, from: SeenFrom): SeeThrough[] {
  const sides = [1, 2, 4].map((bit) => ((from & bit) === 0 ? -1 : 1))
  const near = (box: Box): number => sides.reduce((sum, side, axis) => sum + side * (box.low[axis] + box.high[axis]), 0)
  const left = parts.map((part) => ({ part, box: boxOf(part, positions), behind: 0 })).sort((a, b) => near(a.box) - near(b.box))
  if (left.length > HELD) return left.map(({ part }) => part)
  for (const one of left) one.behind = left.filter((other) => other !== one && standsBehind(other.box, one.box, sides)).length
  const order: SeeThrough[] = []
  while (left.length > 0) {
    // Parts that stand round each other in a ring have no first one: the furthest is taken.
    const [next] = left.splice(Math.max(0, left.findIndex(({ behind }) => behind === 0)), 1)
    order.push(next.part)
    for (const other of left) if (standsBehind(next.box, other.box, sides)) other.behind--
  }
  return order
}

/** Whether `a` may be seen through `b` and never the other way round. What stands inside another is seen through it. */
function standsBehind(a: Box, b: Box, sides: readonly number[]): boolean {
  let [behind, before] = [within(a, b), within(b, a)]
  if (behind || before) return behind && !before
  for (const [axis, side] of sides.entries()) {
    const shared = Math.min(a.high[axis], b.high[axis]) - Math.max(a.low[axis], b.low[axis])
    if (shared > SHARED * Math.min(a.high[axis] - a.low[axis], b.high[axis] - b.low[axis])) continue
    const further = (a.low[axis] + a.high[axis] - b.low[axis] - b.high[axis]) * side
    if (further < 0) behind = true
    if (further > 0) before = true
  }
  return behind && !before
}

const within = (inner: Box, outer: Box): boolean => inner.low.every((low, axis) => low >= outer.low[axis] && inner.high[axis] <= outer.high[axis])

function boxOf({ from, to }: SeeThrough, positions: Float32Array): Box {
  const box: Box = { low: [Infinity, Infinity, Infinity], high: [-Infinity, -Infinity, -Infinity] }
  for (let i = from * 3; i < to * 3; i++) {
    box.low[i % 3] = Math.min(box.low[i % 3], positions[i])
    box.high[i % 3] = Math.max(box.high[i % 3], positions[i])
  }
  return box
}
