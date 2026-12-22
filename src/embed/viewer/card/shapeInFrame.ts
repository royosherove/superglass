import type { RoutedEdge } from '../../../geometry/routeTypes'
import type { ID } from '../../../model/types'
import { worldToScreen } from '../../../scene/bridge'
import { getDoc } from '../../../store/docStore'
import { screenBounds, selectionWorldPoints } from '../../../ui/inspector/anchor'
import type { ScreenRect } from '../../../ui/inspector/anchor'

/** A shape alone is asked about: no route of a connector is needed. */
const NO_ROUTES: ReadonlyMap<ID, RoutedEdge> = new Map()

/** Where a shape of the drawing stands in the frame, with the name that lies under it; null while the camera does not see it. */
export const shapeInFrame = (id: ID): ScreenRect | null => screenBounds(selectionWorldPoints(getDoc(), [id], [], NO_ROUTES), worldToScreen)
