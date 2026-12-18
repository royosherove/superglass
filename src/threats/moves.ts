import type { Flow } from './crossings'

/**
 * How a flow moves between the levels of trust, as a sentence says it of one flow and of several. The one place
 * of these words: whatever says a move reads them here.
 */
const WORDS = {
  falls: { one: 'falls into more trust', several: 'fall into more trust' },
  climbs: { one: 'climbs out', several: 'climb out' },
  stays: { one: 'stays on its level', several: 'stay on their level' },
} as const satisfies Record<Flow['move'], { one: string; several: string }>

/** How one flow moves, as a sentence says it. */
export const moveSaid = (move: Flow['move']): string => WORDS[move].one

/** The moves in the order in which a sentence says them, each with its words. */
export const MOVES: readonly { move: Flow['move']; one: string; several: string }[] = (Object.keys(WORDS) as Flow['move'][]).map((move) => ({ move, ...WORDS[move] }))
