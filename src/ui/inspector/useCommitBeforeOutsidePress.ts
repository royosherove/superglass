import { useEffect } from 'react'
import type { RefObject } from 'react'
import { isTextInput } from '../../commands/registry'

/**
 * What a press acts on nothing through, and what is made to leave the keyboard where it was: an edge that is
 * dragged to resize what lies beside it (the side panel's own, above all), and the messages the app shows about
 * what happened, each of which is pressed to dismiss it. Found by what they are to the browser, not by another
 * module's class names, so that another such edge is covered the day it is added.
 */
const PRESSED_FOR_NOTHING = '[role="separator"], [role="log"]'

/**
 * Commits the field being edited in the panel before a press outside it does anything else.
 *
 * Pressing on the stage changes the selection on pointer-down, and the browser only moves focus (and so
 * blurs the field) afterwards, on mouse-down. Left alone, "type a width, click another shape" would either
 * lose the width or give it to the shape that was just clicked. Blurring in the capture phase of the same
 * pointer-down makes the field commit while the panel still belongs to the items it is showing.
 *
 * A press that only resizes the panel or dismisses a message is left alone. Dragging the edge of the side panel
 * makes the panel wider, which is what a person does to see a long property while typing it. Such a press
 * changes no selection, so there is nothing to commit ahead of it, and it leaves the keyboard in the field.
 * Blurred here, the field would end the edit half typed and the keys that follow would go to the stage, where
 * Backspace deletes the selected shape.
 *
 * (A command run from the keyboard while a field is being typed in, ⌘/Ctrl+S above all, needs no help from
 * here: the kit's fields hand over their draft before such a chord themselves.)
 */
export function useCommitBeforeOutsidePress(rootRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const root = rootRef.current
      const focused = document.activeElement
      if (!root || !(focused instanceof HTMLElement) || !root.contains(focused)) return
      if (!isTextInput(focused)) return
      if (event.target instanceof Node && root.contains(event.target)) return
      if (event.target instanceof Element && event.target.closest(PRESSED_FOR_NOTHING)) return
      focused.blur()
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => window.removeEventListener('pointerdown', onPointerDown, true)
  }, [rootRef])
}
