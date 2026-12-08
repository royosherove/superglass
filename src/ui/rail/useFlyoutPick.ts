import { useRef } from 'react'
import type { PointerEvent } from 'react'
import type { PickEntry } from './pick'
import { releaseFocus } from './railOps'

/**
 * How picking works in the rail's flyouts, for the pointer and the keyboard alike:
 *
 * - Pressing a row arms it at once. Releasing anywhere inside the flyout then closes the flyout.
 * - With Shift held (`keep`), what a press, a click or Enter arms stays armed drop after drop.
 * - Dragging out of the flyout with the button still down closes it too: the stage is now in view and
 *   the armed shape drops where the pointer is released.
 * - `pick(entry)` (a click from assistive technology, Enter in the search field) arms and closes.
 * - `carry(entry)`: a finger that takes a row off sideways arms it and closes the flyout there and then, so
 *   the stage is clear under the finger and the shape can be dropped anywhere on it, also where the flyout was.
 *
 * Either way the keyboard goes back to the stage, because that is where the next step happens.
 */
export function useFlyoutPick(arm: (entry: PickEntry, keep: boolean) => void, close: () => void) {
  /** True between a press on a row and the end of that press. */
  const pressing = useRef(false)

  const done = () => {
    pressing.current = false
    close()
    releaseFocus()
  }

  return {
    onPress: (entry: PickEntry, keep = false) => {
      pressing.current = true
      arm(entry, keep)
    },
    pick: (entry: PickEntry, keep = false) => {
      arm(entry, keep)
      done()
    },
    carry: (entry: PickEntry) => {
      arm(entry, false)
      done()
    },
    /** Spread onto the element that fills the flyout. */
    surface: {
      onPointerUp: () => {
        if (pressing.current) done()
      },
      onPointerCancel: () => {
        pressing.current = false
      },
      onPointerLeave: (e: PointerEvent) => {
        if (pressing.current && (e.buttons & 1) === 1) done()
      },
    },
  }
}
