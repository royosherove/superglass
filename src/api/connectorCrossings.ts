import { getRoutes } from '../geometry/routing'
import { legsCut, planLegs } from '../geometry/selfCross'
import type { PlanLeg } from '../geometry/selfCross'
import type { ArchDocument, EdgeItem } from '../model/types'

/**
 * How often connectors cross.
 *
 * A crossing is two legs of two connectors that cut each other on the plan, with every layer that is shown
 * overlaid: what the flat view, the flat exports and the app's own check see. Legs that only touch, or that
 * share an end, do not count, and the part of a connector that rises between two layers has no length on the
 * plan. It is counted on the corner points of the routes the app's router gives, not on the rounded line, and
 * among the connectors that are drawn. One number for both views.
 */

/** The legs of a route, as src/geometry/selfCross.ts reads them for one route: handed on to whoever counts among several. */
export { legsCut, planLegs }
export type { PlanLeg }

/** How often the legs of one connector cut the legs of another. */
export function cutsBetween(a: readonly PlanLeg[], b: readonly PlanLeg[]): number {
  let cuts = 0
  for (const p of a) for (const q of b) if (legsCut(p, q)) cuts++
  return cuts
}

/** The connectors of a diagram that are drawn: both shapes are there, each on a layer that is shown. */
export function drawnConnectors(doc: ArchDocument): EdgeItem[] {
  const hidden = new Set(doc.layers.filter((layer) => !layer.visible).map((layer) => layer.id))
  return Object.values(doc.edges).filter((edge) => {
    const from = doc.nodes[edge.source.nodeId]
    const to = doc.nodes[edge.target.nodeId]
    return !!from && !!to && !hidden.has(from.layerId) && !hidden.has(to.layerId)
  })
}

/** How often the connectors of the open diagram cross, as a person counts it in the flat view. */
export function countCrossings(doc: ArchDocument): number {
  const routes = getRoutes(doc)
  const legs: PlanLeg[][] = []
  for (const edge of drawnConnectors(doc)) {
    const route = routes.get(edge.id)
    if (route) legs.push(planLegs(route.points))
  }
  let crossings = 0
  for (let i = 0; i < legs.length; i++) for (let j = i + 1; j < legs.length; j++) crossings += cutsBetween(legs[i], legs[j])
  return crossings
}
