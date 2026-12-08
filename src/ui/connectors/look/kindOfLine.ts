import { ROUTE_METRICS } from '../../../geometry/routing'
import type { ArchDocument, ID, Vec2, Vec3 } from '../../../model/types'
import { doublingPlaces } from '../../../scene/handles/waypointMath'
import { withoutLoops } from '../handling/loops'

/**
 * The bend points a connector keeps when a person makes it right-angled: those that would make the line run
 * back on itself are given back.
 *
 * The rule is the connectors' handling's (rule D, `withoutLoops`), and it is the one asking. Its question
 * (`doublingPlaces`) sees a line that runs out to a bend point and straight back less than a unit beside itself
 * (since 23 November: it took points nearer than a unit for one place before). The router draws exactly that
 * where a bend point stands on the corner the far end's stub turns at anyway, a lane's breadth off it (0.01 to
 * 0.14 units in the examples): a spur that hangs off the line just before its arrowhead. `turnsBack` is the same
 * question at a finer grain still, kept as the measure this folder's tests hold the outcome to.
 */

/** How many times a route is enlarged for the finer question: one place is then a thousandth of a unit. */
const FINE = 1000

/**
 * The places where a route turns back on itself, told apart down to a thousandth of a unit: the handling's own
 * question, asked of the route enlarged with its reach enlarged as much. A leg that runs against the one before
 * it, or two legs that run against each other no more than the router's stub (28 units) apart.
 */
export function turnsBack(points: readonly Vec3[]): Vec2[] {
  const enlarged = points.map((p) => ({ x: p.x * FINE, y: p.y, z: p.z * FINE }))
  return doublingPlaces(enlarged, ROUTE_METRICS.stub * FINE).map((p) => ({ x: p.x / FINE, z: p.z / FINE }))
}


/**
 * The bend points a right-angled connector of the document keeps so that its line does not run back on itself
 * (the document as it will be: the connector is right-angled in it already). Every bend point of a line that
 * turns nowhere stays, and so do those of a connector that is not right-angled.
 *
 * This is rule D to the letter (`withoutLoops` with no turn back allowed): the bend point nearest the first
 * such place goes, and where that does not make the line turn back less often the next nearest goes too; all of
 * a try are given up together once it does. Where no bend point's going helps (the router's own way round turns
 * back by itself), those that are left stay.
 */
export function bendsKeptRightAngled(doc: ArchDocument, edgeId: ID): Vec2[] {
  return withoutLoops(doc, edgeId, 0)
}
