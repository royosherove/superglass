import { bridge } from '../bridge'
import type { Point } from './menuTarget'

/**
 * A right click at a point of the stage, and a press of the left button there (`leftPressAt`), asked for by a
 * thing of the page that lies on the stage and takes the pointer there (the card that says what a shape is,
 * ui/whatIs). The stage follows a press only when it went down on the canvas, so a press on such a thing would
 * be a dead click. The menu that is on the page hands over what a right click does (StageContextMenu.tsx), as
 * it does for its key (menuByKey.ts): one answer, whoever asks.
 *
 * That answer is for what the scene says the pointer is on, and the scene heard nothing of the pointer while it
 * was on that thing. So the scene is told first where the pointer rests, and the menu is the one a right click
 * on the bare stage opens at that point: for the shape or the connector a mouse is on there, never for what the
 * wider reach of a finger would find beside it.
 */

let answer: ((at: Point) => void) | null = null

/** The menu on the page hands over what a right click at a point does, and takes that back (null) when it leaves the page. */
export function setRightClickAt(does: ((at: Point) => void) | null): void {
  answer = does
}

/**
 * Tells the stage that the pointer rests at `at`, in the words of a hand that moved it there: a move on the
 * canvas, which the scene and every other listener of the stage hear alike, at once.
 */
function pointerRestsAt(at: Point): void {
  // With the window as its view the browser works out the place on the canvas as for a move of its own, at any zoom of the page.
  bridge.root?.gl.domElement.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, view: window, clientX: at.x, clientY: at.y, pointerType: 'mouse', isPrimary: true }))
}

/** Does what a right click on the stage does at `at`, for what lies at that point; nothing without a stage on the page. */
export function rightClickAt(at: Point): void {
  if (!answer) return
  pointerRestsAt(at)
  answer(at)
}

/**
 * Hands a press of the left button on to the stage: `press` went down on such a thing, on a part of it that
 * answers no press itself. The scene is told where the pointer rests, as for a right click, and then hears the
 * press there as one on its own canvas, by the same pointer and with the same keys held: what lies at that point
 * is selected, dragged or double-clicked as if the thing were not there. Whoever asks takes its thing off the
 * page at that press, so that the rest of the hand's gesture (its moves, its release, a second press) falls on
 * the canvas by itself. Nothing without a stage on the page.
 */
export function leftPressAt(press: PointerEvent): void {
  const canvas = bridge.root?.gl.domElement
  if (!canvas) return
  pointerRestsAt({ x: press.clientX, y: press.clientY })
  const { clientX, clientY, screenX, screenY, pointerId, pointerType, isPrimary, buttons, ctrlKey, shiftKey, altKey, metaKey } = press
  const asItCame = { clientX, clientY, screenX, screenY, pointerId, pointerType, isPrimary, buttons, ctrlKey, shiftKey, altKey, metaKey }
  canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, view: window, button: 0, ...asItCame }))
}
