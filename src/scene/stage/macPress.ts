import { IS_MAC } from '../../commands/registry'

/**
 * Ctrl + press on a Mac: the system's right click, made with the LEFT button (the easy right press on a track
 * pad). The stage's own left press turns it away (`isPrimaryPress` of ../interaction/pointer.ts), so here it
 * is treated as the right button is: dragged it moves the view, let go in place it opens the menu.
 */
export function macCtrlPress(e: { button: number; ctrlKey?: boolean }): boolean {
  return IS_MAC && e.button === 0 && e.ctrlKey === true
}
