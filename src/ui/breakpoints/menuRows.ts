import { ofRegistry, present } from '../../scene/overlay/menuRows'
import type { Point } from '../../scene/overlay/menuTarget'
import { useDoc } from '../../store/docStore'
import { breakpointsNow } from '../../store/runDebug'
import type { MenuItem } from '../kit'
import { BREAKPOINT, CLEAR_ALL } from './ids'

/**
 * A breakpoint's rows of the stage's right-click menu, in both interfaces. Every row is its command:
 * its words are the command's title as it stands ("Set a breakpoint", "Clear the breakpoint"), its key the
 * command's, greyed when the command is, left out when it is not registered.
 */

/** "Clear all breakpoints", only while a breakpoint stands anywhere in the drawing: the canvas's menu has this row alone. */
export function clearAllRows(at: Point): MenuItem[] {
  return breakpointsNow(useDoc.getState().doc).size > 0 ? present([ofRegistry(CLEAR_ALL, at)]) : []
}

/** The rows of a shape's menu: the breakpoint of the selected shapes, and the way to clear them all. */
export function breakpointRows(at: Point): MenuItem[] {
  return [...present([ofRegistry(BREAKPOINT, at)]), ...clearAllRows(at)]
}
