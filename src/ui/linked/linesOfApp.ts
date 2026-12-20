import { MAX_SHOWN } from '../chrome/toastTiming'

/**
 * THE LINES OF THE APP AS THE PAGE DRAWS THEM (../Toasts.tsx), read from the page. They lie over an open dialog
 * and let a pointer through, and the app shows `MAX_SHOWN` of them at the most.
 */

/** A line of the app on the page. */
const LINE = '.chrome-toast'

/** A box of the window, as an element tells its own. */
export type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>

/** Whether a line of the app shares a place with `box`. */
export function aLineLiesOver(box: Box): boolean {
  return [...document.querySelectorAll(LINE)].some((line) => {
    const at = line.getBoundingClientRect()
    return box.left < at.right && at.left < box.right && box.top < at.bottom && at.top < box.bottom
  })
}

/**
 * Whether the app already shows as many lines as it shows at once, each of them waiting to be closed. One more
 * line that goes by itself would make way for them at once, unseen (`overflow` of ../chrome/toastTiming.ts).
 */
export function linesAreFull(): boolean {
  return document.querySelectorAll(`${LINE}[data-sticky]:not([data-leaving])`).length >= MAX_SHOWN
}
