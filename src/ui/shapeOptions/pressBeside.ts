import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { useUI } from '../../store/uiStore'
import { inLayer } from '../kit/layer'
import { keepFieldInHand } from './leave'
import { OPTIONS } from './store'

/**
 * THE DIALOG IS NOT A WALL BEFORE THE DRAWING. Its sheet lets a press beside it through
 * to the page, so ONE press on another shape closes the options and selects that shape, a press on an empty place
 * of the stage closes them and clears the selection, and a double click on another shape opens that shape's
 * options. Every such press comes to `leave` before the page hears it: what is typed is kept first.
 *
 * IN TWO STEPS, two listeners of the one press: the first leaves the field in hand, the second runs `leave`. What
 * a field makes of being left (it keeps its text, or refuses it and says so) is drawn only once the listener that
 * left it has returned, and `leave` must find it drawn to know whether to ask.
 *
 * WHERE `leave` ASKS (words would go that no leaving keeps) the dialog stands, and the press is kept from the page
 * whole: heard there, it would make the selection another and close the dialog in silence. WHILE THE QUESTION
 * STANDS every further press beside is kept the same way and `leave` is not asked again: asked twice it closes
 * (Esc, twice, means that), so the second press of a double click would end the question its first press raised.
 * The question is answered by its two buttons and by Esc.
 */

/** A message of the app: it lies over the dialog and is pressed to dismiss it, which leaves nothing. */
const MESSAGE = '[role="log"]'

/** What follows the first event of a press, to its end. */
const REST_OF_A_PRESS = ['mousedown', 'pointerup', 'pointercancel', 'mouseup', 'click', 'auxclick', 'dblclick', 'contextmenu'] as const

/** The events with which the pointer is let go: what the browser makes of the press (a click) comes in the same turn. */
const LETS_GO: readonly string[] = ['pointerup', 'pointercancel']

/**
 * The press fell beside the dialog: outside it and outside whatever it opened over itself (a list of choices, a
 * menu: the kit's layers), and on no message.
 */
function pressedBeside(target: EventTarget | null, surface: HTMLElement): boolean {
  if (!(target instanceof Element)) return false
  const layer = surface.closest('[data-k-layer]')?.getAttribute('data-k-layer')
  return layer != null && !inLayer(target, layer) && !target.closest(MESSAGE)
}

/**
 * Runs `leave` at a press beside the dialog, unless the dialog is `asking` already, and keeps that press from the
 * page where the dialog then still stands.
 */
export function usePressBeside(surface: RefObject<HTMLElement | null>, leave: () => void, asking: boolean): void {
  const latest = useRef({ leave, asking })
  useEffect(() => {
    latest.current = { leave, asking }
  })
  useEffect(() => {
    let beside = false
    let kept = false
    const onPress = (e: PointerEvent): void => {
      const within = surface.current
      beside = within !== null && pressedBeside(e.target, within)
      if (within && beside) keepFieldInHand(within)
    }
    const onPressed = (e: PointerEvent): void => {
      kept = false
      if (!beside) return
      if (!latest.current.asking) latest.current.leave()
      kept = useUI.getState().dialog === OPTIONS
      if (kept) e.stopImmediatePropagation()
    }
    const onRest = (e: Event): void => {
      if (!kept) return
      e.stopImmediatePropagation()
      // The keyboard stays where it is (mousedown), and no menu of the browser's comes (contextmenu).
      e.preventDefault()
      // A click made by a key (Enter on a button) has no press before it: it must find nothing kept.
      if (LETS_GO.includes(e.type)) setTimeout(() => (kept = false))
    }
    window.addEventListener('pointerdown', onPress, true)
    window.addEventListener('pointerdown', onPressed, true)
    for (const type of REST_OF_A_PRESS) window.addEventListener(type, onRest, true)
    return () => {
      window.removeEventListener('pointerdown', onPress, true)
      window.removeEventListener('pointerdown', onPressed, true)
      for (const type of REST_OF_A_PRESS) window.removeEventListener(type, onRest, true)
    }
  }, [surface])
}
