import { nodeBaseY, nodeTopY } from '../model/geometry'
import { gapAbove, ROOM_AIR } from '../model/layerRoom'
import { isLayerVisible, layerElevation } from '../model/layers'
import type { ArchDocument, ID, NodeItem, Vec3 } from '../model/types'
import { goesRoundItsPair, ringPoint, wayBackOutside, wayOutOutside } from './homeLoopLayout'
import type { HomeLoopSpan, LaidHomeLoop } from './homeLoopLayout'

/**
 * The two trips of a loop: out from its home to its end, and back. One of them stands as its arch in the 3D view
 * and the other lies on the floor of its home's layer, as in the flat view. Which one stands is handed in here:
 * nothing in this folder chooses it.
 */
export type LoopTrip = 'wayOut' | 'wayBack'

/**
 * How high a loop stands in the 3D view. One of its trips lies on the floor of its home's layer, as in the flat
 * view. The other is an arch between the tops of its two shapes, in an upright plane through its two feet: where
 * that trip of the flat view leaves the one shape and where it lands on the other. The way back goes from the top
 * of its end to the top of its home, the way out from the top of its home to the top of its end.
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
 * The stretch of its trip that an arch stands over, between the angles at which that trip leaves the one shape
 * and lands on the other: its two feet. `winds` where the loop goes round its pair: such an arch has no plane.
 * `wayOut` where the trip is the way out: the arch then leaves the home and lands on the end. Whatever is handed
 * the stretch follows the trip by it.
 */
export interface ArchSpan extends HomeLoopSpan {
  winds?: true
  wayOut?: true
}

/** The stretch that the arch of a laid loop stands over, for the trip that stands. Null where that trip never comes out from under the two shapes. */
export function archSpan(laid: LaidHomeLoop, home: NodeItem, end: NodeItem, trip: LoopTrip): ArchSpan | null {
  const out = trip === 'wayOut'
  const outside = out ? wayOutOutside(laid, home, end) : wayBackOutside(laid, home, end)
  return outside && { ...outside, ...(goesRoundItsPair(home, end) && { winds: true as const }), ...(out && { wayOut: true as const }) }
}

/** The top that an arch leaves and the top that it lands on: the way back goes from the end to the home, the way out from the home to the end. */
export const leavesTop = ({ wayOut }: ArchSpan, { endTop, homeTop }: ArchHeights): number => (wayOut ? homeTop : endTop)
export const landsTop = ({ wayOut }: ArchSpan, { endTop, homeTop }: ArchHeights): number => (wayOut ? endTop : homeTop)

/** How far along the line between its feet an arch is, from 0 to 1, at this much of the half turn that its trip is: as a ring of no width is along its line. */
const alongArch = (turn: number): number => (1 - Math.cos(turn)) / 2

/**
 * Where an arch stands seen from above, over the angle `angle` of its trip: on the straight line between its
 * two feet. So every arch stands in one upright plane, however long it is. It goes along that line as a half
 * turn goes, slowly at the feet and fastest half-way (`alongArch`): seen from the side the arch is then half an
 * ellipse on its two feet, and of two arches from one shape the longer and higher one stays outside the other.
 * An arch that winds round its pair stands over its ring instead. The place is written into `at`, and what it
 * gains for a unit of the angle into `gains`: x and z alone. The one place for it: the arch and whoever looks
 * for it read it here.
 */
export function underArchAt(laid: LaidHomeLoop, { from, to, winds }: ArchSpan, angle: number, at: Vec3, gains: Vec3): void {
  if (winds) {
    const onRing = ringPoint(laid, angle)
    at.x = onRing.x
    at.z = onRing.z
    gains.x = -laid.along.x * laid.rx * Math.sin(angle) + laid.across.x * laid.ry * Math.cos(angle)
    gains.z = -laid.along.z * laid.rx * Math.sin(angle) + laid.across.z * laid.ry * Math.cos(angle)
    return
  }
  const [leaves, lands] = [ringPoint(laid, from), ringPoint(laid, to)]
  const turn = (Math.PI * (angle - from)) / (to - from)
  const share = alongArch(turn)
  at.x = (1 - share) * leaves.x + share * lands.x
  at.z = (1 - share) * leaves.z + share * lands.z
  const gain = (Math.PI * Math.sin(turn)) / (2 * (to - from))
  gains.x = (lands.x - leaves.x) * gain
  gains.z = (lands.z - leaves.z) * gain
}

/**
 * The arch of a laid loop over the angle `angle` of its trip, which comes out from under the two shapes
 * between `from` and `to`. Seen from above it stands where `underArchAt` says. At each share of that way it
 * stands on the straight line from the top it leaves to the top it lands on, higher by the rise times the sine of that share of a half
 * turn. The point is written into `at`, and the way the arch runs there into `runs`, one unit long: up on the
 * rise, down on the fall. Returns how far the arch runs there for each unit of the angle.
 */
export function archAt(laid: LaidHomeLoop, outside: ArchSpan, heights: ArchHeights, angle: number, at: Vec3, runs: Vec3): number {
  const { from, to } = outside
  const leaves = leavesTop(outside, heights)
  const lands = landsTop(outside, heights)
  const share = (angle - from) / (to - from)
  underArchAt(laid, outside, angle, at, runs)
  at.y = (1 - share) * leaves + share * lands + heights.rise * Math.sin(Math.PI * share)
  // What the height gains for a unit of the angle, beside what the place under it gains.
  runs.y = (lands - leaves + heights.rise * Math.PI * Math.cos(Math.PI * share)) / (to - from)
  const run = Math.hypot(runs.x, runs.y, runs.z)
  runs.x /= run
  runs.y /= run
  runs.z /= run
  return run
}

/** The point of an arch over an angle of its trip, for whoever asks no direction. */
function onArch(laid: LaidHomeLoop, outside: ArchSpan, heights: ArchHeights, angle: number): Vec3 {
  const point = { x: 0, y: 0, z: 0 }
  archAt(laid, outside, heights, angle, point, { x: 0, y: 0, z: 0 })
  return point
}

/** The angles at which an arch over this stretch is cut: its two feet, and the even steps of the angle from the loop's tip that lie between them. */
export function archAngles(outside: HomeLoopSpan, step: number): number[] {
  const angles = [outside.from]
  for (let cut = Math.floor(outside.from / step) + 1; cut * step < outside.to; cut++) angles.push(cut * step)
  angles.push(outside.to)
  return angles
}

/**
 * The points of the arch of a laid loop for the trip that stands, from the outline of the shape that it leaves
 * to the outline of the shape that it lands on: one stretch, over the names too. It is cut where that trip of the
 * flat view is cut: at even steps of the angle from the loop's tip (`step`). Empty where the trip never comes out
 * from under the two shapes.
 */
export function archPoints(laid: LaidHomeLoop, home: NodeItem, end: NodeItem, heights: ArchHeights, step: number, trip: LoopTrip): Vec3[] {
  const outside = archSpan(laid, home, end, trip)
  if (!outside) return []
  return archAngles(outside, step).map((angle) => onArch(laid, outside, heights, angle))
}

/**
 * The middle of the arch of a laid loop for the trip that stands: over the middle of the line between its feet,
 * at the middle between its two tops and higher by the rise. Null where the trip never comes out from under the two shapes.
 */
export function archMiddle(laid: LaidHomeLoop, home: NodeItem, end: NodeItem, heights: ArchHeights, trip: LoopTrip): Vec3 | null {
  const outside = archSpan(laid, home, end, trip)
  return outside && onArch(laid, outside, heights, (outside.from + outside.to) / 2)
}
