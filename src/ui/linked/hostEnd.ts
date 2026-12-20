import { aLineLiesOver } from './linesOfApp'
import type { Box } from './linesOfApp'

/**
 * THE END OF A HOST'S NAME, IN VIEW. A long name breaks over several rows, and its last labels say whose host it
 * is. Where the body of a dialog scrolls, those rows may lie outside what a person sees of it. They may also lie
 * outside what a person sees of the window, where the page is pinched larger, or under something of the page
 * that lies over the dialog.
 */

/**
 * What was found of the end of a host's name. `shown`: a person sees it. `brought`: they did not, and it was
 * brought into view. `no-room`: it does not fit into what they see. `covered`: something of the page lies over it.
 */
export type HostEnd = 'shown' | 'brought' | 'no-room' | 'covered'

/** What scrolls `el`: the nearest thing around it whose content moves up and down. */
function scrollerOf(el: Element): Element | null {
  for (let around = el.parentElement; around; around = around.parentElement) {
    const overflow = getComputedStyle(around).overflowY
    if (overflow === 'auto' || overflow === 'scroll') return around
  }
  return null
}

/** Whether the foot of `el` lies under the foot of what a person sees of the body that scrolls it. */
export function endsBelowView(el: Element | null): boolean {
  const view = el && scrollerOf(el)
  return !!el && !!view && el.getBoundingClientRect().bottom > view.getBoundingClientRect().bottom + 1
}

/** The end of the name as it lies in the window: the last row of `host`, and everything down to the foot of `block`. */
function endOf(host: Element, block: Element): Box {
  const name = host.getBoundingClientRect()
  // The last row of the name with the padding under it: two font sizes, or the whole line where it is lower.
  const row = Math.min(name.height, 2 * (parseFloat(getComputedStyle(host).fontSize) || 0))
  return { left: name.left, right: name.right, top: name.bottom - row, bottom: block.getBoundingClientRect().bottom }
}

/** Whether `end` lies in what a person sees of the body that scrolls it, from top to foot. */
function inBody(end: Box, view: Element): boolean {
  const seen = view.getBoundingClientRect()
  return end.top >= seen.top - 1 && end.bottom <= seen.bottom + 1
}

/** Whether `end` lies in what a person sees of the window: a page that is pinched larger shows a part of it. Not every page tells. */
function inWindow(end: Box): boolean {
  const seen = window.visualViewport
  if (!seen) return true
  return end.top >= seen.offsetTop - 1 && end.bottom <= seen.offsetTop + seen.height + 1 && end.left >= seen.offsetLeft - 1 && end.right <= seen.offsetLeft + seen.width + 1
}

/** How far apart the places lie at which `uncovered` looks, in CSS pixels: a row of letters is not lower. */
const LOOKS_EVERY = 12

/**
 * Whether nothing of the page lies over `end`: no line of the app shares a place with it, and at every place
 * looked at a pointer would meet `block` or what it holds. Not every page tells what a pointer would meet.
 */
function uncovered(end: Box, block: Element): boolean {
  if (aLineLiesOver(end)) return false
  if (typeof document.elementFromPoint !== 'function') return true
  for (let y = end.top + 1; y < end.bottom; y += LOOKS_EVERY) {
    for (let x = end.left + 1; x < end.right; x += LOOKS_EVERY) {
      const met = document.elementFromPoint(x, y)
      if (met === null || !block.contains(met)) return false
    }
  }
  return true
}

/**
 * Whether a person sees the end of a host's name: the last row of `host`, and everything down to the foot of
 * `block`, which holds the name and what is said of it. Where they do not, the body scrolls until the foot of the
 * block stands at the foot of what is in view, and what a pinch shows of the window moves to the block.
 */
export function hostEndSeen(host: Element | null, block: Element | null): HostEnd {
  const view = block && scrollerOf(block)
  if (!host || !block || !view) return 'shown'
  const end = endOf(host, block)
  if (inBody(end, view) && inWindow(end)) return uncovered(end, block) ? 'shown' : 'covered'
  if (!inBody(end, view)) view.scrollTop += end.bottom - view.getBoundingClientRect().bottom
  if (!inWindow(endOf(host, block))) block.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  const brought = endOf(host, block)
  return inBody(brought, view) && inWindow(brought) ? 'brought' : 'no-room'
}
