import { useLayoutEffect, useRef } from 'react'
import type { MouseEvent, RefObject } from 'react'

/**
 * Keyboard focus for a name that turns into a field and back (finding exploding-15). The button is unmounted
 * while the field is up, so when the field closes focus would fall to the page, and the next Tab would act on
 * the stage instead of moving on in the chrome.
 *
 * The rule is the one the layers panel follows: focus goes back to the button only when the edit was started
 * from the keyboard and ended with a key. After a click, the stage is where the keyboard belongs.
 *
 * @param editing whether the field is showing
 * @returns `button` for the name button's ref, `began` for its click handler, `ended` for the field's onFinish
 */
export function useFocusBack(editing: boolean): {
  button: RefObject<HTMLButtonElement | null>
  began: (event: MouseEvent<HTMLElement>) => void
  ended: (byKey: boolean) => void
} {
  const button = useRef<HTMLButtonElement>(null)
  const fromKeyboard = useRef(false)
  const giveBack = useRef(false)

  useLayoutEffect(() => {
    if (editing || !giveBack.current) return
    giveBack.current = false
    button.current?.focus()
  }, [editing])

  return {
    button,
    // A button pressed with Enter or Space still has the focus ring; one pressed with the pointer does not.
    began: (event) => {
      fromKeyboard.current = event.currentTarget.matches(':focus-visible')
    },
    ended: (byKey) => {
      giveBack.current = fromKeyboard.current && byKey
      fromKeyboard.current = false
    },
  }
}
