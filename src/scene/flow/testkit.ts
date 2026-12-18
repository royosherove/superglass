import { bandBetween } from '../../geometry/sankeyBand'
import type { RoutedEdge } from '../../geometry/routeTypes'
import type { ID, Vec3 } from '../../model/types'
import { straightRoute } from '../../sim/testkit'

/**
 * The route of a band of a Sankey as the router makes it (`bandRoute` in geometry/routing.ts), for the rows of
 * the flow: the middle line of the band between the middles of its two slots, half its width as its reach, and
 * the bend it is given where it keeps its width with it.
 */
export function bandRouteBetween(id: ID, from: Vec3, to: Vec3, width: number, bow = 0): RoutedEdge {
  const { middle, bow: bent } = bandBetween(from, to, width, bow)
  const route: RoutedEdge = { ...straightRoute(id, from, to), length: middle.length, pointAt: middle.pointAt, tangentAt: middle.tangentAt, reach: width / 2 }
  if (bent !== 0) route.bow = bent
  return route
}
