import { statesShown } from '../../cornerMark/key'
import { nameKey, sameName } from '../../model/shapeFilter'
import { READY_STATES, stateOf } from '../../model/shapeState'
import { stateTyped } from '../inspector/edits'
import { NO_STATE } from '../inspector/stateWords'

/**
 * The rows of the menu "Set state…", from the states that a drawing uses, the selected shapes and what is typed:
 * "None", the ready states, the other words of the drawing; a typing narrows them, and a typed word that no row
 * says is one more row. Pure. Sixteen rows at the most: "None", the five ready states, the words of the key of
 * the drawing (`statesShown`: eight at the most), the state of the selection where the key has no row for it,
 * and the typed word.
 */
export type StateMenuRow = { kind: 'none'; ticked: boolean } | { kind: 'state'; word: string; ticked: boolean } | { kind: 'typed'; word: string }

/** What the menu shows: its rows, and which of them is lit until an arrow moves. */
export interface StateMenu {
  rows: StateMenuRow[]
  lit: number
}

const says = (words: readonly string[], word: string): boolean => words.some((other) => sameName(other, word))

/**
 * The states that the menu offers for a drawing: the ready ones in their order, then the words of the key of
 * the drawing that are no ready word, each once. A state that reads "None" is not offered: the row of that name
 * takes a state off. One walk of the shapes.
 */
export function statesOffered(shapes: Iterable<{ state?: string }>): string[] {
  const taken = [...READY_STATES, NO_STATE]
  return [...READY_STATES, ...statesShown(shapes).rows.map((row) => row.word).filter((word) => !says(taken, word))]
}

/**
 * The rows for these offered states (`statesOffered`), the selected shapes and what is typed. A row is ticked
 * where every selected shape says its word, "None" where none of them has a state. Lit at first is the ticked
 * state, else the first ready one; after a typing the first state it finds, else the typed word: "None" is lit
 * only where it is the only row, so that Enter takes no state off by a word half typed.
 */
export function stateMenuRows(offered: readonly string[], selected: readonly { state?: string }[], typed: string): StateMenu {
  const inUse = statesShown(selected).rows
  const all = inUse.length === 1 && inUse[0].count === selected.length ? inUse[0].word : undefined
  const words = all === undefined || says(offered, all) || sameName(all, NO_STATE) ? offered : [...offered, all]
  const none: StateMenuRow = { kind: 'none', ticked: selected.length > 0 && inUse.length === 0 }
  const row = (word: string): StateMenuRow => ({ kind: 'state', word, ticked: all !== undefined && sameName(all, word) })

  const narrowing = stateOf(typed)
  if (narrowing === undefined) {
    const rows = [none, ...words.map(row)]
    const ticked = rows.findIndex((each) => each.kind === 'state' && each.ticked)
    return { rows, lit: ticked < 0 ? 1 : ticked }
  }
  const holds = (word: string): boolean => nameKey(word).includes(nameKey(narrowing))
  const rows = [...(holds(NO_STATE) ? [none] : []), ...words.filter(holds).map(row)]
  const own = stateTyped(typed)?.state
  if (own !== undefined && !says(words, own)) rows.push({ kind: 'typed', word: own })
  return { rows, lit: Math.max(0, rows.findIndex((each) => each.kind !== 'none')) }
}
