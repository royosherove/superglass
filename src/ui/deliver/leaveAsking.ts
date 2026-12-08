import { useState } from 'react'

/**
 * A FORM WITH CHANGES IS NEVER LEFT IN SILENCE. Esc, the "x" and a press beside a dialog all come to `leave`:
 * where typed words would be lost it asks once and hands the keyboard back where it was; asked a second time,
 * or with nothing to lose, it closes. Going on writing, or discarding, answers the question (`answered`).
 */
export function useLeaveAsking(unkept: boolean, close: () => void): { asked: boolean; leave: () => void; answered: () => void } {
  const [asked, setAsked] = useState(false)
  const leave = (): void => {
    if (!unkept || asked) {
      close()
      return
    }
    const had = document.activeElement
    setAsked(true)
    // A press beside the dialog takes the keyboard off the form once this has run: it is handed back, to go on writing.
    setTimeout(() => {
      if (document.activeElement === document.body && had instanceof HTMLElement) had.focus()
    })
  }
  return { asked, leave, answered: () => setAsked(false) }
}
