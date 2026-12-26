/** The words of "Stop pulsing and moving" (./motionHeldSwitch.ts): each stands here once, where a browser case reads it too. */

export const MOTION_HELD_COMMAND = 'view.stopMoving'
export const MOTION_HELD_TITLE = 'Stop pulsing and moving'
export const MOTION_HELD_HINT = 'Dashes and glows hold still'

/** What the switch says once it is turned. */
export const MOTION_HELD_SWITCHED = {
  held: `Moving dashes and pulsing glows hold still on this page. “${MOTION_HELD_TITLE}” again starts them.`,
  moving: 'Dashes and glows move again.',
}

/** Why the row is greyed where the system asks for less motion: every line stands there already. */
export const SYSTEM_REDUCES_MOTION = 'Your system reduces motion'
