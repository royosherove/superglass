import { cableOf } from '../../geometry/bundles'
import type { RoutedEdge } from '../../geometry/routeTypes'
import type { Vec3 } from '../../model/types'

/**
 * Where a sign that speaks of a whole connector stands (a callout, the plate of a live play): the middle of
 * its line. The strands of a bundle have their middles side by side on the trunk, where nothing says which
 * strand a sign is about, so the sign of a strand stands where the text of the strand stands: on its own
 * stretch, off the trunk.
 */
export function signAt(route: RoutedEdge): Vec3 {
  return cableOf(route) ? route.labelAt : route.pointAt(0.5)
}
