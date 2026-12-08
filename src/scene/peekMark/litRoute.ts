import type { RoutedEdge } from '../../geometry/routeTypes'
import type { EdgeItem, ID, Vec3 } from '../../model/types'
import type { Peeked } from '../../peek/peeked'

/**
 * WHICH CONNECTORS ARE LIT WHILE THE SMALL MAP POINTS AT A SHAPE, AND HOW STRONGLY: the lines in and out
 * of the shape are lit with it. The connector that LEADS there from the card's shape is the
 * strongest line on the stage; every other connector that goes in or out of the shape pointed at is lit more
 * quietly, so that a person sees where the shape stands AND what it is joined to. Each is drawn over its route
 * as the stage draws it, at a width in pixels of the screen that no zoom makes thinner.
 */

/** How a lit connector is drawn: its width in pixels of the screen, and how strong its colour is (0 to 1). */
interface LitLook {
  px: number
  strength: number
}

/** The width of the connector that leads to the shape pointed at, at any zoom. */
export const LIT_PX = 4

/** The connector that joins the card's shape and the shape pointed at. */
export const LEADS: LitLook = Object.freeze({ px: LIT_PX, strength: 1 })

/** Any other connector in or out of the shape pointed at: half as wide and fainter. */
export const JOINS: LitLook = Object.freeze({ px: LIT_PX / 2, strength: 0.6 })

interface LitRoute {
  id: ID
  look: LitLook
  /** The route as it is drawn, in the drawing's units. */
  points: readonly Vec3[]
}

/** The line a route is drawn along: its curve where it has one, else its corners. */
const drawnAlong = (route: RoutedEdge): readonly Vec3[] => (route.samples.length >= 2 ? route.samples : route.points)

/**
 * The connectors to light for what is `peeked` at, the quiet ones first and the ones that lead there last, so
 * that the strongest lies over the rest. `shown`: the connectors the stage draws now; one that is not drawn is
 * not lit.
 */
export function litRoutes(edges: Readonly<Record<ID, EdgeItem>>, routes: ReadonlyMap<ID, RoutedEdge>, peeked: Peeked, shown: (edge: EdgeItem) => boolean): LitRoute[] {
  const leads = new Set(peeked.connectors)
  const lit = Object.values(edges).flatMap((edge): LitRoute[] => {
    const route = routes.get(edge.id)
    const joins = edge.source.nodeId === peeked.shape || edge.target.nodeId === peeked.shape
    if (!route || !(joins || leads.has(edge.id)) || !shown(edge)) return []
    const points = drawnAlong(route)
    return points.length >= 2 ? [{ id: edge.id, look: leads.has(edge.id) ? LEADS : JOINS, points }] : []
  })
  return [...lit.filter((line) => line.look === JOINS), ...lit.filter((line) => line.look === LEADS)]
}
