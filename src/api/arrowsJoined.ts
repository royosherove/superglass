import { labelBox } from '../geometry/connectorText'
import type { RoutedEdge } from '../geometry/routeTypes'
import { getRoutes } from '../geometry/routing'
import type { Rect2 } from '../model/geometry'
import { connectorTextSize } from '../model/textSize'
import type { ArchDocument, EdgeItem, ID, Vec3 } from '../model/types'
import { drawnConnectors } from './connectorCrossings'

/**
 * Two connectors that meet at a shape so that a reader takes one for the other. Pure: whoever asks hands over the
 * lines as they are drawn, the check and the tidying of connectors alike.
 *
 * Connectors that share their last stretch into a shape read as a bracket, and most drawings have some: nothing is
 * said of those. Two ways to meet do not read:
 *  - IN THE WORDS: a connector comes onto the line of another where the words of that one stand. Its last stretch,
 *    with its arrow, is then the line of the other: it seems to point at the words.
 *  - AT ONE POINT: a connector arrives at a shape where another leaves it, so its arrowhead lies on the start of
 *    that line.
 */

type EndName = 'source' | 'target'

interface Spot {
  x: number
  z: number
}

/** An end of a connector, and its corners on the plan from there on: a riser between two layers has no length there. */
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

export type JoinWay = 'in-words' | 'at-one-point'

export interface Join {
  way: JoinWay
  /** The connector that arrives at the shape. */
  arrives: EdgeItem
  /** The one whose words it comes onto, or that leaves where it arrives. */
  other: EdgeItem
  /** The shape where the two meet. */
  shape: ID
}

/** How far apart two lines, or two ends, may lie and still be drawn as one: about the width of a line. */
const AS_ONE = 3

/** A connector by the corner points of its route, from its source to its target. A loop meets nobody: it stands at one shape. */
export function arrowOf(edge: EdgeItem, points: readonly Vec3[], words: Rect2 | null): DrawnArrow {
  const corners = points.filter((point, at) => at === 0 || Math.hypot(point.x - points[at - 1].x, point.z - points[at - 1].z) >= 1)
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
  if (!end.head || apart(end.corners[0], other.corners[0]) > AS_ONE) return null
  const off = words && comesOff(end.corners, other.corners)
  if (words && off && holds(words, off)) return 'in-words'
  return other.name === 'source' && !other.head ? 'at-one-point' : null
}

/** Whether two connectors join the same two shapes: there and back, or both the same way. */
const isPair = ({ source, target }: EdgeItem, b: EdgeItem): boolean =>
  (source.nodeId === b.source.nodeId && target.nodeId === b.target.nodeId) || (source.nodeId === b.target.nodeId && target.nodeId === b.source.nodeId)

/** How two ends at one shape meet, whichever of them arrives. */
function joinAt(a: DrawnArrow, end: End, b: DrawnArrow, other: End): Join | null {
  const shape = end.shape
  const way = joinOf(end, other, b.words)
  if (way) return { way, arrives: a.edge, other: b.edge, shape }
  const back = joinOf(other, end, a.words)
  return back && { way: back, arrives: b.edge, other: a.edge, shape }
}

/**
 * The ways in which two connectors meet that do not read, one at the most for each shape. Two that join the same two
 * shapes may look like one: nothing is said of those.
 */
export function joinsBetween(a: DrawnArrow, b: DrawnArrow): Join[] {
  if (isPair(a.edge, b.edge)) return []
  return a.ends.flatMap((end) => b.ends.flatMap((other) => (end.shape === other.shape ? (joinAt(a, end, b, other) ?? []) : [])))
}

/** All the meetings of a drawing that do not read. `took` hears, shape by shape and before they are held against each other, how many pairs of ends there are. */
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
  return joins
}

/** The meetings of the open diagram that do not read, as the flat view draws it. `took` is as in `joinsAmong`. */
export function joinsIn(doc: ArchDocument, routes: ReadonlyMap<ID, RoutedEdge> = getRoutes(doc), took?: (pairs: number) => void): Join[] {
  return joinsAmong(
    drawnConnectors(doc).flatMap((edge) => {
      const route = routes.get(edge.id)
      return route ? [arrowOf(edge, route.points, labelBox(edge.label, route.labelAt, connectorTextSize(edge, doc.settings)))] : []
    }),
    took,
  )
}

/** How many meetings of the open diagram do not read. */
export const countJoins = (doc: ArchDocument): number => joinsIn(doc).length
