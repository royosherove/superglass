import { DEFAULT_GESTURES, leftDragOnEmpty } from '../../pointer/gestures'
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

/**
 * What the left drag of a reader does to the view: what the defaults of the app give a left drag on an empty
 * place with no key held. A reader has no arrangement of their own and draws no box, so no key is asked.
 */
const LEFT_DRAG = leftDragOnEmpty(DEFAULT_GESTURES, false)

/** Hands the left drag of a press to the camera, wherever the press began. */
export function leftDragIsTheCameras(press: Pick<PointerEvent, 'button'>): void {
  if (press.button === 0 && LEFT_DRAG !== 'box') bridge.camera?.leftDragMoves?.(LEFT_DRAG)
}
