import { create } from 'zustand'
import type { StoreApi, UseBoundStore } from 'zustand'
import type { TableSort } from '../../../extend/view/types'
import { browserKey, readItem, writeItem } from '../../../store/browserMemory'
import { isAddedView } from '../../../store/uiStore'

/**
 * What a person chose in the views that were added: ONE store for every described view (the plan of "extend",
 * section 3; the brief's "one store for every described view"). For each view, by its id: how each of its
 * tables is sorted, and which of its rows are unfolded. Kept in this browser under its own key (`KEY`).
 *
 * Nothing here is in the document, and nothing here is undone. What is read back from the browser is not ours
 * to trust: every value is checked and capped, and what this build does not know starts as new.
 */

export interface AddedChoices {
  /** How each table is sorted, by the block's key ("dock.0"). */
  sorts: Record<string, TableSort>
  /** The rows that are unfolded in each table, by the block's key. */
  open: Record<string, readonly string[]>
}

export interface AddedState {
  views: Record<string, AddedChoices>
  /** Sorts a view's table by a field. */
  sortTable(view: string, block: string, sort: TableSort): void
  /** Unfolds or folds a row of a view's table. */
  fold(view: string, block: string, row: string, open: boolean): void
  /** Forgets what was chosen in a view: when it is taken out. */
  forget(view: string): void
}

const KEY = browserKey('added')

/** What is taken back from the browser at the most. */
const MOST_VIEWS = 40
const MOST_BLOCKS = 9
const MOST_ROWS = 200
const LONGEST = 200

const usable = (value: unknown): value is string => typeof value === 'string' && value !== '' && value.length <= LONGEST

/** A block's key: "dock.0" to "panel.5". */
const isBlockKey = (value: string): boolean => /^(dock|panel)\.\d$/.test(value)

const NONE: AddedChoices = Object.freeze({ sorts: Object.freeze({}), open: Object.freeze({}) })

function entries(saved: unknown, most: number): Array<[string, unknown]> {
  if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) return []
  return Object.entries(saved)
    .filter(([key]) => Object.hasOwn(saved, key))
    .slice(0, most)
}

function choicesOf(saved: unknown): AddedChoices | null {
  if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) return null
  const { sorts, open } = saved as Record<string, unknown>
  const out: AddedChoices = { sorts: {}, open: {} }
  for (const [key, value] of entries(sorts, MOST_BLOCKS)) {
    if (!isBlockKey(key) || typeof value !== 'object' || value === null) continue
    const { by, descending } = value as Record<string, unknown>
    if (usable(by) && typeof descending === 'boolean') out.sorts[key] = { by, descending }
  }
  for (const [key, value] of entries(open, MOST_BLOCKS)) {
    if (!isBlockKey(key) || !Array.isArray(value)) continue
    const rows = [...new Set(value.filter(usable))].slice(0, MOST_ROWS)
    if (rows.length > 0) out.open[key] = rows
  }
  return Object.keys(out.sorts).length + Object.keys(out.open).length > 0 ? out : null
}

/** What this browser remembers; empty where nothing is kept, the storage is not there, or what is kept is not what this build keeps. */
function remembered(): Record<string, AddedChoices> {
  const views: Record<string, AddedChoices> = {}
  try {
    const saved: unknown = JSON.parse(readItem(KEY) ?? 'null')
    const kept = typeof saved === 'object' && saved !== null ? (saved as Record<string, unknown>).views : null
    for (const [id, value] of entries(kept, MOST_VIEWS)) {
      // An added view's id as the app has it: nothing else is a key of this store.
      if (!isAddedView(id)) continue
      const choices = choicesOf(value)
      if (choices !== null) views[id] = choices
    }
  } catch {
    /* what was kept is not what this build keeps */
  }
  return views
}

function remember(views: Record<string, AddedChoices>): void {
  writeItem(KEY, JSON.stringify({ views }))
}

export const useAdded: UseBoundStore<StoreApi<AddedState>> = create<AddedState>()((set) => ({
  views: remembered(),
  sortTable: (view, block, sort) =>
    set((state) => {
      if (!isAddedView(view) || !isBlockKey(block)) return state
      const was = state.views[view] ?? NONE
      return { views: { ...state.views, [view]: { ...was, sorts: { ...was.sorts, [block]: { by: sort.by, descending: sort.descending } } } } }
    }),
  fold: (view, block, row, open) =>
    set((state) => {
      if (!isAddedView(view) || !isBlockKey(block) || !usable(row)) return state
      const was = state.views[view] ?? NONE
      const rows = was.open[block] ?? []
      if (rows.includes(row) === open) return state
      const next = open ? [...rows, row].slice(-MOST_ROWS) : rows.filter((one) => one !== row)
      return { views: { ...state.views, [view]: { ...was, open: { ...was.open, [block]: next } } } }
    }),
  forget: (view) =>
    set((state) => {
      if (!Object.hasOwn(state.views, view)) return state
      const { [view]: _gone, ...rest } = state.views
      return { views: rest }
    }),
}))

useAdded.subscribe((state, before) => {
  if (state.views !== before.views) remember(state.views)
})

/** What was chosen in a view; the same empty answer for a view nothing was chosen in. */
export function choicesFor(views: Record<string, AddedChoices>, view: string): AddedChoices {
  return Object.hasOwn(views, view) ? views[view] : NONE
}

/** For tests: what the browser keeps, read again as the store reads it when the page loads. */
export function rememberedChoices(): Record<string, AddedChoices> {
  return remembered()
}
