/**
 * Keeps the keyboard where an entry of the stage's menu put it, through the end of the click that chose the
 * entry.
 *
 * Some entries of the AI factory's menu end with the keyboard somewhere: "Edit what it does in a run" and
 * "Show its properties" put it in the first row of "In a run" (docs/design/ai-factory-spec.md, 8.8). Chosen
 * with the mouse, an entry runs inside the click, and the kit gives up, as soon as a click is over, the focus
 * a docked control got while a pointer was at work (ui/kit/focus.ts, rule 1: a button that was clicked must
 * not keep the keys from the stage). It cannot tell a button that was clicked from a field the app has just
 * led the person to: the row was shown, took the keyboard, and lost it a moment later, while the same entry
 * chosen with the arrows and Enter kept it.
 *
 * So the control is looked at once more when the click is over, and takes the keyboard back if it lost it to
 * nothing. It asks for the focus to be shown (`focusVisible`), where the browser knows how: a keyboard that
 * was put somewhere should be seen there. A key or a new press in the meantime means the person has moved on
 * (Esc hands the keyboard back to the stage), and then nothing is done.
 */

/** Focus that shows where it is, in the browsers that take the option; the others ignore it. */
export const SHOWN: FocusOptions = Object.freeze({ focusVisible: true } as FocusOptions)

/** True when nothing has the keyboard: it is with the page, which is to say with the stage. */
function withThePage(): boolean {
  const active = document.activeElement
  return active === null || active === document.body
}

/** Looks at `control` again once the click that is going on is over, and gives it the keyboard back if nothing has it. */
export function keepKeyboard(control: HTMLElement): void {
  if (typeof window === 'undefined') return
  let movedOn = false
  const stop = () => {
    movedOn = true
    window.removeEventListener('keydown', stop, true)
    window.removeEventListener('pointerdown', stop, true)
  }
  window.addEventListener('keydown', stop, true)
  window.addEventListener('pointerdown', stop, true)
  // The kit lets go a timer's turn after the click (ui/kit/focus.ts); this one was set after that one.
  window.setTimeout(() => {
    if (movedOn) return
    stop()
    if (control.isConnected && withThePage()) control.focus(SHOWN)
  }, 0)
}

/**
 * Runs an entry's action. When that put the keyboard on something new, it is kept there through the end of
 * the click (`keepKeyboard`).
 */
export function keepingKeyboard(run: () => void): void {
  if (typeof document === 'undefined') {
    run()
    return
  }
  const before = document.activeElement
  run()
  const now = document.activeElement
  if (now instanceof HTMLElement && now !== before && now !== document.body) keepKeyboard(now)
}
