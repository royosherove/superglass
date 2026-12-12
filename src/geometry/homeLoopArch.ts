import { nodeBaseY, nodeTopY } from '../model/geometry'
import { gapAbove, ROOM_AIR } from '../model/layerRoom'
import { isLayerVisible, layerElevation } from '../model/layers'
import type { ArchDocument, ID, NodeItem, Vec3 } from '../model/types'
import { ringPoint, wayBackOutside } from './homeLoopLayout'
import type { HomeLoopSpan, LaidHomeLoop } from './homeLoopLayout'

/**
 * How high a loop stands in the 3D view. Its way out lies on the floor of its home's layer, as in the flat view.
 * Its way back is an arch over the way back of the flat view, from the top of its end to the top of its home.
 * The one place for it: whoever needs the height of a loop reads it here.
 */
export const HOME_LOOP_ARCH = {
  /** However little room there is, an arch may rise this much. */
  leastCap: 60,
  /** How soon the rise of a longer loop nears the most it may be. */
  steepness: 0.5,
  /** The room over a layer that has no shown layer above it. */
  openRoom: 400,
} as const

/**
 * How far the arch of a loop rises over the straight line between its two tops. `length` is the loop's, tip to
 * tip; `room` is how far the next layer stands over the plane of the loop's layer; `higher` is the higher of its
 * two tops over that plane. A longer loop rises higher, and none rises past what the room leaves over the higher
 * top, less the air kept under a layer: but that bound is never taken to be less than `leastCap`.
 */
export function archRise(length: number, room: number, higher: number): number {
  const cap = Math.max(HOME_LOOP_ARCH.leastCap, room - higher - ROOM_AIR)
  return cap * (1 - Math.exp((-HOME_LOOP_ARCH.steepness * length) / cap))
}

/**
 * The heights of an arch: the tops of its two shapes, and how far it rises over the straight line between them.
 * With them the base of its end: between two layers a line is drawn to that height from where the way out ends.
 */
export interface ArchHeights {
  endTop: number
  homeTop: number
  rise: number
  endBase: number
}

/**
 * The heights of the arch of a laid loop in its diagram. Between shapes on two layers the room and the plane are
 * those of the higher layer, so the arch rises over the higher shape as an arch on one layer rises over its end.
 * Over a layer with no shown layer above it the room is `openRoom`.
 */
export function archHeights(doc: ArchDocument, laid: Pick<LaidHomeLoop, 'home' | 'end' | 'rx'>): ArchHeights {
  const [home, end] = [doc.nodes[laid.home], doc.nodes[laid.end]]
  const [homeTop, endTop] = [nodeTopY(doc, home), nodeTopY(doc, end)]
  const storey = (id: ID) => doc.layers.findIndex((layer) => layer.id === id)
  const over = storey(end.layerId) > storey(home.layerId) ? end.layerId : home.layerId
  const roofed = doc.layers.slice(storey(over) + 1).some((layer) => isLayerVisible(doc, layer.id))
  const room = roofed ? gapAbove(doc, over) : HOME_LOOP_ARCH.openRoom
  return { endTop, homeTop, rise: archRise(2 * laid.rx, room, Math.max(homeTop, endTop) - layerElevation(doc, over)), endBase: nodeBaseY(doc, end) }
}

/**
 * The arch of a laid loop over the angle `angle` of its way back, which comes out from under the two shapes
 * between `from` and `to`. At each share of that way the arch stands on the straight line between the two tops,
 * higher by the rise times the sine of that share of a half turn. The point is written into `at`, and the way
 * the arch runs there into `runs`, one unit long: up on the rise, down on the fall. Returns how far the arch
 * runs there for each unit of the angle. Only numbers are written, so a frame may ask it.
 */
export function archAt(laid: LaidHomeLoop, { from, to }: HomeLoopSpan, { endTop, homeTop, rise }: ArchHeights, angle: number, at: Vec3, runs: Vec3): number {
  const share = (angle - from) / (to - from)
  const { x, z } = ringPoint(laid, angle)
  at.x = x
  at.y = (1 - share) * endTop + share * homeTop + rise * Math.sin(Math.PI * share)
  at.z = z
  // What each gains for a unit of the angle: the ring on its plane, and the height over it.
  const dx = -laid.along.x * laid.rx * Math.sin(angle) + laid.across.x * laid.ry * Math.cos(angle)
  const dy = (homeTop - endTop + rise * Math.PI * Math.cos(Math.PI * share)) / (to - from)
  const dz = -laid.along.z * laid.rx * Math.sin(angle) + laid.across.z * laid.ry * Math.cos(angle)
  const run = Math.hypot(dx, dy, dz)
  runs.x = dx / run
  runs.y = dy / run
  runs.z = dz / run
  return run
}

/** The point of an arch over an angle of its way back, for whoever asks no direction. */
function onArch(laid: LaidHomeLoop, outside: HomeLoopSpan, heights: ArchHeights, angle: number): Vec3 {
  const point = { x: 0, y: 0, z: 0 }
  archAt(laid, outside, heights, angle, point, { x: 0, y: 0, z: 0 })
  return point
}

/**
 * The points of the arch of a laid loop, from the outline of its end to the outline of its home: one stretch,
 * over the names too. Seen from above it is the way back of the flat view, cut at even steps of the angle from
 * the loop's tip (`step`). Empty where the way back never comes out from under the two shapes.
 */
export function archPoints(laid: LaidHomeLoop, home: NodeItem, end: NodeItem, heights: ArchHeights, step: number): Vec3[] {
  const outside = wayBackOutside(laid, home, end)
  if (!outside) return []
  const angles = [outside.from]
  for (let cut = Math.floor(outside.from / step) + 1; cut * step < outside.to; cut++) angles.push(cut * step)
  angles.push(outside.to)
  return angles.map((angle) => onArch(laid, outside, heights, angle))
}

/**
 * The middle of the arch of a laid loop: over the middle of its way back, at the middle between its two tops and
 * higher by the rise. Null where the way back never comes out from under the two shapes.
 */
export function archMiddle(laid: LaidHomeLoop, home: NodeItem, end: NodeItem, heights: ArchHeights): Vec3 | null {
  const outside = wayBackOutside(laid, home, end)
  return outside && onArch(laid, outside, heights, (outside.from + outside.to) / 2)
}
