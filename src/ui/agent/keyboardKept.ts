import { useRef } from 'react'
import type { HTMLAttributes } from 'react'
import { WAIT } from './keyboardStays'
import { messageBox } from './wordsIntoBox'

/**
 * Whether what holds the keyboard is a button the kit lets go of when a press of the pointer on it is over: a
 * button of the kit that has no list or menu of its own. A message of the conversation is a control of the kit
 * too and is none of these: a press there may be selecting its words, which a cursor laid in the box would undo.
 */
const buttonLetGoByTheKit = (holds: Element): boolean => holds.matches('button[data-k-control]:not([aria-haspopup])')

/** The wait of a panel that only waits for what it shows next (./keyboardStays.ts); null where it shows something else. */
const waitOf = (panel: Element): HTMLElement | null => panel.querySelector<HTMLElement>(WAIT)

/** Whether a press lands on something of the panel that holds the keyboard itself: a button, a field, a select, a message, the wait. */
function landsOnAHolder(panel: Element, pressed: EventTarget): boolean {
  const holder = pressed instanceof Element ? pressed.closest('button, a[href], input, select, textarea, [tabindex]') : null
  return holder !== null && holder !== panel && panel.contains(holder)
}

/**
 * A press of the pointer on a button of the chat's panel must not take the keyboard out of the chat. The kit
 * lets go of a button the pointer pressed when the press is over (docs/ui-kit.md, section 2, rule 1), and the
 * keyboard is the page's then: what a person who was writing a message types next would work the drawing (a
 * press on a microphone that turns out to be off, on "Copy" under an answer). So where the keyboard was in the
 * panel as the press began, the message box has it when the press is over.
 *
 * Nothing is done where the keyboard was on the drawing before the press (the kit's rule stands for someone who
 * works there), for a button whose own list is worked from it (a select, the chat's menu), for a picture's
 * button, which the kit does not let go and which gets the keyboard back when its large view closes, for a
 * press on a message's words, and for a key that presses a button, which leaves the keyboard on it.
 *
 * While the panel only waits, someone who presses in it has not left the chat: what they type next is kept for
 * the message box. A press on a place of the panel that can hold no keyboard would hand the keyboard to the
 * page: the browser is kept from that and the wait has it, also for someone whose keyboard was on the page. And
 * a button the kit lets go of hands the keyboard to the wait where no box stands yet. The pointer's way out of
 * a wait is a press outside the panel.
 */
export function useKeyboardKept(): Pick<HTMLAttributes<HTMLElement>, 'onPointerDownCapture' | 'onMouseDown' | 'onClick'> {
  const wasInThePanel = useRef(false)
  return {
    onPointerDownCapture: (press) => {
      wasInThePanel.current = press.currentTarget.contains(document.activeElement)
    },
    onMouseDown: (press) => {
      const wait = waitOf(press.currentTarget)
      if (wait === null || landsOnAHolder(press.currentTarget, press.target)) return
      press.preventDefault()
      wait.focus({ preventScroll: true })
    },
    onClick: (press) => {
      const byThePointer = press.detail > 0
      // What the press gave the keyboard to (in a browser where a pressed button takes none, the keyboard never left).
      const holds = document.activeElement
      if (!byThePointer || !wasInThePanel.current || holds === null || !press.currentTarget.contains(holds)) return
      if (buttonLetGoByTheKit(holds)) (messageBox(press.currentTarget) ?? waitOf(press.currentTarget))?.focus({ preventScroll: true })
    },
  }
}
