/**
 * A hand that double-clicks by habit presses the door of "Change shape…" twice. The first press asks for the
 * dialog; the second lands on whatever is at that place by then: a row of the list (the shape would change
 * before anybody has seen the list), the dialog's backdrop (the list would come and go at once) or, while the
 * list is still on its way, the stage (the selection would be lost, or the list would come for another shape).
 * So that second press reaches nothing: a press of the main button at the place of the press that asked, until
 * the list has been on the screen for the time of a double click. A press anywhere else is a person's own,
 * however soon it comes. The Enter that asked from the list of commands and is still held is that hand too: what
 * the keyboard repeats of it reaches nothing, whatever row is framed. This file names no other: it comes with the
 * app's first download.
 */

export interface Place {
  x: number
  y: number
}

/** How long most systems wait for the second press of a double click, in ms. */
export const DOUBLE_CLICK_MS = 500
/** How far from the first press the second of one hand may land, in px. */
const SAME_PLACE_PX = 4

/**
 * True for a press at the place of the press that asked for the dialog (`asking`: null where a key asked),
 * `sinceShown` ms after the list was first on the screen (null while it is not there yet).
 */
export function isSecondPress(press: Place, asking: Place | null, sinceShown: number | null): boolean {
  if (asking === null || Math.hypot(press.x - asking.x, press.y - asking.y) > SAME_PLACE_PX) return false
  return sinceShown === null || sinceShown < DOUBLE_CLICK_MS
}

/** When the list was first on the screen, on the clock of `performance.now()`; null while it is not there. */
let shownAt: number | null = null

/** The dialog's body says when its list is first on the screen (a time of `performance.now()`), and null when it goes. */
export function listShown(at: number | null): void {
  shownAt = at
}

/** Every event one press of the main button makes, first to last. */
const OF_ONE_PRESS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick'] as const

/**
 * Keeps the second press out while `asked()` says the dialog is asked for: every event of that press ends
 * here, on the window in the capture phase, ahead of the stage, the dialog's backdrop and the rows of the list.
 * Answers what ends the listening.
 */
export function keepSecondPressOut(target: Window, asked: () => boolean): () => void {
  // Where the pointer last went down before the dialog was asked for. A key pressed since forgets it: a key asks then.
  let asking: Place | null = null
  // True from the down of a second press until the next press begins.
  let swallowing = false
  const isSecond = (e: MouseEvent): boolean => {
    const press = { x: e.clientX, y: e.clientY }
    if (asked()) return e.button === 0 && isSecondPress(press, asking, shownAt === null ? null : performance.now() - shownAt)
    asking = press
    return false
  }
  const onPress = (e: MouseEvent): void => {
    if (e.type === 'pointerdown') swallowing = isSecond(e)
    if (!swallowing) return
    e.stopPropagation()
    // What the browser does for a press by itself is not done either: the search field keeps the keyboard.
    e.preventDefault()
  }
  const onKey = (e: KeyboardEvent): void => {
    if (!e.repeat) {
      asking = null
      return
    }
    // What the keyboard repeats of an Enter that is held chooses no row, in whatever state the list is.
    if (e.key !== 'Enter' || !asked()) return
    e.stopPropagation()
    e.preventDefault()
  }
  for (const type of OF_ONE_PRESS) target.addEventListener(type, onPress, true)
  target.addEventListener('keydown', onKey, true)
  return () => {
    for (const type of OF_ONE_PRESS) target.removeEventListener(type, onPress, true)
    target.removeEventListener('keydown', onKey, true)
  }
}
