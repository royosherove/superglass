import { useEffect } from 'react'
import type { RefObject } from 'react'
import { keyboardServed, usePhaseBar } from './store'
import type { BarControl } from './store'

/** The two fields of a selection in the phases' window: a command puts the keyboard on them by these ids. */
export const COMES_IN_ID = 'phase-comes-in'
export const GONE_FROM_ID = 'phase-gone-from'

/** Whether a key made a press (Enter or Space on a button): the browser counts no press of a pointer in it. */
export function pressedByKey(press: { detail: number }): boolean {
  return press.detail === 0
}

/** Where the keyboard lands for each control it can be asked onto. */
const KEYBOARD_STOP: Record<BarControl, string> = {
  phases: '.ph-picker [role="radio"][tabindex="0"], .ph-compact',
  show: '[data-testid="phases-show"]',
  grip: '.k-window__grip',
  comesIn: `#${COMES_IN_ID}`,
  goneFrom: `#${GONE_FROM_ID}`,
}

/**
 * Puts the keyboard where a command asked for it, inside the one thing of phases that stands over the stage (the
 * window; the chip that stays while the window is away), once the list of commands has closed and given focus back.
 */
export function useKeyboardAsked(within: RefObject<HTMLElement | null>): void {
  const asked = usePhaseBar((s) => s.keyboard)
  useEffect(() => {
    if (!asked) return
    const timer = window.setTimeout(() => {
      const stop = within.current?.querySelector<HTMLElement>(KEYBOARD_STOP[asked])
      stop?.focus()
      // A field of the selected shapes is opened too: the command's name ends in "…" because it asks which phase.
      if (asked === 'comesIn' || asked === 'goneFrom') stop?.click()
      keyboardServed()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [asked, within])
}
