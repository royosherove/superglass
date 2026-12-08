import { footprintCorners } from '../../model/geometry'
import type { NodeItem, Vec2 } from '../../model/types'

/**
 * Where the ring of the flat view stands (./TravelMarks.tsx draws it): round a shape on its way to another
 * layer, the full way out while a layer or more is still to go, closing onto the shape over the last layer of
 * the way. Pure: the layers still to go and the pixels a unit of the diagram takes are passed in.
 */

/**
 * The ring, in pixels of the page: how far outside the shape it stands while a layer or more is to go, and its
 * line's width. Tuned on "AI software factory" at the zoom it opens at (shapes 27 px wide at the median): from
 * 32 px the ring is 8 px or more outside the shape for more than half of what is SEEN of a travel, the frames
 * that the key's own work takes at its head left out (at 24 px it was 47 to 50 per cent).
 */
export const RING = { out: 32, width: 3 } as const

/** A whole drawing sent at once is not marked shape by shape: beyond this many travelling shapes there are no marks. */
export const MOST_MARKED = 12

/** How far outside the shape's footprint the ring stands, in units of the diagram, with `toGo` layers still to go. */
export function ringOut(toGo: number, pixelsPerUnit: number): number {
  return (RING.out * Math.min(1, Math.abs(toGo))) / pixelsPerUnit
}

/** One unit from a point towards another; nothing where the two are one point (a footprint with no width has no way to grow). */
function unit(from: Vec2, to: Vec2): Vec2 {
  const length = Math.hypot(to.x - from.x, to.z - from.z)
  return length > 0 ? { x: (to.x - from.x) / length, z: (to.z - from.z) / length } : { x: 0, z: 0 }
}

/** Outward from each corner of a footprint, along its two edges: nw, ne, se, sw. */
const OUTWARD = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const

/** The rectangle of a shape's footprint grown by `by` units on every side: its corners, in the footprint's own order. */
export function ringCorners(node: NodeItem, by: number): Vec2[] {
  const corners = footprintCorners(node)
  const [nw, ne, , sw] = corners
  const along = unit(nw, ne)
  const across = unit(nw, sw)
  return corners.map((corner, i) => ({
    x: corner.x + by * (OUTWARD[i][0] * along.x + OUTWARD[i][1] * across.x),
    z: corner.z + by * (OUTWARD[i][0] * along.z + OUTWARD[i][1] * across.z),
  }))
}

/** The closed outline through those corners at that height, segment by segment: the two ends of each, as a line's buffer holds them. */
export function ringSegments(corners: readonly Vec2[], height: number): number[] {
  return corners.flatMap((from, i) => {
    const to = corners[(i + 1) % corners.length]
    return [from.x, height, from.z, to.x, height, to.z]
  })
}
