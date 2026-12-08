import { useLayoutEffect, useSyncExternalStore } from 'react'
import type { RefObject } from 'react'

/*
 * WHETHER THE MODES' TWO BUTTONS HAVE GIVEN WAY AT THE BOTTOM RIGHT OF THE STAGE ("never
 * fewer than main, never two"). WHERE they give way is said by the style sheet and by nothing else (./modes.css:
 * a stage with no room for them beside its other bars). This file measures nothing of the stage: the pair's own
 * bar says what that rule left of it, since a bar that the sheet took off the stage has no box, and the top bar
 * reads the answer here (./ModeButtons.tsx): where the pair has given way "Full screen" stands in the top bar,
 * and where the pair stands the top bar has none.
 */

let gaveWay = false
const listeners = new Set<() => void>()

function say(now: boolean): void {
  if (now === gaveWay) return
  gaveWay = now
  listeners.forEach((listener) => listener())
}

function listen(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Kept by the pair's bar: says whether the style sheet has taken it off the stage, as it comes onto the page and
 * whenever its box comes or goes. A bar that is not on the page has not given way: then no bar is (the interface
 * is hidden), or the page has no layout to ask.
 */
export function useSaysWhetherItGaveWay(bar: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const element = bar.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const ask = () => say(element.getClientRects().length === 0)
    ask()
    // Told with the next frame: what the top bar lays out in answer would otherwise land inside the browser's own
    // round of telling observers, which then ends with an error event ("ResizeObserver loop completed…").
    let frame = 0
    const boxChanged = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(ask)
    })
    boxChanged.observe(element)
    return () => {
      cancelAnimationFrame(frame)
      boxChanged.disconnect()
      say(false)
    }
  }, [bar])
}

/** True while the stage's pair is on the page and has given way: read by the top bar. */
export function useStagePairGaveWay(): boolean {
  return useSyncExternalStore(
    listen,
    () => gaveWay,
    () => false,
  )
}
