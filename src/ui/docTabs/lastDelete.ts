import { DOUBLE_CLICK_MS } from '../turnInto/secondPress'

/**
 * The Delete that closed the last tab but one took the keyboard's place with the tab it closed, and the one tab
 * that is left never closes: the next Delete is the stage's, where it deletes the selected shapes. A person who
 * closes tabs by Delete never deletes a shape by the same hand. So, from the moment that tab has gone: what the
 * keyboard repeats of a Delete that is held reaches nothing, and nor does a new press of it within the time of a
 * double click (the app's rule for the second press of one hand: ../turnInto/secondPress.ts). Any other key, a
 * press of the pointer or a Delete that comes later is a person's own, and ends the listening. "Within" is asked
 * of when the key was PRESSED, not of when the page heard it: where the stage is drawn in software the frame
 * that draws the diagram that came forward holds the page for longer than that time, and a press made at once
 * would be heard too late.
 */

const isDelete = (e: KeyboardEvent): boolean => e.key === 'Delete' || e.key === 'Backspace'

export function keepNextDeleteOut(target: Window = window): void {
  const goneAt = performance.now()
  const stop = (): void => {
    target.removeEventListener('keydown', onKey, true)
    target.removeEventListener('pointerdown', stop, true)
  }
  function onKey(e: KeyboardEvent): void {
    // The event's own time, on the page's clock; where a browser stamps a key by the date instead, when the page heard it.
    const pressedAt = Math.min(e.timeStamp, performance.now())
    if (!isDelete(e) || !(e.repeat || pressedAt - goneAt < DOUBLE_CLICK_MS)) {
      stop()
      return
    }
    // On the window in the capture phase, ahead of the stage's keys.
    e.stopPropagation()
    e.preventDefault()
  }
  target.addEventListener('keydown', onKey, true)
  target.addEventListener('pointerdown', stop, true)
}
