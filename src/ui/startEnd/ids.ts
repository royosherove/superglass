import type { Which } from '../../startEnd/points'

/**
 * The ids of the commands of a start point and an end point (./commands.ts), apart from the commands
 * themselves: the stage's menu names its rows by them.
 */

/** "Set start point" or "Remove start point", on the selected shapes. */
export const START_POINT = 'startEnd.start'
/** "Set end point" or "Remove end point", on the selected shapes. */
export const END_POINT = 'startEnd.end'

/** The command of each point, the start's first: the order of the menu's two rows. */
export const POINT_COMMANDS: ReadonlyArray<readonly [id: string, which: Which]> = [
  [START_POINT, 'start'],
  [END_POINT, 'end'],
]
