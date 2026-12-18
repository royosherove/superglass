import { nameKey } from '../model/shapeFilter'
import { READY_STATES } from '../model/shapeState'
import { stateSaid } from './said'

/**
 * The key of the states in use: which words the shapes say of where they stand, and how many shapes say each.
 * Whoever lists the states of a drawing (the outline of a diagram) asks here and compares no word itself.
 */

/** One row of the key: a state and how many shapes have it. */
export interface StateRow {
  /** The word as the first shape that has it writes it, as one line and no longer than a state may be. */
  word: string
  count: number
}

/** The key as it is shown: its first rows, and how many states in use it has no row for. */
export interface StatesKey {
  rows: StateRow[]
  more: number
}

/** How many rows a key shows. */
const MOST_ROWS = 8

/** Where a word stands among the ready ones; behind them all where it is a word of somebody's own. */
function readyPlace(key: string): number {
  const place = READY_STATES.findIndex((ready) => ready === key)
  return place < 0 ? READY_STATES.length : place
}

/**
 * The key for these shapes: a row for each state in use, two states being the same word where their case and
 * their white space alone differ; the ready words first, in their order, then the others from A to Z; eight
 * rows, and how many states more there are. No row where no shape has a state.
 */
export function statesShown(shapes: Iterable<{ state?: string }>): StatesKey {
  const rows = new Map<string, StateRow>()
  for (const { state } of shapes) {
    const word = state === undefined ? '' : stateSaid(state)
    if (word === '') continue
    const key = nameKey(word)
    const row = rows.get(key)
    if (row) row.count += 1
    else rows.set(key, { word, count: 1 })
  }
  const inOrder = [...rows.entries()]
    .sort(([a], [b]) => readyPlace(a) - readyPlace(b) || a.localeCompare(b, 'en'))
    .map(([, row]) => row)
  return { rows: inOrder.slice(0, MOST_ROWS), more: Math.max(0, inOrder.length - MOST_ROWS) }
}
