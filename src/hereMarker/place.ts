import type { ID, Vec3 } from '../model/types'
import { DEFAULT_MARKER } from './choice'
import type { Appears, Pulses } from './choice'

/**
 * Where the marker on what is selected stands: a drop above the item, as a map marks "you are here", so that
 * what is selected is found at a glance. These are rules with no scene in them: which item bears
 * it, where its tip and its box are, and how it hops when it lands. Every place is in pixels of the stage, y
 * down, from the stage's top left corner. The scene (src/scene/hereMarker) measures the stage and hands these
 * rules the numbers.
 */

export interface Point {
  x: number
  y: number
}

export interface Size {
  width: number
  height: number
}

export interface Box extends Point, Size {}

/** Which way the marker's tip points: down at an item under it, or up at an item over it. */
export type Side = 'down' | 'up'

/** The item that bears the marker, and by what it came to: another part of the app pointed it out, a going showed it, or it is selected. */
export interface Bearer {
  id: ID
  kind: 'shape' | 'connector'
  by: 'pointed' | 'ringed' | 'selected'
}

/**
 * THE ACTIVE ITEM: the shape another part of the app points out; else the shape a going has just shown (while
 * presenting, or a shape out of hand: such a going selects nothing and leaves the old selection as it was, so
 * it comes before the selection); else the shape selected last; else the connector selected last. Where a
 * person chose that the marker appears after a going (`appears`), what is selected bears it only while a going
 * selected it (`byGoing`).
 */
export function bearerOf(asked: { pointedOut: ID | null; ringed: ID | null; nodeIds: readonly ID[]; edgeIds: readonly ID[]; appears?: Appears; byGoing?: boolean }): Bearer | null {
  const { pointedOut, ringed, nodeIds, edgeIds, appears = DEFAULT_MARKER.appears, byGoing = false } = asked
  if (pointedOut !== null) return { id: pointedOut, kind: 'shape', by: 'pointed' }
  if (ringed !== null) return { id: ringed, kind: 'shape', by: 'ringed' }
  if (appears === 'going' && !byGoing) return null
  if (nodeIds.length > 0) return { id: nodeIds[nodeIds.length - 1], kind: 'shape', by: 'selected' }
  if (edgeIds.length > 0) return { id: edgeIds[edgeIds.length - 1], kind: 'connector', by: 'selected' }
  return null
}

/** How many items the marker stands for: all that are selected, shapes and connectors, where it stands on the selection; one where it stands on a shape shown or pointed out. */
export function countOf(bearer: Bearer, nodeIds: readonly ID[], edgeIds: readonly ID[]): number {
  return bearer.by === 'selected' ? nodeIds.length + edgeIds.length : 1
}

/** The tip stands this far from its item, and from the item's own words. */
export const TIP_GAP = 8
/** The sheet seen between the ring of a shape at work and the tip. */
const RING_AIR = 2
/** The item's own words (a shape's readable name, a connector's label) count as standing at the item while their near edge is no further from it than this. */
const OWN_REACH = 96
/** The furthest the tip stands from its item for the item's own words or its ring. */
const GAP_MOST = OWN_REACH + TIP_GAP
/** The furthest the marker goes on from there, to lie on neither a breakpoint's mark nor a wait's sign. */
export const LIFT_MOST = 48
/** The most these rules can put a tip off its item: what stands further off is not this item's marker (the bar over a selection asks). */
export const TIP_FARTHEST = GAP_MOST + LIFT_MOST
/** With less of the stage than this over its top the marker stands under its item and points up. */
const ROOM_AT_TOP = 4
/** A marker that stands under its item goes back over it once this much of the stage would be over its top: it does not flutter at the edge. */
const ROOM_TO_GO_BACK = 16

/** What the scene measured round the item that bears the marker. */
export interface Around {
  /** The item on the screen: the box of a shape; the middle of a connector's line, a box of no size. */
  item: Box
  /** The item's own words where they are shown: a shape's readable name, a connector's label. The marker never lies on them. */
  own: Box | null
  /** How far the ring of a shape at work reaches outside the item's box; 0 where none is drawn. */
  ring: number
  /** The breakpoints' marks. */
  marks: readonly Box[]
  /** The wait's sign of the item's shape. */
  sign: Box | null
  /** The marker's own size. */
  size: Size
  stage: Size
  /** The side the marker stood on in the last drawing; null where it did not stand. */
  was: Side | null
}

/** Where the marker stands: its box, the point of its tip, and which way the tip points. */
export interface Standing {
  box: Box
  tip: Point
  side: Side
}

/** True where two boxes share more than an edge. */
export function lieOn(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

/** True of two boxes that are one place, and of none and none. */
export function sameBox(a: Box | null, b: Box | null): boolean {
  return a === b || (a !== null && b !== null && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height)
}

/** The same box on a stage turned upside down: what holds for a marker over its item then holds for one under it. */
const upsideDown = (box: Box): Box => ({ ...box, y: -(box.y + box.height) })

function turned(around: Around): Around {
  return { ...around, item: upsideDown(around.item), own: around.own && upsideDown(around.own), marks: around.marks.map(upsideDown), sign: around.sign && upsideDown(around.sign) }
}

/**
 * The marker over its item, its tip down, over the middle of the item's upper edge. The tip stands `TIP_GAP`
 * over the item, over the ring of a shape at work, and over the item's own words where they stand over the
 * item in the marker's way: whichever is highest. Then it goes higher by the least that leaves it on neither a
 * breakpoint's mark nor the wait's sign, `LIFT_MOST` at the most; what that cannot clear is lain on, the sign
 * before a mark.
 */
function over({ item, own, ring, marks, sign, size }: Around): { box: Box; tip: Point } {
  const x = item.x + item.width / 2
  const left = x - size.width / 2
  const gaps = [TIP_GAP]
  if (ring > 0) gaps.push(ring + RING_AIR)
  if (own !== null && lieOn(own, { x: left, y: item.y - OWN_REACH, width: size.width, height: OWN_REACH })) gaps.push(item.y - own.y + TIP_GAP)
  const foot = item.y - Math.min(GAP_MOST, Math.max(...gaps))
  const boxAt = (lift: number): Box => ({ x: left, y: foot - lift - size.height, width: size.width, height: size.height })
  const taken = sign ? [...marks, sign] : marks
  const lifts = [0, ...taken.map((box) => foot - box.y)].filter((lift) => lift >= 0 && lift <= LIFT_MOST).sort((a, b) => a - b)
  const clearOf = (boxes: readonly Box[]) => (lift: number): boolean => boxes.every((box) => !lieOn(boxAt(lift), box))
  const lift = lifts.find(clearOf(taken)) ?? lifts.find(clearOf(marks)) ?? 0
  return { box: boxAt(lift), tip: { x, y: foot - lift } }
}

/**
 * Where the marker stands at an item: over it and pointing down; under it and pointing up where less than
 * `ROOM_AT_TOP` of the stage would be over the marker's top, until `ROOM_TO_GO_BACK` would be. Null where the
 * point of the item it would point at is out of the stage: no marker points at what is not seen.
 */
export function standingOf(around: Around): Standing | null {
  const { item, stage, was } = around
  const down = over(around)
  const side: Side = down.box.y < (was === 'up' ? ROOM_TO_GO_BACK : ROOM_AT_TOP) ? 'up' : 'down'
  const pointsAt: Point = { x: item.x + item.width / 2, y: side === 'down' ? item.y : item.y + item.height }
  if (pointsAt.x < 0 || pointsAt.x > stage.width || pointsAt.y < 0 || pointsAt.y > stage.height) return null
  if (side === 'down') return { ...down, side }
  const under = over(turned(around))
  return { box: upsideDown(under.box), tip: { x: under.tip.x, y: -under.tip.y }, side }
}

/** The badge that says how many items are selected: this wide and high, round. */
export const BADGE = 18
/** How far the badge reaches out of the marker's box, to the right and past its head. */
export const BADGE_OUT = 6

/** Where the badge stands: at the right of the marker's head, which is its upper end where it points down. */
export function badgeAt(box: Box, side: Side): Box {
  const x = box.x + box.width + BADGE_OUT - BADGE
  return { x, y: side === 'down' ? box.y - BADGE_OUT : box.y + box.height + BADGE_OUT - BADGE, width: BADGE, height: BADGE }
}

/** The middle of a route by its length: where a connector bears its marker. Null for a route of no points. */
export function routeMiddle(points: readonly Vec3[]): Vec3 | null {
  if (points.length === 0) return null
  const lengths = points.slice(1).map((point, index) => Math.hypot(point.x - points[index].x, point.y - points[index].y, point.z - points[index].z))
  let left = lengths.reduce((sum, length) => sum + length, 0) / 2
  for (const [index, length] of lengths.entries()) {
    if (left <= length && length > 0) {
      const from = points[index]
      const to = points[index + 1]
      const share = left / length
      return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share, z: from.z + (to.z - from.z) * share }
    }
    left -= length
  }
  return points[points.length - 1]
}

/** A hop lifts the marker this far. */
export const HOP_PX = 8
/** One hop, up and down again, takes this long. */
export const HOP_MS = 800
/** A marker that comes to an item hops this often, then stands: the stage comes to rest. */
export const HOPS = 3

/** How often the marker hops when it comes to an item: once on a shape another part of the app points out, which may change with every move of the pointer. */
export function hopsOf(by: Bearer['by']): number {
  return by === 'pointed' ? 1 : HOPS
}

/**
 * How far over its place the marker is drawn, `elapsed` milliseconds after it came to an item; null once its
 * hops are over, or where less motion is asked: the marker stands and no further frame is needed. A hop moves
 * the picture, never the place: what keeps off the marker is not laid out again while it hops.
 */
export function hopLift(elapsed: number, hops: number, lessMotion: boolean): number | null {
  if (lessMotion || elapsed < 0 || elapsed >= hops * HOP_MS) return null
  return HOP_PX * Math.sin((Math.PI * (elapsed % HOP_MS)) / HOP_MS)
}

/** What a frame knows of the marker when it asks how it hops. */
export interface Hopping {
  /** What the person chose under "Pulses". */
  pulses: Pulses
  by: Bearer['by']
  /** Milliseconds since the marker came to its item. */
  elapsed: number
  lessMotion: boolean
  /** A hand is at work on the item, and the marker stands back from it. */
  standsBack: boolean
}

/**
 * The hop of this frame, by what the person chose. `lift` is `hopLift`'s answer: null where the marker stands
 * and no further frame is needed. With `'showing'` the hops do not end, and rest while the marker stands back.
 * `landed`: the hops of a marker that comes are over, so what it lies on can be read through it.
 */
export function hopNow({ pulses, by, elapsed, lessMotion, standsBack }: Hopping): { lift: number | null; landed: boolean } {
  const coming = pulses === 'off' ? null : hopLift(elapsed, hopsOf(by), lessMotion)
  if (pulses !== 'showing') return { lift: coming, landed: coming === null }
  return { lift: standsBack ? null : hopLift(elapsed, Infinity, lessMotion), landed: coming === null }
}
