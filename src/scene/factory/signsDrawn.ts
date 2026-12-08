import { OUTCOME_SIGNS } from '../../factory/words/lineSigns'

/**
 * What the last drawing of the stage drew of the signs of the connectors: the outcomes whose ring it drew, each
 * once. `ConnectorTags.tsx` says it as it lays a drawing out. For the legend, which names what the stage DREW,
 * never what the document holds: a connector with an end on a hidden layer, one that "show only" leaves out or
 * one under a solid sheet wears no ring, and its outcome is not named. The tile of a kind of work is named by
 * the word over it: nothing reads the blocks. And nothing reads where a sign stands: no name and no title moves
 * for a sign (`signRules.ts`).
 */

const NONE: readonly string[] = Object.freeze([])
let drawn: readonly string[] = NONE
const listeners = new Set<() => void>()

/** Where the table has each outcome: the list is in that order whatever order the stage drew the rings in. */
const ROW: ReadonlyMap<string, number> = new Map(Object.keys(OUTCOME_SIGNS).map((name, row) => [name, row]))

/** The table's own order; any other name (one a person typed) after them, by the alphabet. */
function inTableOrder(a: string, b: string): number {
  const rowA = ROW.get(a) ?? ROW.size
  const rowB = ROW.get(b) ?? ROW.size
  if (rowA !== rowB) return rowA - rowB
  return a < b ? -1 : a > b ? 1 : 0
}

/**
 * The outcomes whose ring the last drawing drew, each once, in the table's order. The same object from one
 * drawing to the next: it is another one only when what was drawn changed.
 */
export function signsDrawn(): readonly string[] {
  return drawn
}

/** Calls `listener` whenever `signsDrawn` answers another list; answers how to stop. */
export function watchSignsDrawn(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Said by `ConnectorTags.tsx` as it lays a drawing out, and with nothing when no ring is on the stage: the outcome of every ring that drawing drew. */
export function noteSignsDrawn(outcomes: Iterable<string>): void {
  const next = [...new Set(outcomes)].sort(inTableOrder)
  if (next.length === drawn.length && next.every((name, at) => name === drawn[at])) return
  drawn = next.length === 0 ? NONE : Object.freeze(next)
  for (const listener of [...listeners]) listener()
}
