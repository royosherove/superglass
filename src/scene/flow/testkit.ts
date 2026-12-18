import { bandBetween } from '../../geometry/sankeyBand'
import type { RoutedEdge } from '../../geometry/routeTypes'
import type { ID, Vec3 } from '../../model/types'
import { straightRoute } from '../../sim/testkit'

/**
 * The route of a band of a Sankey as the router makes it (`bandRoute` in geometry/routing.ts), for the rows of
 * the flow: the middle line of the band between the middles of its two slots, and half its width as its reach.
 */
export function bandRouteBetween(id: ID, from: Vec3, to: Vec3, width: number): RoutedEdge {
  const { middle } = bandBetween(from, to, width)
  return { ...straightRoute(id, from, to), length: middle.length, pointAt: middle.pointAt, tangentAt: middle.tangentAt, reach: width / 2 }
}
