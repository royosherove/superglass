import type { MouseEvent, PointerEvent } from 'react'
import { bridge } from '../../scene/bridge'
import { isPrimaryPress } from '../../scene/interaction/pointer'
import { createRightClickTracker } from '../../scene/overlay/rightClick'
import { leftPressAt, rightClickAt } from '../../scene/overlay/rightClickAt'
import type { WheelLike } from '../../scene/stage/input'

/** What a card draws that is pressed itself: a link or a button, whatever part of the card drew it. */
export const PRESSED = 'a[href], button'

/**
 * Whose a left press on the plate of a card is: on no part that is pressed itself. The STAGE'S for a card that
 * came to a pointer at rest or to a walk by keys: nobody asked for that card where it stands, and it never
 * takes a click from the drawing. The CARD'S own for the card that is open: a person asked for it, and a press
 * on its words gives them the keyboard.
 */
type Plate = 'stage' | 'card'

/**
 * A card keeps the presses on what it draws to be pressed (`PRESSED`); the others are the stage's. A right click
 * on it does what it does on the stage at that point (the stage's menu for what lies there; the next slide
 * while someone presents), and a left press on its plate is the stage's too, where the plate is (`Plate`): the
 * shape, the connector or the bare stage under the card has it, and is selected, dragged or double-clicked as
 * if the card were not there. The stage follows a press only when it went down on the canvas, and the card is
 * no part of the canvas: without these handlers a press on a card that takes the pointer would be a dead click,
 * the right one with the browser's own menu over the room.
 *
 * One press is passed on once, in whichever order its events come: a left press at the press itself, so that a
 * drag that begins there is the stage's drag; a right press at its release, when it did not travel (macOS sends
 * the browser's event for the menu at the press, Windows and Linux after the release: neither is the click); a
 * menu asked for with another button down (Ctrl and the left button on a Mac, a finger held still) at that
 * event. A menu asked for by a key does nothing: the card has no menu of its own. The browser's own menu never
 * shows. A right drag that begins on the card moves nothing: the camera never had the press.
 */
interface StageButtons {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void
  onPointerMove: (event: PointerEvent<HTMLElement>) => void
  onPointerUp: (event: PointerEvent<HTMLElement>) => void
  onPointerCancel: () => void
  onContextMenu: (event: MouseEvent<HTMLElement>) => void
}

/** True for a press of the left button on the plate of a card: on nothing that is pressed itself. */
const onThePlate = (press: PointerEvent<HTMLElement>): boolean => isPrimaryPress(press) && !(press.target instanceof Element && press.target.closest(PRESSED))

/**
 * The handlers of one card. `letGo` takes the card away: a press that was the stage's leaves nothing of the card
 * behind. `plate`: whose a left press on the card's plate is.
 */
export function stageButtons(letGo: () => void, plate: Plate): StageButtons {
  const rightPress = createRightClickTracker()
  let down = false
  const passOn = (at: { x: number; y: number }): void => {
    down = false
    letGo()
    // Asked once the browser's own event for this press has passed (it may be still to come), as the stage does
    // for a right click of its own (`onUp` of scene/overlay/StageContextMenu.tsx): the menu that opens must not
    // take that event for a press beside it.
    window.setTimeout(() => rightClickAt(at), 0)
  }
  return {
    onPointerDown(event) {
      // The release is heard wherever the pointer has gone by then.
      if (rightPress.down(event)) event.currentTarget.setPointerCapture?.(event.pointerId)
      const theStages = plate === 'stage' && onThePlate(event)
      // A press that is handed on is the card's no longer: no menu is asked for with it.
      down = !theStages
      if (!theStages) return
      letGo()
      leftPressAt(event.nativeEvent)
    },
    onPointerMove: (event) => rightPress.move(event),
    onPointerUp(event) {
      down = false
      const at = rightPress.up(event)
      if (at) passOn(at)
    },
    onPointerCancel() {
      down = false
      rightPress.cancel()
    },
    onContextMenu(event) {
      event.preventDefault()
      // The right button's own event: the release of that press is the click, or was.
      if (event.button === 2 || rightPress.owns(event.timeStamp)) return
      // With no button down a key asked.
      if (down) passOn({ x: event.clientX, y: event.clientY })
    },
  }
}

/**
 * The wheel over the card is the stage's as well: a turn of it there zoomed while the card took no pointer, and
 * it still does. Every turn on `card` is handed to the canvas beneath, at the pointer's place, and the page
 * neither scrolls nor zooms by it; the card goes at the turn as it always did (./hands.ts). Answers the function
 * that stops handing on.
 */
export function wheelIsTheStages(card: HTMLElement): () => void {
  const handOn = (turn: WheelEvent & WheelLike): void => {
    const canvas = bridge.root?.gl.domElement
    if (!canvas) return
    turn.preventDefault()
    // With the notches in the browsers' older words, by which the stage tells a mouse's wheel from two fingers
    // (`WheelLike`): a browser that is given none makes up its own for the turn, and they say another thing.
    const { clientX, clientY, screenX, screenY, deltaX, deltaY, deltaZ, deltaMode, ctrlKey, shiftKey, altKey, metaKey, wheelDeltaX, wheelDeltaY } = turn
    const asItCame = { clientX, clientY, screenX, screenY, deltaX, deltaY, deltaZ, deltaMode, ctrlKey, shiftKey, altKey, metaKey, wheelDeltaX, wheelDeltaY }
    canvas.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, view: window, ...asItCame }))
  }
  // Not passive: the browser must be told that the turn is not the page's.
  card.addEventListener('wheel', handOn, { passive: false })
  return () => card.removeEventListener('wheel', handOn)
}
