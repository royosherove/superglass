import type { EdgeItem } from './types'

/**
 * What a loop can say of itself. A loop is a connector from a shape back to itself; it may say the logic it
 * stands for, "While … is true" or "Calls itself", and then wears that kind's icon in a ring on its line. What
 * is true is the loop's own text, typed as any connector's text is.
 *
 * THE ONE table of the kinds: for each, the word a file keeps (`EdgeItem.logic`), the words a person reads and
 * the id of its drawing in the app's set of icons (src/glyphs). The file's reader, the loop's bar, the commands,
 * the sign on the stage and the operations of the API read it here; nothing else names a kind.
 *
 * It says, it does not run: no run reads this word. In the AI factory the choice of "While … is true" lays,
 * beside the word, what a run does read: a hand-off, its "When" and the shape's laps
 * (src/factory/build/loopRound.ts, for the app's own choice and for an operation alike).
 */
export const LOOP_LOGICS = {
  // Again and again while something holds: two arrows going round.
  while: { words: 'While … is true', drawing: 'repeat' },
  // The shape hands part of its work to itself: an arrow that goes once round and comes back into itself.
  recursive: { words: 'Calls itself', drawing: 'iteration-cw' },
} as const

/** The word a file keeps for a kind. */
export type LoopLogic = keyof typeof LOOP_LOGICS

/** Every kind, in the order a list offers them. */
export const LOOP_LOGIC_KINDS = Object.keys(LOOP_LOGICS) as LoopLogic[]

/** What the choice is called: the button on a loop's bar, the row of the side panel, and the first word of each command. */
export const LOOP_WORD = 'Logic'

/** The words of the choice that takes a loop's logic off. */
export const NOTHING_SAID = 'Nothing said'

/** True for a word of the table: the only values a file or a caller may say as a loop's logic. */
export function isLoopLogic(value: unknown): value is LoopLogic {
  return typeof value === 'string' && Object.hasOwn(LOOP_LOGICS, value)
}

/** A loop: a connector whose two ends are one shape. */
export function isLoop(edge: Pick<EdgeItem, 'source' | 'target'>): boolean {
  return edge.source.nodeId === edge.target.nodeId
}

/**
 * The logic a connector says. Only a loop says one, and only in a word of the table: a line between two shapes
 * says nothing, whatever it holds, and neither does a loop that holds anything else.
 */
export function loopLogicOf(edge: Pick<EdgeItem, 'source' | 'target' | 'logic'>): LoopLogic | undefined {
  return isLoop(edge) && isLoopLogic(edge.logic) ? edge.logic : undefined
}
