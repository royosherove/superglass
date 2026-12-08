import { bridge } from '../../scene/bridge'
import { pointerAt } from '../../scene/stageRoom/fixedOnPage'
import { room } from '../../scene/stageRoom/room'
import type { Room } from '../../scene/stageRoom/room'

/**
 * THE PRESS, for the stage's room: a press on the drawing is told to the room where it
 * fell, so that nothing that takes a press is given a place under the hand that made it, and a second press at
 * the same point finds what the first found. One listener of the window, before any other hears the press: the
 * room knows of it before the selection it makes. The pointer's moves are told too, EACH WITH ITS OWN PLACE:
 * this listener hears a move before the stage's handler has written it to `bridge.pointer`, so the pointer as
 * the scene knows it is one move late here, and a last jump would never end a press. WHERE THE HAND IS LET GO is
 * told as well: a frame dragged selects on its way, and its tools must not arrive where the hand comes to rest.
 */
export function hearPresses(heard: Pick<Room, 'pressedAt' | 'heldOffCanvas' | 'pointerMoved' | 'letGoAt'> = room, onStage: typeof pointerAt = pointerAt): () => void {
  const onCanvas = (event: PointerEvent): boolean => event.target === bridge.root?.gl.domElement
  const pressed = (event: PointerEvent): void => {
    // A press on a bar, a card or a button of the stage is that thing's own: only the canvas is the drawing. The room is told that a hand holds it: it does not rest under a window that is held.
    if (onCanvas(event)) heard.pressedAt({ x: event.offsetX, y: event.offsetY })
    else heard.heldOffCanvas()
  }
  const moved = (event: PointerEvent): void => heard.pointerMoved(onStage(event))
  // On the canvas the event says its own place: while a frame is dragged with nothing selected the room reads no page, so no corner is known.
  const letGo = (event: PointerEvent): void => heard.letGoAt(onCanvas(event) ? { x: event.offsetX, y: event.offsetY } : onStage(event))
  // A touch that is cancelled, and a window that loses the keyboard with a hand down: the room never hears that hand let go, so both end the hold as a letting go does.
  const lost = (): void => heard.letGoAt(null)
  window.addEventListener('pointerdown', pressed, true)
  window.addEventListener('pointermove', moved, { capture: true, passive: true })
  window.addEventListener('pointerup', letGo, { capture: true, passive: true })
  window.addEventListener('pointercancel', lost, { capture: true, passive: true })
  window.addEventListener('blur', lost)
  return () => {
    window.removeEventListener('pointerdown', pressed, true)
    window.removeEventListener('pointermove', moved, true)
    window.removeEventListener('pointerup', letGo, true)
    window.removeEventListener('pointercancel', lost, true)
    window.removeEventListener('blur', lost)
  }
}
