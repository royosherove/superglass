import { keptBesideMoved, keptWithoutLoops, movedEndLoopPlaces } from '../../../geometry/loops'
import type { BentLine, LoopsWith } from '../../../geometry/loops'
import { getRoutes, ROUTE_METRICS } from '../../../geometry/routing'
import type { RoutedEdge } from '../../../geometry/routeTypes'
import type { ArchDocument, ID, Vec2 } from '../../../model/types'
import { doublingPlaces } from '../../../scene/handles/waypointMath'

/**
 * No gesture leaves a right-angled connector looping back on itself (rule D of the connectors' handling).
 *
 * A slid leg is stored as its two corners, and every way of removing a bend point takes one: with the first of
 * the two gone the router goes on to the second and doubles back. So after a bend point went, or a shape beside
 * one moved, the bend points that would make the line turn back on itself go too.
 *
 * Which bend points stay is the pure rule's (geometry/loops.ts, which the router reads too, for a carried end);
 * here it is asked of a connector of the document. Pure: it asks the document's own router and writes nothing.
 */

/**
 * The route a connector of the document would take with other bend points (none: `undefined` or an empty
 * list), asked of the document's own router: the connector keeps its lane and stays off the other lines, which
 * a copy routed alone would not. Nothing is written; routes are remembered by connector, so only this one and
 * those whose lanes hang on it are routed again.
 */
export function routeWith(doc: ArchDocument, edgeId: ID, waypoints: readonly Vec2[] | undefined): RoutedEdge | undefined {
  const edge = doc.edges[edgeId]
  if (!edge) return undefined
  const copy = { ...edge }
  if (waypoints && waypoints.length > 0) copy.waypoints = waypoints.map((w) => ({ x: w.x, z: w.z }))
  else delete copy.waypoints
  return getRoutes({ ...doc, edges: { ...doc.edges, [edgeId]: copy } }).get(edgeId)
}

/** Rule D's question of a line: where it turns back on itself. */
type Question = (line: BentLine) => Vec2[]

/** The question everything but a moved end asks: the turns back no wider than the router's stub. */
const narrowTurns: Question = (line) => doublingPlaces(line.points)

/**
 * The bend points of a connector of the document as the pure rule (`kept`) leaves them, asked of the
 * document's own router (`question`: where the line it draws with given bend points turns back). A connector
 * that is not right-angled keeps all.
 */
function keptOf(
  doc: ArchDocument,
  edgeId: ID,
  kept: (had: readonly Vec2[], loops: LoopsWith) => Vec2[],
  question: Question = narrowTurns,
): Vec2[] {
  const edge = doc.edges[edgeId]
  const had = (edge?.waypoints ?? []).map((w) => ({ x: w.x, z: w.z }))
  if (!edge || edge.routing !== 'orthogonal') return had
  return kept(had, (bends) => {
    const route = routeWith(doc, edgeId, bends)
    return route ? question({ points: route.points, bends }) : []
  })
}

/**
 * The bend points a right-angled connector of the document keeps so that its route turns back on itself no
 * more often than `allowed`, the count before the gesture (`keptWithoutLoops` says which go, and in what
 * order; `from` names the end that has just moved, or whose shape has).
 */
export function withoutLoops(doc: ArchDocument, edgeId: ID, allowed: number, from?: 'source' | 'target'): Vec2[] {
  return keptOf(doc, edgeId, (had, loops) => keptWithoutLoops(had, loops, allowed, from))
}

/**
 * `withoutLoops` for a connector whose end at `moved`, or the shape there, has just moved: the bend points
 * beside it go first (`keptBesideMoved`).
 */
export function withoutLoopsBeside(doc: ArchDocument, edgeId: ID, allowed: number, moved: 'source' | 'target'): Vec2[] {
  return keptOf(doc, edgeId, (had, loops) => keptBesideMoved(had, loops, allowed, moved))
}

/**
 * The bend points a right-angled connector keeps once its END at `moved` has been moved: the
 * bend points beside that end go first, as in `withoutLoopsBeside`, and the question is a moved end's own
 * (`movedEndLoopPlaces`): where the line turns back and did not before the drag (`was`), also in a turn of
 * any width out to a bend point and back. So a moved end takes the short way, and what the line had it keeps.
 */
export function withoutLoopsBesideEnd(doc: ArchDocument, edgeId: ID, was: BentLine, moved: 'source' | 'target'): Vec2[] {
  return keptOf(
    doc,
    edgeId,
    (had, turnsAnew) => keptBesideMoved(had, turnsAnew, 0, moved),
    (line) => movedEndLoopPlaces(line, was, ROUTE_METRICS.stub),
  )
}

/** How many times the connector's route turns back on itself as the document stands. */
export function loopsOf(doc: ArchDocument, edgeId: ID): number {
  const route = getRoutes(doc).get(edgeId)
  return route ? doublingPlaces(route.points).length : 0
}
