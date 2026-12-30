import type { RoutedEdge } from '../../../geometry/routeTypes'
import { getRoutes, routeToPoint } from '../../../geometry/routing'
import { connectorJoins } from '../../../look/joins'
import { createEdge } from '../../../model/defaults'
import { edgeAttachY } from '../../../model/geometry'
import type { ArchDocument, EdgeEnd, EdgeItem, ID, NodeItem, Vec3 } from '../../../model/types'
import { connectorToBe } from '../create'
import type { DotSide } from '../dots'
import type { PulledConnector } from '../visuals'

/**
 * A new connector while it is pulled out of a dot, as the connector it will be (ARCHITECTURE.md 4.14): the one
 * `connectShapes` would make if it were let go now, routed by the document's own router and never laid into the
 * document. So a new connector reads as a moved one does: one line, in its own routing and look, ending under
 * the pointer.
 */

/** The id of the connector that is being pulled: no connector of a document has it. */
const PULLED: ID = '\u0000pulled'

/** The shape a pulled connector would land on, and where on it (null: wherever suits the route). */
interface PulledTo {
  node: NodeItem
  landing: EdgeEnd | null
}

/**
 * The connector pulled out of the dot on `side` of `source`, and its route.
 *
 * Over a shape that takes it (`to`: another shape, or `source` itself for a loop) it is the very connector
 * `connectShapes` then makes (`connectorToBe`: in the AI factory interface with the look of what it is), routed
 * as it will be once it is in the document (`routeWhenLanded`). Over nothing it is a new connector with no shape
 * at its end yet, in the look every new connector has, routed to `point` by the router's door for an end in the
 * air (`routeToPoint`): the end left the dot it was pulled out of.
 *
 * Null where the router has no route (the pointer off the source's sheet, or in the source shape itself): the
 * pull then draws its plain line.
 */
export function pulledConnector(doc: ArchDocument, source: NodeItem, side: DotSide, to: PulledTo | null, point: Vec3 | null): PulledConnector | null {
  const edge = to ? toShape(source, side, to) : connectorJoins(createEdge({ id: PULLED, source: source.id, target: source.id, sourceSide: side }), doc.settings)
  const route = to ? routeWhenLanded(doc, edge) : point && routeToPoint(doc, edge, 'target', { x: point.x, y: edgeAttachY(doc, source), z: point.z })
  return route ? { edge, route } : null
}

/**
 * The route a connector that is not in the document yet has once it is: among the connectors that are there, in
 * the lane it takes beside those that join the same two shapes and off the lines of those before it. Routed
 * alone it would be drawn ON a connector that already joins the two, and step aside the moment it lands. Asked
 * of the router for a copy of the document with the connector in it; the document itself is never written.
 */
function routeWhenLanded(doc: ArchDocument, edge: EdgeItem): RoutedEdge | null {
  return getRoutes({ ...doc, edges: { ...doc.edges, [edge.id]: edge } }).get(edge.id) ?? null
}

/** The connector `connectShapes` makes of a pull that is let go on that shape. */
function toShape(source: NodeItem, side: DotSide, to: PulledTo): EdgeItem {
  return createEdge({ ...connectorToBe(source.id, to.node.id, side, to.landing ?? undefined).input, id: PULLED })
}
