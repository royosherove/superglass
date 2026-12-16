/*
 * WHAT PLAY SAYS WHERE IT HAS NOTHING TO PLAY, the same words in both interfaces. Play plays what travels along
 * connectors and the small arrowheads that travel along loops, in both views.
 */

/** Nothing would travel: no connector joins two shapes and no loop is drawn. */
export const NOTHING_TO_PLAY = 'Nothing to play yet: connect two shapes, or add a loop.'
/** Loops are all there is to play, and the system asks for less motion, so nothing travels round them. */
export const LESS_MOTION_HOLDS_LOOPS = 'Motion is reduced on this computer, so nothing travels round a loop.'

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
