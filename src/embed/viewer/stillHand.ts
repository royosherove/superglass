import { bridge } from '../../scene/bridge'
import { handPoints } from '../../scene/interaction/viewAtHand'
import { pointerIsOverStage } from '../../scene/pointerOver'

/**
 * Tells the stage where the pointer is, and whether it is over the drawing: the wheel zooms about that place.
 * The hand points in the view as it stands: a pointer that then rests on a shape rests where the hand put it,
 * and the small model of the diagram inside that shape may come (src/scene/miniature).
 */
export function trackPointer(pointer: { clientX: number; clientY: number }, overStage: boolean): void {
  bridge.pointer.clientX = pointer.clientX
  bridge.pointer.clientY = pointer.clientY
  pointerIsOverStage(overStage)
  handPoints()
}
