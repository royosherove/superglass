import { getRoutes } from '../../../geometry/routing'
import type { ArchDocument, EdgeItem, Vec3 } from '../../../model/types'

/**
 * How often connectors cross.
 *
 * A crossing is two legs of two connectors that cut each other on the plan, with every layer that is shown
 * overlaid: what the flat view, the flat exports and the app's own check see. Legs that only touch, or that
 * share an end, do not count, and the part of a connector that rises between two layers has no length on the
 * plan. It is counted on the corner points of the routes the app's router gives, not on the rounded line, and
 * among the connectors that are drawn. One number for both views.
 */

/** One leg of a route seen from straight above: from one corner point to the next. */
export interface PlanLeg {
  ax: number
  az: number
  bx: number
  bz: number
}

/** A stretch shorter than this on the plan is no leg: the riser between two layers, a corner met twice. */
const SHORTEST = 1

/** The legs of a route on the plan, from its corner points. */
export function planLegs(points: readonly Vec3[]): PlanLeg[] {
  const legs: PlanLeg[] = []
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    if (Math.hypot(b.x - a.x, b.z - a.z) >= SHORTEST) legs.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z })
  }
  return legs
}

/** Which side of the line through a leg a point lies on: 1, -1, or 0 for a point on the line. */
function sideOf(leg: PlanLeg, x: number, z: number): number {
  return Math.sign((leg.bx - leg.ax) * (z - leg.az) - (leg.bz - leg.az) * (x - leg.ax))
}

/** True when two legs cut each other: each has its two ends on different sides of the other. */
export function legsCut(p: PlanLeg, q: PlanLeg): boolean {
  return sideOf(p, q.ax, q.az) * sideOf(p, q.bx, q.bz) < 0 && sideOf(q, p.ax, p.az) * sideOf(q, p.bx, p.bz) < 0
}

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
