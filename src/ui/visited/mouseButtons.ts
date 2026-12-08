import type { By } from '../../visited/history'

/** The mouse's two side buttons, by the number a browser gives each. */
const BUTTON: Partial<Record<number, By>> = { 3: 'back', 4: 'forward' }

/**
 * Gives the mouse's own back and forward buttons to the pair: a person with such a mouse presses its back
 * button and means THIS back. Left to the browser the button leaves the app, in front of the room, and what
 * was highlighted is gone on coming back.
 *
 * What keeps the page: `preventDefault` on the button's `mouseup` (found by a look in Chromium with the
 * browser's own input: stopping `pointerdown`, `mousedown` or `auxclick` does not keep it). It is stopped
 * always, also where the pair has nowhere to go: the button never leaves the app.
 *
 * While a text or a dialog has the keyboard (`keyboardIsElsewhere`) the button goes nowhere, as the keys do. That
 * is asked as the button goes DOWN as well: a press on the stage ends the typing of a shape's name, so by the
 * time the button is let go no field has the keyboard, and the stage would leave the name just typed.
 */
export function hearMouseButtons(press: (by: By) => void, keyboardIsElsewhere: () => boolean): void {
  if (typeof window === 'undefined') return
  let wasElsewhere = false
  const noteDown = (event: MouseEvent): void => {
    if (BUTTON[event.button]) wasElsewhere ||= keyboardIsElsewhere()
  }
  // Heard before the page answers the press. `mousedown` too: with another button held the browser sends no `pointerdown`.
  window.addEventListener('pointerdown', noteDown, true)
  window.addEventListener('mousedown', noteDown, true)
  window.addEventListener(
    'mouseup',
    (event) => {
      const by = BUTTON[event.button]
      if (!by) return
      event.preventDefault()
      const stays = wasElsewhere || keyboardIsElsewhere()
      wasElsewhere = false
      if (!stays) press(by)
    },
    true,
  )
}
