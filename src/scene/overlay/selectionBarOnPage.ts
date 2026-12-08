import type { Box } from '../../ui/kit/placement'

/** The toolbar over a selection, as the page names it (ui/SelectionToolbar.tsx). */
const TOOLBAR = '.seltool'

let stood: Box | null = null

const boxOf = ({ left, top, width, height }: DOMRect): Box => ({ left, top, width, height })
const sameBox = (a: Box, b: Box): boolean => a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height

/** Whether a thing of the page is the toolbar of the selection, or stands on it. */
export function isOnSelectionBar(thing: EventTarget | null): boolean {
  return thing instanceof Element && thing.closest(TOOLBAR) !== null
}

/**
 * Where the toolbar of the selection stands in the window now, or null while none stands in sight: off the page,
 * hidden for want of room, or still waiting to be told its place for a selection just made (the marks that
 * ui/inspector/useFollowSelection.ts writes on it). Asked again while the toolbar has not moved it hands the very
 * same box, so that it can be read as a store's value.
 */
export function selectionBarOnPage(): Box | null {
  const bar = document.querySelector<HTMLElement>(TOOLBAR)
  const now = bar?.dataset.placed === 'true' && bar.dataset.waits === 'false' ? boxOf(bar.getBoundingClientRect()) : null
  if (!(now && stood && sameBox(now, stood))) stood = now
  return stood
}
