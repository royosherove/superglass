import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { useUI } from '../../store/uiStore'
import { inLayer } from '../kit/layer'
import { onPhaseTurn } from '../turnsPhase'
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
 *
 * A PRESS THAT TURNS THE PHASE SHOWN (a control that wears the mark of ../turnsPhase) LEAVES THE DIALOG STANDING:
 * what is typed is kept first, for the phase that was shown, `leave` is not run and the press goes on to the page,
 * so X and Y then show the place of the phase pressed. THE KEYBOARD STAYS IN THE DIALOG, on the control that had
 * it: the control pressed does not take it, a field that was left to keep its text gets it back once the press
 * has ended, and a control of the phases that is handed the keyboard afterwards (an arrow asks it onto its
 * picker) gives it straight back, before the kit's dialog would take it to its first control, the name. A
 * double press there is two presses on the phase: it opens no name to type in, which the keyboard could not
 * reach. While the dialog asks, such a press is kept from the page as every other.
 */

/** A message of the app: it lies over the dialog and is pressed to dismiss it, which leaves nothing. */
const MESSAGE = '[role="log"]'

/** What follows the first event of a press, to its end. */
const REST_OF_A_PRESS = ['mousedown', 'pointerup', 'pointercancel', 'mouseup', 'click', 'auxclick', 'dblclick', 'contextmenu'] as const

/** What a press beside is to the dialog: it goes `through` to the page, is `kept` from it whole, or `turns` the phase and leaves the dialog standing. */
type Press = 'through' | 'kept' | 'turns'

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
 * Runs `leave` at a press beside the dialog, unless the dialog is `asking` already or the press turns the phase,
 * and keeps that press from the page where the dialog then still stands by a question.
 */
export function usePressBeside(surface: RefObject<HTMLElement | null>, leave: () => void, asking: boolean): void {
  const latest = useRef({ leave, asking })
  useEffect(() => {
    latest.current = { leave, asking }
  })
  useEffect(() => {
    let beside = false
    let press: Press = 'through'
    /** The control of the dialog that the keyboard last left. */
    let stood: HTMLElement | null = null
    const keyboardBack = (): void => {
      const within = surface.current
      if (within && stood?.isConnected && !within.contains(document.activeElement)) stood.focus({ preventScroll: true })
    }
    const onPress = (e: PointerEvent): void => {
      const within = surface.current
      beside = within !== null && pressedBeside(e.target, within)
      if (within && beside) keepFieldInHand(within)
    }
    const onPressed = (e: PointerEvent): void => {
      press = 'through'
      if (!beside) return
      if (!latest.current.asking && onPhaseTurn(e.target)) return void (press = 'turns')
      if (!latest.current.asking) latest.current.leave()
      if (useUI.getState().dialog !== OPTIONS) return
      press = 'kept'
      e.stopImmediatePropagation()
    }
    const onRest = (e: Event): void => {
      if (press === 'through') return
      if (press === 'kept') {
        e.stopImmediatePropagation()
        // The keyboard stays where it is (mousedown), and no menu of the browser's comes (contextmenu).
        e.preventDefault()
      } else if (e.type === 'mousedown') e.preventDefault()
      else if (e.type === 'dblclick') e.stopImmediatePropagation()
      // A click made by a key (Enter on a button) has no press before it: it must find nothing kept.
      if (LETS_GO.includes(e.type)) setTimeout(endPress)
    }
    const endPress = (): void => {
      if (press === 'turns') keyboardBack()
      press = 'through'
    }
    const onKeyboardLeft = (e: FocusEvent): void => {
      if (e.target instanceof HTMLElement && surface.current?.contains(e.target)) stood = e.target
    }
    const onKeyboardTaken = (e: FocusEvent): void => {
      if (latest.current.asking || !stood?.isConnected || !onPhaseTurn(e.target)) return
      e.stopImmediatePropagation()
      keyboardBack()
    }
    window.addEventListener('pointerdown', onPress, true)
    window.addEventListener('pointerdown', onPressed, true)
    for (const type of REST_OF_A_PRESS) window.addEventListener(type, onRest, true)
    window.addEventListener('focusout', onKeyboardLeft, true)
    window.addEventListener('focusin', onKeyboardTaken, true)
    return () => {
      window.removeEventListener('pointerdown', onPress, true)
      window.removeEventListener('pointerdown', onPressed, true)
      for (const type of REST_OF_A_PRESS) window.removeEventListener(type, onRest, true)
      window.removeEventListener('focusout', onKeyboardLeft, true)
      window.removeEventListener('focusin', onKeyboardTaken, true)
    }
  }, [surface])
}
