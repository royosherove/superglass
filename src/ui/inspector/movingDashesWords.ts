/*
 * The words of the row that makes the dashes of a connector move or stand: its name, its two choices, and what
 * it says of a line whose movement is set and that stands all the same.
 */

/** The name of the row. */
export const MOVING_DASHES = 'Moving dashes'

/** The choice that leaves the dashes where they are. */
export const DASHES_STAND = 'Off'

/** The choice that makes the dashes travel along the line. */
export const DASHES_MOVE = 'On'

/** Said of a line whose movement is one that this build draws for no line. */
export const MOVEMENT_NOT_DRAWN = 'A movement is set that this version does not draw.'

/** Said of a line that is set to move and has neither dashes nor dots. */
export const NO_DASHES_TO_MOVE = 'A solid line has no dashes to move.'
