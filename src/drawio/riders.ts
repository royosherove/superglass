import { DRAWIO_LIMITS } from './limits'
import type { Shape } from './shapes'

/** How far from its box a mark stands, and from the mark beside it. */
const GAP = 4

const area = ({ width, depth }: Shape): number => width * depth

/** A shape that lies on a box which stays a box rides it: the smallest such box where it lies on several. */
export function rideOn(rider: Shape, box: Shape): void {
  if (!rider.group || area(box) < area(rider.group)) rider.group = box
}

const within = (value: number): number => Math.max(-DRAWIO_LIMITS.place, Math.min(DRAWIO_LIMITS.place, value))

/**
 * THE MARKS THAT RIDE A BOX stand outside it, where the box, which stands up, does not hide them: each above the
 * box or under it, at the corner that the file drew it nearest to, the marks of one corner side by side from that
 * corner on, in the order of the file. The box and its marks are one group, so a mark moves with its box. One pass
 * over the shapes, once every box knows what rides it.
 */
export function seatRiders(shapes: readonly Shape[]): void {
  /** How much of the side of a box the marks before this one take, from each of its four corners. */
  const taken = new Map<Shape, [number, number, number, number]>()
  for (const rider of shapes) {
    const box = rider.group
    if (!box || box === rider) continue
    box.group = box
    const left = rider.x < box.x
    const above = rider.z < box.z
    const corners = taken.get(box) ?? [0, 0, 0, 0]
    taken.set(box, corners)
    const corner = (left ? 0 : 1) + (above ? 0 : 2)
    const along = box.width / 2 - corners[corner] - rider.width / 2
    const out = box.depth / 2 + GAP + rider.depth / 2
    corners[corner] += rider.width + GAP
    rider.x = within(box.x + (left ? -along : along))
    rider.z = within(box.z + (above ? -out : out))
  }
}
