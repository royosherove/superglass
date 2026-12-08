import { useEffect } from 'react'
import type { RefObject } from 'react'
import { refusedInHand } from './leave'

/**
 * A FIELD THAT REFUSES ITS WORDS WHILE THEY ARE TYPED (the name of a new way to end that is taken) drops them the
 * moment it is left, as it does in the right bar. A press that leaves the dialog would so take them before the
 * dialog could ask, and typed work is never left in silence. Such a press on the dialog's frame (the "x", the
 * foot) therefore leaves the keyboard in the field: `leave` finds the field and asks. (A press beside the dialog
 * is kept from the page, the keyboard with it, by ./pressBeside.ts.) A press on another row is that row's own and
 * leaves the field as it does in the right bar.
 */
export function useRefusedHeld(surface: RefObject<HTMLElement | null>, rows: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const onMouseDown = (e: MouseEvent): void => {
      const within = surface.current
      if (!within || !(e.target instanceof Node) || !refusedInHand(within)) return
      if (within.contains(e.target) && !rows.current?.contains(e.target)) e.preventDefault()
    }
    window.addEventListener('mousedown', onMouseDown, true)
    return () => window.removeEventListener('mousedown', onMouseDown, true)
  }, [surface, rows])
}
