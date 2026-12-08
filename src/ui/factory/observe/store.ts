import { create } from 'zustand'
import { LOOK_ORDER } from '../../../factory/observe'
import type { Look, LookCallout } from '../../../factory/observe'
import { saveJson, savedFields } from '../../../store/browserMemory'
import { OBSERVE_KEY, observeStart, REMEMBERED_FIELDS, REMEMBERED_STARTS } from './start'
import type { Remembered } from './start'

/**
 * What only the Observe view needs to know (docs/design/ai-factory-observe.md, 6.1; the core's 4.4): how the run
 * is being looked at, and what is in hand in it. Nothing here is in the document, and nothing here is undone.
 *
 * Read it with `useObserve`. Change it through `actions.ts`, which is what the commands, the keys and the clicks
 * call; the dock sets `zoom` and `offset` itself, as it draws them. `reading.ts` keeps it in step with the run.
 */

export type { Look }

/**
 * How the list of all work is ordered (docs/design/ai-factory-spec.md, 11.3): failures first, the slowest first,
 * or the costliest first. The view's own: the list is the engine's (`reader.cases()`), put in order by
 * `orderCases` of reading.ts.
 */
export type WorkOrder = 'failures' | 'slowest' | 'costliest'

/** What the length of a bar means. (Tokens are a column of the dock, not a way of drawing the bars.) */
export type BarsShow = 'time' | 'cost'
/** The two, in the order "Bars show" goes round. */
export const BARS: readonly BarsShow[] = ['time', 'cost']

export interface ObserveState {
  /** The list of all work, or the trace of the one that is followed. Always 'one' when the run has one piece of work. */
  scope: 'all' | 'one'
  bars: BarsShow
  look: Look
  order: WorkOrder
  fold: boolean
  captions: boolean
  /** The row in hand: a row of the trace of that piece of work. In the list it is the piece of work's own row. */
  picked: { case: number; row: string } | null
  /** What the tab's third section shows when both exist: the picked row, or the selection on the stage. */
  detail: 'row' | 'selection'
  /** Rows opened or closed by hand, by the row's place (V9). Everything else follows the rule of 6.4. */
  open: Record<string, boolean>
  /** The list narrowed by a finding's "Show": these pieces of work, why in words, and the callout that goes with it. */
  narrowed: { cases: number[]; say: string; callout: LookCallout | null } | null
  /** The bars: 1 = everything fits. And how far along they are scrolled, in the unit of `bars`. */
  zoom: number
  offset: number
  /** Goes up whenever what the view reads of the run may have changed: select it to draw again. */
  revision: number
}

/** Every order there is: a new one that is not listed here does not compile. */
const ORDERS: Readonly<Record<WorkOrder, true>> = { failures: true, slowest: true, costliest: true }

/** What this browser remembers, each field by itself: one that is missing, or that this build does not know, starts as new. */
function remembered(): Remembered {
  const kept = { ...REMEMBERED_STARTS }
  const saved = savedFields(OBSERVE_KEY)
  if (saved === null) return kept
  const { bars, look, order, fold, captions } = saved
  if (typeof bars === 'string' && (BARS as readonly string[]).includes(bars)) kept.bars = bars as BarsShow
  // Only a look that is offered: one that was taken out of the order since is not come back to.
  if (typeof look === 'string' && (LOOK_ORDER as readonly string[]).includes(look)) kept.look = look as Look
  if (typeof order === 'string' && Object.hasOwn(ORDERS, order)) kept.order = order as WorkOrder
  if (typeof fold === 'boolean') kept.fold = fold
  if (typeof captions === 'boolean') kept.captions = captions
  return kept
}

/** The store as it is when the view is first opened in this browser session: what is remembered, and nothing in hand. */
export function initialObserve(): ObserveState {
  return { ...observeStart(), ...remembered() }
}

export const useObserve = create<ObserveState>()(() => initialObserve())

/* Whoever changes one of the remembered fields, and however, it is kept: the store is the one place that knows. */
useObserve.subscribe((state, before) => {
  if (REMEMBERED_FIELDS.every((field) => state[field] === before[field])) return
  const { bars, look, order, fold, captions } = state
  saveJson(OBSERVE_KEY, { bars, look, order, fold, captions } satisfies Remembered)
})
