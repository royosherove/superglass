import type { KeyboardEvent } from 'react'
import { dropFocus } from '../kit/focus'

/**
 * Esc on a button of the chat that is no control of the kit's (a picture's own): it only leaves the button, as it
 * does on every control of the kit's, and is no key of the app's there. The kit's mark is not put on such a
 * button: it would also keep the keyboard from coming back to the button when the picture's large view closes
 * after a press of the pointer, and a paste made then would be the drawing's and not the chat's.
 *
 * `leave`: where the keyboard goes. A sent message's picture keeps the kit's rule (the stage). The chat's foot
 * hands it to the box, from every button of its own, the kit's among them (a waiting picture, its x, "Put away",
 * the microphone, Send, a thing to ask): who leaves one is writing a message, and what is typed or pasted then
 * stays the chat's.
 */
export function leaveOnEsc(event: KeyboardEvent, leave: () => void = dropFocus): void {
  if (event.key !== 'Escape' || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return
  event.preventDefault()
  event.stopPropagation()
  leave()
}
