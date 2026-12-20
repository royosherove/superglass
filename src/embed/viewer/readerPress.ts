import { bridge } from '../../scene/bridge'
import { claimPointer } from '../../scene/interaction/controller'

/**
 * A press of a reader on the still stage, and a double press. It is nobody's among the things of the drawing:
 * no shape, connector or name takes it, nothing is selected, opened or taken in hand. `pressIsTheReaders` is
 * heard before the things of the scene hear the event, `leftDragIsTheCameras` after the camera has heard it.
 */

/**
 * Keeps a press or a double press from every thing of the drawing: the stage's controller is told that the
 * event is taken. It reads nothing of the event but which one it is.
 */
export const pressIsTheReaders = (press: MouseEvent): void => claimPointer(press as PointerEvent)

/** Hands the left drag of a press to the camera. An orbit asked of the flat view moves it: that view never turns. */
export function leftDragIsTheCameras(press: Pick<PointerEvent, 'button'>): void {
  if (press.button === 0) bridge.camera?.leftDragMoves?.('orbit')
}
