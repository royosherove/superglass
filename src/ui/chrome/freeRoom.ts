import { useLayoutEffect } from 'react'
import type { RefObject } from 'react'

/**
 * THE ROOM THE TOP BAR LEAVES FREE, and the one rule of what stands in it.
 *
 * The bar's two sides share the room the diagram's name leaves, so wherever its right side is the wider the
 * left one has room to spare, between the menus and the name. A cell at the end of the left side is that room
 * and nothing else: it adds nothing to the bar's own sums (chrome.css), so every control of the bar stands
 * where it stands without the cell, to the pixel, whatever the cell holds.
 *
 * WHAT STANDS IN THE ROOM IS THE FIRST THING OF THE BAR TO GIVE WAY: it is laid in the roomiest of its forms
 * that the room holds whole, and in its last form where the room holds none of them (that form is its
 * owner's least: one the gap before the name can hold, so that it is never left out).
 *
 * How wide a form is only the browser knows, so each is laid out and measured, as the bar measures its own
 * words (./wholeWords.ts): no width is written down, and a form is right for any wording and any font.
 */

/** Marked on the room with the form its thing is laid in; the thing's own sheet draws each form. */
export const FORM = 'data-form'

function widthOf(element: Element): number {
  return element.getBoundingClientRect().width
}

/**
 * Lays what stands in `room` in the first of `forms` (the roomiest first) that the room holds whole, else in
 * the last. Safe to call as often as anything changes: the answer depends only on the layout.
 */
export function fitFreeRoom(room: HTMLElement, forms: readonly string[]): void {
  const thing = room.firstElementChild
  for (const form of forms) {
    room.setAttribute(FORM, form)
    if (thing === null || widthOf(thing) <= widthOf(room) + 0.01) return
  }
}

/**
 * Keeps the thing fitted. The room is what the bar leaves, whatever the bar does (its width, its menus, its
 * name, the words beside it, its buttons), so the room alone is watched; and a font that arrives changes how
 * wide a form is. The room's width does not follow the form it holds, so this cannot loop.
 */
export function useFreeRoom(room: RefObject<HTMLElement | null>, forms: readonly string[]): void {
  useLayoutEffect(() => {
    const element = room.current
    if (!element) return
    const fit = () => fitFreeRoom(element, forms)
    fit()
    // Nothing to measure in a page without layout.
    if (typeof ResizeObserver === 'undefined') return

    const resized = new ResizeObserver(fit)
    resized.observe(element)
    const fonts = document.fonts
    fonts?.addEventListener('loadingdone', fit)
    return () => {
      resized.disconnect()
      fonts?.removeEventListener('loadingdone', fit)
    }
  }, [room, forms])
}
