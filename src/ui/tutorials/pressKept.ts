import { isSecondPress } from '../turnInto/secondPress'
import type { Place } from '../turnInto/secondPress'

/**
 * No button comes under a press by surprise. A person who has the tutorial do task
 * after task presses again where they pressed. The card stays under a pointer that rests on it and keeps its
 * height (./placeByRing.ts, ./Room.tsx), so the button that was pressed lies there again. Twice it cannot: where
 * the card must leave that place (it would hide what is ringed, or the stage no longer holds it whole), and as
 * the tutorial ends (its foot then has other buttons, "Next: …" where "Do it for me" was). So after a press on a
 * button of the card, a press of the main button at that same place reaches nothing while what lies there is
 * something else that came there within the time of a double click (`isSecondPress`, the rule of the dialog
 * "Change shape…"). A press on the button that was pressed, a press anywhere else, and a press once the new
 * thing has lain there for that long, are the person's own.
 */

/** The last press on a button of the card. */
export interface Pressed {
  place: Place
  /** The button that was pressed, by the name it wears on the page (`data-tutorial-button`). */
  button: string
  /** What lies at that place now: a button of the card by that name, or null for anything else; and since when, on the clock of `performance.now()`. */
  under: string | null
  since: number
}

/** Whether a press at `press`, at the time `now`, would land on something that came under the pointer by surprise. */
export function isSurprise(press: Place, last: Pressed | null, now: number): boolean {
  return last !== null && last.under !== last.button && isSecondPress(press, last.place, now - last.since)
}

/** The same press with what lies at its place at the time `now`: since when, where that is something else than before. */
export function lookedAt(last: Pressed, under: string | null, now: number): Pressed {
  return under === last.under ? last : { ...last, under, since: now }
}

/** Every event one press of the main button makes, first to last. */
const OF_ONE_PRESS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick'] as const

/**
 * Keeps such a press out: every event of it ends here, on the window in the capture phase, ahead of the card,
 * the stage and whatever else lies at that place. `buttonAt` says which button of the card lies at a place of the
 * window; `memory` holds the last press on one (the card's own memory: the card is drawn anew at a change of
 * view, and the rule holds across it). What lies at the place of that press is looked at once a frame for as long
 * as the pointer rests there. Answers what ends the listening.
 */
export function keepSurprisesOut(target: Window, buttonAt: (place: Place) => string | null, memory: { pressed: Pressed | null }): () => void {
  let frame = 0
  // True from the down of a press that is kept out until the next press begins.
  let swallowing = false
  const look = (): void => {
    frame = 0
    if (memory.pressed === null) return
    memory.pressed = lookedAt(memory.pressed, buttonAt(memory.pressed.place), performance.now())
    frame = target.requestAnimationFrame(look)
  }
  const begins = (e: MouseEvent): boolean => {
    if (e.button !== 0) return false
    const press = { x: e.clientX, y: e.clientY }
    const now = performance.now()
    // Looked at once more as the press comes: what came there within this frame counts.
    if (memory.pressed !== null) memory.pressed = lookedAt(memory.pressed, buttonAt(memory.pressed.place), now)
    if (isSurprise(press, memory.pressed, now)) return true
    const button = buttonAt(press)
    memory.pressed = button === null ? null : { place: press, button, under: button, since: now }
    if (memory.pressed !== null && frame === 0) frame = target.requestAnimationFrame(look)
    return false
  }
  const onPress = (e: MouseEvent): void => {
    if (e.type === 'pointerdown') swallowing = begins(e)
    if (!swallowing) return
    e.stopPropagation()
    // What the browser does for a press by itself is not done either: the keyboard stays where it is.
    e.preventDefault()
  }
  // A pointer that has left the place of its last press aims anew: nothing is looked at for it any more.
  const onMove = (e: PointerEvent): void => {
    if (memory.pressed !== null && !isSecondPress({ x: e.clientX, y: e.clientY }, memory.pressed.place, null)) memory.pressed = null
  }
  for (const type of OF_ONE_PRESS) target.addEventListener(type, onPress, true)
  target.addEventListener('pointermove', onMove, true)
  if (memory.pressed !== null) frame = target.requestAnimationFrame(look)
  return () => {
    if (frame !== 0) target.cancelAnimationFrame(frame)
    for (const type of OF_ONE_PRESS) target.removeEventListener(type, onPress, true)
    target.removeEventListener('pointermove', onMove, true)
  }
}
