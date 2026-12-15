/**
 * The ids of a breakpoint's four commands (./commands.ts), apart from the commands themselves: the stage's menu
 * names its rows by them and must not bring the runtime of a run along to do it.
 */

/** "Set a breakpoint" or "Clear the breakpoint", on the selected shapes. */
export const BREAKPOINT = 'debug.breakpoint'
/** "Clear all breakpoints". */
export const CLEAR_ALL = 'debug.breakpoints.clearAll'
/** "Jump to the next breakpoint". */
export const TO_BREAKPOINT = 'debug.toBreakpoint'
/** "Back to the breakpoint". */
export const BACK_TO_BREAKPOINT = 'debug.backToBreakpoint'
