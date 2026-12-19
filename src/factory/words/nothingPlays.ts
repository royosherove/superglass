/*
 * WHAT PLAY SAYS WHERE IT HAS NOTHING TO PLAY, the same words in both interfaces. Play plays what travels along
 * connectors and the small arrowheads that travel along loops, in both views.
 */

/** Nothing would travel: no connector joins two shapes and no loop is drawn. */
export const NOTHING_TO_PLAY = 'Nothing to play yet: connect two shapes, or add a loop.'
/** Loops are all there is to play, and the system asks for less motion, so nothing travels round them. */
export const LESS_MOTION_HOLDS_LOOPS = 'Motion is reduced on this computer, so nothing travels round a loop.'

/**
 * What an agent that asked a tab to play is told, after the word of its answer, where Play made no run: the
 * flows of the drawing play alone instead, as one wave of dots that ends when its last dot has arrived.
 */
export const FLOWS_PLAYED_ONCE = 'The flows of this drawing play once, as dots along its connectors, then end by themselves, and no run was made: no piece of work would take a step.'
/** The same where the dots play on until they are paused: a drawing in which a band of a Sankey plays, by its amounts. */
export const FLOWS_PLAYED_ALONE = 'The flows of this drawing play, as dots along its connectors, and no run was made: no piece of work would take a step.'
/** The same where no connector carries data and the loops are all that plays. */
export const LOOPS_PLAYED_ALONE = 'The loops of this drawing play, as arrowheads round them, and no run was made: no piece of work would take a step.'

/** A run that goes by the clock, and the system asks for less motion: the head of what Play says there. */
const LESS_MOTION_HOLDS_PLAY = 'Motion is reduced on this computer, so nothing plays by itself.'

/**
 * What Play says in a run that goes by the clock where the system asks for less motion: the ways on that play
 * nothing. With `null`, stepping and the scrubber. While the jump to the next breakpoint can run, the jump is the
 * third, in the words of its command's title, followed by its key in brackets where it has one that works now.
 */
export function lessMotionHoldsPlay(jump: { key: string | undefined } | null): string {
  if (jump === null) return `${LESS_MOTION_HOLDS_PLAY} Step through it, or drag the scrubber.`
  const key = jump.key === undefined ? '' : ` (${jump.key})`
  return `${LESS_MOTION_HOLDS_PLAY} Step through it, drag the scrubber, or jump to the next breakpoint${key}.`
}
