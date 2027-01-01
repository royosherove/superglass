import { labelBox } from '../geometry/connectorText'
import type { RoutedEdge } from '../geometry/routeTypes'
import { getRoutes, ROUTE_METRICS } from '../geometry/routing'
import type { Rect2 } from '../model/geometry'
import { connectorTextSize } from '../model/textSize'
import type { ArchDocument, EdgeItem, ID, Vec3 } from '../model/types'
import { SHARED_MIN } from './checkShared'
import { drawnConnectors } from './connectorCrossings'

/**
 * Two connectors that meet so that a reader takes one for the other. Pure: whoever asks hands over the
 * lines as they are drawn, the check and the tidying of connectors alike: what the one names the other counts.
 *
 * Connectors that share their last stretch into a shape read as a bracket, and most drawings have some: nothing is
 * said of those. Four ways to meet at a shape do not read:
 *  - IN THE WORDS: a connector comes onto the line of another where the words of that one stand. Its last stretch,
 *    with its arrow, is then the line of the other: it seems to point at the words.
 *  - AT ONE POINT: a connector arrives at a shape where another leaves it, so its arrowhead lies on the start of
 *    that line.
 *  - ONE BEHIND THE OTHER: a connector that arrives and one that leaves turn away from the same side of a shape, a
 *    lane or two apart, and run on along one line in opposite directions. The two read as one line that passes the shape by.
 *  - ALONG ONE LINE: a connector arrives at a shape along a long stretch of the line on which another leaves it.
 *
 * And one between shapes, of two connectors that have no shape in common:
 *  - TWO HEADS: they turn away from each other on one line, each to a shape of its own, and their corners there lie
 *    together. The two last stretches read as one connector between those shapes, with an arrowhead at each end.
 */

type EndName = 'source' | 'target'

export interface Spot {
  x: number
  z: number
}

/** An end of a connector, and its corners on the plan from there on. */
interface End {
  name: EndName
  shape: ID
  /** Whether an arrowhead is drawn there. */
  head: boolean
  corners: Spot[]
}

/** A connector as it is drawn on the plan (`arrowOf`). */
export interface DrawnArrow {
  edge: EdgeItem
  ends: End[]
  /** Where its words stand: null for one without words. */
  words: Rect2 | null
}

export type JoinWay = 'in-words' | 'at-one-point' | 'one-behind-the-other' | 'two-heads' | 'along'

export interface Join {
  way: JoinWay
  /** The connector that arrives at the shape. */
  arrives: EdgeItem
  /** The one whose words it comes onto, that leaves where it arrives, that runs on along its line, or that turns away from it. */
  other: EdgeItem
  /** The shape where the two meet, or where the first of two heads stands. */
  shape: ID
  /** Of two heads: the shape where the other one stands. */
  otherShape?: ID
  /** Of two along one line: how far they go so, in world units. */
  length?: number
}

/** What makes a meeting the same one in two drawings of the same connectors: which of them meet, and where. */
export const joinNamed = ({ arrives, other, shape }: Join): string => `${arrives.id} ${other.id} ${shape}`

/** How far apart two lines, or two ends, may lie and still be drawn as one: about the width of a line. */
const AS_ONE = 3

/** So far apart at a shape at the most are two lines that read as one behind the other: two of the lanes that connectors on one side stand in. */
const NO_GAP = 2 * ROUTE_METRICS.laneSpacing

/** Whether a line goes on straight from one corner over the next to a third. */
function goesOn(from: Spot, over: Spot, to: Spot): boolean {
  const [ax, az, bx, bz] = [over.x - from.x, over.z - from.z, to.x - over.x, to.z - over.z]
  return ax * bx + az * bz > 0 && Math.abs(ax * bz - az * bx) <= STRAIGHT * Math.hypot(ax, az) * Math.hypot(bx, bz)
}

/** The sine of the angle below which two legs are one straight line. */
const STRAIGHT = 1e-3

/** The corners of a route on the plan, its two ends included: a riser between two layers has no length there, and where a line goes straight on there is no corner. */
export function cornersOf(points: readonly Vec3[]): Spot[] {
  const corners: Spot[] = []
  for (const { x, z } of points) {
    const here = { x, z }
    const last = corners.at(-1)
    if (last && apart(last, here) < 1) continue
    const before = corners.at(-2)
    if (last && before && goesOn(before, last, here)) corners.pop()
    corners.push(here)
  }
  return corners
}

/** A connector by the corner points of its route, from its source to its target. A loop meets nobody: it stands at one shape. */
export function arrowOf(edge: EdgeItem, points: readonly Vec3[], words: Rect2 | null): DrawnArrow {
  const corners = cornersOf(points)
  if (corners.length < 2 || edge.source.nodeId === edge.target.nodeId) return { edge, ends: [], words }
  return {
    edge,
    words,
    ends: [
      { name: 'source', shape: edge.source.nodeId, head: edge.style.arrowStart !== 'none', corners },
      { name: 'target', shape: edge.target.nodeId, head: edge.style.arrowEnd !== 'none', corners: [...corners].reverse() },
    ],
  }
}

const apart = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z)

/** Where a way that starts as another does comes off its line, seen from their shape: null where it never does, or where the other is the one that turns away. */
function comesOff(way: readonly Spot[], other: readonly Spot[]): Spot | null {
  for (let at = 1; at < way.length && at < other.length; at++) {
    const from = way[at - 1]
    const [mine, theirs] = [apart(from, way[at]), apart(from, other[at])]
    const along = (spot: Spot, length: number): Spot => ({ x: from.x + ((spot.x - from.x) * Math.min(mine, theirs)) / length, z: from.z + ((spot.z - from.z) * Math.min(mine, theirs)) / length })
    // They part at once: each goes its own way from the last corner that they share.
    if (apart(along(way[at], mine), along(other[at], theirs)) > AS_ONE) return from
    if (apart(way[at], other[at]) <= AS_ONE) continue
    return mine < theirs && at < way.length - 1 ? way[at] : null
  }
  return null
}

const holds = (box: Rect2, { x, z }: Spot): boolean => x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ

/** How an end meets one of another connector at their shape, where the first arrives there. */
function joinOf(end: End, other: End, words: Rect2 | null): JoinWay | null {
  if (!end.head) return null
  const leaves = other.name === 'source' && !other.head
  if (apart(end.corners[0], other.corners[0]) > AS_ONE) return leaves && oneBehindTheOther(end.corners, other.corners) ? 'one-behind-the-other' : null
  const off = words && comesOff(end.corners, other.corners)
  if (words && off && holds(words, off)) return 'in-words'
  return leaves ? 'at-one-point' : null
}

/** Whether two ways that turn a corner near their shape run on from there along one line, away from each other. */
function oneBehindTheOther([, a, toA]: readonly Spot[], [, b, toB]: readonly Spot[]): boolean {
  if (!toA || !toB) return false
  const gap = apart(a, b)
  if (gap > NO_GAP + AS_ONE) return false
  const [first, second] = [apart(a, toA), apart(b, toB)]
  const way = { x: (toA.x - a.x) / first, z: (toA.z - a.z) / first }
  // The second goes back along the way of the first, from behind where that one starts.
  const opposite = way.x * (toB.x - b.x) + way.z * (toB.z - b.z) <= -second * (1 - STRAIGHT)
  const beside = Math.abs(way.x * (b.z - a.z) - way.z * (b.x - a.x))
  return opposite && beside <= AS_ONE && way.x * (b.x - a.x) + way.z * (b.z - a.z) <= AS_ONE
}

/** So far apart at the most are two corners from which two connectors turn away from each other as if from one. */
export const CORNERS_TOGETHER = ROUTE_METRICS.laneSpacing

/** Whether two ways turn away from each other on one line, each straight on to the arrowhead at its shape. */
function twoHeads(end: End, other: End): boolean {
  const [[a, turnA], [b, turnB]] = [end.corners, other.corners]
  const [first, second] = [apart(turnA, a), apart(turnB, b)]
  const way = { x: (a.x - turnA.x) / first, z: (a.z - turnA.z) / first }
  if (way.x * (b.x - turnB.x) + way.z * (b.z - turnB.z) > -second * (1 - STRAIGHT)) return false
  const [x, z] = [turnB.x - turnA.x, turnB.z - turnA.z]
  // How far both run along the line. Where that is more the check finds that they share it.
  const both = way.x * x + way.z * z
  return Math.abs(way.x * z - way.z * x) <= AS_ONE && both >= -CORNERS_TOGETHER && both < SHARED_MIN
}

/** The ends of a connector where it turns a corner and goes straight on to an arrowhead. */
const headsPastACorner = ({ ends }: DrawnArrow): End[] => ends.filter(({ head, corners }) => head && corners.length > 2)

/** Two connectors with no shape in common that read as one with a head at each end. */
function headsBetween(a: DrawnArrow, b: DrawnArrow): Join[] {
  const theirs = headsPastACorner(b)
  return headsPastACorner(a).flatMap((end) => theirs.flatMap((other): Join[] => (twoHeads(end, other) ? [{ way: 'two-heads', arrives: a.edge, other: b.edge, shape: end.shape, otherShape: other.shape }] : [])))
}

/** Whether two connectors have a shape in common. */
export const shareAShape = ({ source, target }: EdgeItem, b: EdgeItem): boolean => [source.nodeId, target.nodeId].some((id) => id === b.source.nodeId || id === b.target.nodeId)

/** Whether two connectors join the same two shapes: there and back, or both the same way. */
const isPair = ({ source, target }: EdgeItem, b: EdgeItem): boolean =>
  (source.nodeId === b.source.nodeId && target.nodeId === b.target.nodeId) || (source.nodeId === b.target.nodeId && target.nodeId === b.source.nodeId)

/** So long at the least is the stretch on which two connectors go along one line, each its own way, and are named for it. */
const LONG_STRETCH = 100

/** How far two ways go along one line in opposite directions. */
function against(a: readonly Spot[], b: readonly Spot[]): number {
  let length = 0
  for (let i = 1; i < a.length; i++) {
    const [from, own] = [a[i - 1], apart(a[i - 1], a[i])]
    const way = { x: (a[i].x - from.x) / own, z: (a[i].z - from.z) / own }
    const at = ({ x, z }: Spot): number => way.x * (x - from.x) + way.z * (z - from.z)
    const beside = ({ x, z }: Spot): number => Math.abs(way.x * (z - from.z) - way.z * (x - from.x))
    for (let j = 1; j < b.length; j++) {
      if (beside(b[j - 1]) > AS_ONE || beside(b[j]) > AS_ONE) continue
      length += Math.max(0, Math.min(own, at(b[j - 1])) - Math.max(0, at(b[j])))
    }
  }
  return length
}

/** How far an end that arrives at a shape goes along the line on which another leaves it: 0 where it does not arrive, or the other does not leave. */
const alongTheOther = (end: End, other: End): number => (end.head && other.name === 'source' && !other.head ? against([...end.corners].reverse(), other.corners) : 0)

/** How two ends at one shape meet, whichever of them arrives. */
function joinAt(a: DrawnArrow, end: End, b: DrawnArrow, other: End): Join | null {
  const shape = end.shape
  const way = joinOf(end, other, b.words)
  if (way) return { way, arrives: a.edge, other: b.edge, shape }
  const back = joinOf(other, end, a.words)
  if (back) return { way: back, arrives: b.edge, other: a.edge, shape }
  const length = alongTheOther(end, other)
  if (length >= LONG_STRETCH) return { way: 'along', arrives: a.edge, other: b.edge, shape, length }
  const theirs = alongTheOther(other, end)
  return theirs >= LONG_STRETCH ? { way: 'along', arrives: b.edge, other: a.edge, shape, length: theirs } : null
}

/**
 * The ways in which two connectors meet that do not read, one at the most for each shape. Two that join the same two
 * shapes may look like one: nothing is said of those.
 */
export function joinsBetween(a: DrawnArrow, b: DrawnArrow): Join[] {
  if (!shareAShape(a.edge, b.edge)) return headsBetween(a, b)
  if (isPair(a.edge, b.edge)) return []
  return a.ends.flatMap((end) => b.ends.flatMap((other) => (end.shape === other.shape ? (joinAt(a, end, b, other) ?? []) : [])))
}

/** All the meetings of a drawing that do not read. `took` hears, shape by shape and before they are held against each other, how many pairs of ends there are, and then how many pairs of connectors with a head past a corner. */
export function joinsAmong(arrows: readonly DrawnArrow[], took?: (pairs: number) => void): Join[] {
  const at = new Map<ID, Array<{ arrow: DrawnArrow; end: End }>>()
  for (const arrow of arrows) {
    for (const end of arrow.ends) {
      const here = at.get(end.shape)
      if (here) here.push({ arrow, end })
      else at.set(end.shape, [{ arrow, end }])
    }
  }
  const joins: Join[] = []
  for (const here of at.values()) {
    took?.((here.length * (here.length - 1)) / 2)
    for (const [i, { arrow, end }] of here.entries()) {
      for (const { arrow: other, end: its } of here.slice(i + 1)) {
        const join = isPair(arrow.edge, other.edge) ? null : joinAt(arrow, end, other, its)
        if (join) joins.push(join)
      }
    }
  }
  const turning = arrows.filter((arrow) => headsPastACorner(arrow).length > 0)
  took?.((turning.length * (turning.length - 1)) / 2)
  for (const [i, arrow] of turning.entries()) {
    for (const other of turning.slice(i + 1)) if (!shareAShape(arrow.edge, other.edge)) joins.push(...headsBetween(arrow, other))
  }
  return joins
}

/** The connectors of the open diagram as the flat view draws them. */
const arrowsIn = (doc: ArchDocument, routes: ReadonlyMap<ID, RoutedEdge>): DrawnArrow[] =>
  drawnConnectors(doc).flatMap((edge) => {
    const route = routes.get(edge.id)
    return route ? [arrowOf(edge, route.points, labelBox(edge.label, route.labelAt, connectorTextSize(edge, doc.settings)))] : []
  })

/** The meetings of the open diagram that do not read, as the flat view draws it. `took` is as in `joinsAmong`. */
export function joinsIn(doc: ArchDocument, routes: ReadonlyMap<ID, RoutedEdge> = getRoutes(doc), took?: (pairs: number) => void): Join[] {
  return joinsAmong(arrowsIn(doc, routes), took)
}

/**
 * Whether a tidy leads two that meet so apart of its own accord. Two along one line it only does not bring together:
 * a large drawing has many, and the work that they take would be missing where connectors cross.
 */
export const isLedApart = ({ way }: Join): boolean => way !== 'along'

/** How many meetings of the open diagram a tidy would lead apart. */
export const countJoins = (doc: ArchDocument): number => joinsIn(doc).filter(isLedApart).length
