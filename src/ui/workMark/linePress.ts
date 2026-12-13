import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import { IS_MAC } from '../../commands/registry'
import type { Color } from '../../model/types'
import { createHoldTracker } from '../../scene/stage/sheets/hold'
import { addOrTake, lookAt, showOnly } from '../../sim/shownAlone'

/**
 * The presses on a line of Basic's block of marks while data flows (FlowMarks.tsx): a click shows the line's
 * colour alone, a click with Shift or with the adding key of this computer picks several, and a press of the
 * mouse that is held still looks at the colour until it is let go, as a held press looks at a layer.
 */

type Held = Pick<MouseEvent, 'shiftKey' | 'ctrlKey' | 'metaKey'>

/**
 * What a press means by the keys held with it. The adding key is Cmd on a Mac and Ctrl elsewhere; on a Mac a
 * press with Ctrl is the other button of the mouse, and chooses nothing.
 */
export function pressMeans(held: Held, mac: boolean = IS_MAC): 'alone' | 'several' | 'nothing' {
  if (mac && held.ctrlKey) return 'nothing'
  return held.shiftKey || (mac ? held.metaKey : held.ctrlKey) ? 'several' : 'alone'
}

const holds = createHoldTracker<Color>({ begin: lookAt, end: () => lookAt(null) })
/** True from the end of a hold until the click that the same press ends with has gone by: that click is no click. */
let wasHold = false

/** Follows a press of the pointer on a line: held still, it looks at the line's colour until it is let go or lost. */
export function followLinePress(down: ReactPointerEvent, color: Color): void {
  if (pressMeans(down) === 'nothing' || !holds.down(down, color)) return
  const stop = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', lost)
    window.removeEventListener('blur', lost)
  }
  const move = (e: PointerEvent) => {
    holds.move(e)
    if (!holds.watching()) stop()
  }
  const up = (e: PointerEvent) => {
    const outcome = holds.up(e)
    if (outcome === null) return
    stop()
    if (outcome !== 'hold') return
    wasHold = true
    // The click of this press comes before any timer; a hold that was let go off the line has none.
    setTimeout(() => (wasHold = false), 0)
  }
  const lost = () => {
    holds.cancel()
    stop()
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', lost)
  window.addEventListener('blur', lost)
}

/** A click on a line, by the pointer or by the keyboard: its colour alone, or one more or one fewer of several. */
export function lineClicked(click: ReactMouseEvent, color: Color): void {
  if (wasHold) return
  const means = pressMeans(click)
  if (means === 'several') addOrTake(color)
  else if (means === 'alone') showOnly(color)
}
