import { getRoutes } from '../geometry/routing'
import type { RoutedEdge } from '../geometry/routeTypes'
import { footprintBounds } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { visibleNodes } from '../model/layers'
import { isLoop } from '../model/loopLogic'
import type { ArchDocument, EdgeItem, ID } from '../model/types'
import { legsOf } from './check'
import type { Leg } from './check'
import { SLACK } from './checkShared'
import { drawnConnectors } from './connectorCrossings'

/**
 * A connector that runs along the edge of a shape that it does not join: its line lies on the outline, so it reads as
 * one that comes out of that shape. It is no line through the shape, and no finding. Pure: the check notes it
 * (./edgeNotes.ts), and the tidying of connectors has a price for it.
 */

/** So far outside the edge a line still lies on it: about the width of a line. */
const ON_THE_EDGE = 3
/** So far inside a line still runs along the edge: further in it is one that runs through the shape. */
const UNDER_THE_EDGE = SLACK + 2
/** Shorter than this only a corner is touched. */
const LONG_ENOUGH = 8

/** Whether one of these legs runs along an edge of the footprint. */
export function runsAlongEdge(legs: readonly Leg[], { minX, maxX, minZ, maxZ }: Rect2): boolean {
  return legs.some(({ horizontal, line, from, to }) => {
    const [low, high, start, end] = horizontal ? [minZ, maxZ, minX, maxX] : [minX, maxX, minZ, maxZ]
    const onIt = [low - line, line - high].some((outside) => outside >= -UNDER_THE_EDGE && outside <= ON_THE_EDGE)
    return onIt && Math.min(to, end) - Math.max(from, start) >= LONG_ENOUGH
  })
}

/** Whether a connector can run along the edge of a shape: a curve only comes near one, and a loop stands at its shape. */
export const hasLegs = (edge: EdgeItem): boolean => edge.routing !== 'curved' && !isLoop(edge)

/** A connector and a shape along whose edge it runs. */
export interface EdgeRun {
  edge: EdgeItem
  shape: ID
}

/** The connectors of the open diagram that run along the edge of a shape that they do not join, each with that shape, as the flat view draws them. */
export function edgeRunsIn(doc: ArchDocument, routes: ReadonlyMap<ID, RoutedEdge> = getRoutes(doc)): EdgeRun[] {
  const edges = visibleNodes(doc).filter(({ kind }) => kind !== 'zone' && kind !== 'text').map((node) => ({ id: node.id, at: footprintBounds(node) }))
  return drawnConnectors(doc).filter(hasLegs).flatMap((edge) => {
    const route = routes.get(edge.id)
    if (!route) return []
    const legs = legsOf(route.points)
    return edges.flatMap(({ id, at }) => (id !== edge.source.nodeId && id !== edge.target.nodeId && runsAlongEdge(legs, at) ? [{ edge, shape: id }] : []))
  })
}
