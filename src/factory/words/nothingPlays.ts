/*
 * WHAT PLAY SAYS WHERE IT HAS NOTHING TO PLAY, the same words in both interfaces. Play plays what travels along
 * connectors and, in the 2D view, the small arrowheads that travel round loops.
 */

/** Nothing would travel: no connector joins two shapes and no loop is drawn. */
export const NOTHING_TO_PLAY = 'Nothing to play yet: connect two shapes, or add a loop.'
/** Loops are all there is to play, and the 3D view draws none. */
export const LOOPS_PLAY_IN_2D = 'Loops play in the 2D view: switch to it first.'
/** Loops are all there is to play, and the system asks for less motion, so nothing travels round them. */
export const LESS_MOTION_HOLDS_LOOPS = 'Motion is reduced on this computer, so nothing travels round a loop.'
