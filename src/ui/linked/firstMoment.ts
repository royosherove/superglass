import { useEffect, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'

/**
 * THE FIRST MOMENT OF A QUESTION ABOUT A LINKED DIAGRAM, and how such a question is left.
 *
 * FOR ITS FIRST MOMENT A QUESTION TAKES NO PRESS. A press that opened it may be the first of two, and the
 * second would fall where the question's buttons now stand: it must neither say yes nor close the question
 * unread. A key that says no is taken at once.
 *
 * A KEY THAT WAS DOWN BEFORE THE QUESTION STOOD ANSWERS NOTHING. It was aimed at what stood there before, so
 * while it is held its repeats reach no button and no listener. The key is heard once it is pressed anew.
 */

/** How long a question takes no press, in milliseconds. */
export const TAKES_NO_PRESS_MS = 700

/** False until `what` has stood on the screen for `TAKES_NO_PRESS_MS`: a press in that moment was aimed at what stood there before. */
export function useTakesPresses(what: string): boolean {
  const [stood, setStood] = useState<string | null>(null)
  useEffect(() => {
    const timer = setTimeout(() => setStood(what), TAKES_NO_PRESS_MS)
    return () => clearTimeout(timer)
  }, [what])
  return stood === what
}

/** A question's first moment, and its ways out by the answer that changes nothing. */
interface Leaving {
  /** Whether the question has stood long enough to take a press. */
  takesPresses: boolean
  /** For the dialog, which tells of Esc, of its close button and of a press beside it in one call: the last two are presses. */
  leaveByPress: () => void
  /** For the button that says no: a key on it is taken at once (a click with no press behind it), a press after the wait. */
  leaveByButton: (e: ReactMouseEvent) => void
}

/**
 * The first moment of a question that `leave` closes, and its ways out. `leave` is one function for as long as
 * the question stands. While `settled` is false the question has just changed what it shows: a press beside it
 * or on its close button may be the second of two that were aimed at what stood there before, and leaves nothing.
 */
export function useLeaving(leave: () => void, settled = true): Leaving {
  const takesPresses = useTakesPresses('the question')

  useEffect(() => {
    if (takesPresses) return undefined
    // A press in the wait does not take the focus off the button that says no either, so Enter still says no after it.
    const keepFocus = (e: MouseEvent): void => e.preventDefault()
    window.addEventListener('mousedown', keepFocus, true)
    return () => window.removeEventListener('mousedown', keepFocus, true)
  }, [takesPresses])

  useEffect(() => {
    // Esc is a key that says no, so it is taken at once, before the dialog hears of it. The key is the
    // question's alone: the app's own Escape, which lets go of the selection, never hears of it, so the shape
    // stays selected and the key that asked asks again. Nor does any listener of this kind that came after the
    // question; one that was laid before it hears the key first.
    const pressedHere = new Set<string>()
    const onKeyDown = (e: KeyboardEvent): void => {
      if (!e.repeat) pressedHere.add(e.key)
      else if (!pressedHere.has(e.key)) {
        // Held since before the question stood: the browser makes no press of a key whose keydown was taken.
        e.preventDefault()
        e.stopImmediatePropagation()
        return
      }
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      leave()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [leave])

  return {
    takesPresses,
    leaveByPress: () => {
      if (takesPresses && settled) leave()
    },
    leaveByButton: (e) => {
      if (e.detail === 0 || takesPresses) leave()
    },
  }
}
