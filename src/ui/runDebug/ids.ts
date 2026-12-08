/**
 * The ids of the commands that step a piece of work through a run as a debugger steps through code
 * (./commands.ts), for whatever names one without loading the commands: the card's buttons, the playback bar's
 * button, the tests. The breakpoint's three are named in ../breakpoints/ids.ts.
 */
export const STEP_OVER = 'debug.over'
export const STEP_INTO = 'debug.into'
export const STEP_OUT = 'debug.out'
export const STEP_BACK = 'debug.back'
export const STEP_CARD = 'debug.card'
export const POV = 'debug.pov'
