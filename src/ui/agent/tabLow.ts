import { useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'
import { PANEL } from './keyboardStays'

/**
 * Whether the Agent tab is low: so low that its head gives room to the message box. One question, asked of the
 * height of the tab alone: not of the window, of the width, or of what the head, the conversation or the foot
 * hold, so that nothing that gives way can bring itself back.
 */

/** Under this many px of height the tab is low. A window of 1280 by 720 is, one of 1280 by 800 is not. */
export const LOW_TAB_UNDER = 570

/** A tab that is not laid out (a tab that is not showing, a page without layout) is 0 px high, and is not low. */
export const tabIsLow = (height: number): boolean => height > 0 && height < LOW_TAB_UNDER

/**
 * Whether the tab that holds `inside` is low. It is asked before the browser paints what was drawn, so a low
 * tab never shows for a frame what a tab with room shows, and again whenever the tab changes its height.
 */
export function useTabIsLow(inside: RefObject<Element | null>): boolean {
  const [low, setLow] = useState(false)
  useLayoutEffect(() => {
    const tab = inside.current?.closest(PANEL)
    if (!tab) return
    const ask = (): void => setLow(tabIsLow(tab.clientHeight))
    ask()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(ask)
    observer?.observe(tab)
    return () => observer?.disconnect()
  }, [inside])
  return low
}
