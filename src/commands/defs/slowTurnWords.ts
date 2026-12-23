/** The words of "Open with a slow turn" (./slowTurnSwitch.ts): each stands here once, where a browser case reads it too. */

export const SLOW_TURN_COMMAND = 'view.startView.slowTurn'
export const SLOW_TURN_TITLE = 'Open with a slow turn'

/** What the switch says once it is turned. */
export const TURN_SWITCHED = {
  on: 'This drawing now turns once round each time it is opened. A press or a key stops the turn.',
  off: 'This drawing now opens still.',
}

/** Why the row is greyed inside a shape. */
export const NO_TURN_INSIDE = 'Only the drawing itself opens with a slow turn, not a diagram inside a shape'
/** Why it is greyed where no view is the start view, with the title of the command that makes one. */
export const noStartView = (setsOne: string): string => `This drawing has no start view: “${setsOne}” makes one`
/** Why it is greyed on a flat start view, with the same title. */
export const flatStartView = (setsOne: string): string => `A flat view does not turn: use “${setsOne}” in 3D`
