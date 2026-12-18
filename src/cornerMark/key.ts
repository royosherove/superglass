import { oneLine } from '../model/line'
import { nameKey } from '../model/shapeFilter'
import { READY_STATES, STATE_MAX_LENGTH } from '../model/shapeState'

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

/** A state as it is set into other words: one line with no mark that turns the direction of a text, cut where a state ends. */
function said(state: string): string {
  let kept = ''
  for (const mark of oneLine(state)) {
    if (kept.length + mark.length > STATE_MAX_LENGTH) break
    kept += mark
  }
  return kept
}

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
    const word = state === undefined ? '' : said(state)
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
