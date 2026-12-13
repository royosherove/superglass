import type { LoopTrip } from '../../geometry/homeLoopArch'
import type { ViewMode } from '../../store/uiStore'

/**
 * Whether a view stands one trip of a loop up as an arch: the 3D view does, the flat view lays both on the floor.
 * The scene asks here for the loops that it draws, and the drag that draws a loop out of a dot for its ghost.
 */
export function loopsStandArched(viewMode: ViewMode): boolean {
  return viewMode === '3d'
}

/** The trip that stands as the app opens, and wherever nobody chose (Node, a picture that the server makes): the way out. */
export const USUAL_ARCH: LoopTrip = 'wayOut'

/**
 * The trip of a loop that stands as its arch in the 3D view; the other is the dashed curve on the floor. It is a
 * person's own choice (src/ui/settings/loopArchChoices.ts, the one caller of its writer here), held as a plain
 * value so that what draws without a window can ask.
 */
let arched: LoopTrip = USUAL_ARCH

/** The trip that stands from now on: the one writer. */
export function standAsArch(trip: LoopTrip): void {
  arched = trip
}

/**
 * Which trip of a loop stands as its arch in the 3D view. The one place that says it: what draws a loop asks here
 * or is handed the answer, and everything else follows the drawing.
 */
export function archedTrip(): LoopTrip {
  return arched
}
