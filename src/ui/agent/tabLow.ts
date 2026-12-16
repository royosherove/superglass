import { useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'
import { PANEL } from './keyboardStays'

/**
 * How low the Agent tab is: low, where its head gives room to the message box, and the lowest, where it gives
 * more. One question, asked of the height of the tab alone: not of the window, of the width, or of what the
 * head, the conversation or the foot hold, so that nothing that gives way can bring itself back.
 */

/** Under this many px of height the tab is low. A window of 1280 by 720 is, one of 1280 by 800 is not. */
export const LOW_TAB_UNDER = 570

/** Under this many px of height the tab is the lowest, and low too. A window of 1280 by 600 is, one of 1280 by 720 is not. */
export const LOWEST_TAB_UNDER = 470

/** A tab that is not laid out (a tab that is not showing, a page without layout) is 0 px high, and is not low. */
export const tabIsLow = (height: number): boolean => height > 0 && height < LOW_TAB_UNDER

/** Nor is such a tab the lowest. */
export const tabIsLowest = (height: number): boolean => height > 0 && height < LOWEST_TAB_UNDER

/**
 * Whether the tab that holds `inside` is low, and whether it is the lowest. It is asked before the browser
 * paints what was drawn, so a low tab never shows for a frame what a tab with room shows, and again whenever the
 * tab changes its height: a change that crosses neither height draws nothing anew.
 */
export function useTabIsLow(inside: RefObject<Element | null>): { low: boolean; lowest: boolean } {
  const [low, setLow] = useState(false)
  const [lowest, setLowest] = useState(false)
  useLayoutEffect(() => {
    const tab = inside.current?.closest(PANEL)
    if (!tab) return
    const ask = (): void => {
      setLow(tabIsLow(tab.clientHeight))
      setLowest(tabIsLowest(tab.clientHeight))
    }
    ask()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(ask)
    observer?.observe(tab)
    return () => observer?.disconnect()
  }, [inside])
  return { low, lowest }
}
