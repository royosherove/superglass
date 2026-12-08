import type { Look } from '../../../factory/observe'
import { browserKey } from '../../../store/browserMemory'
import type { BarsShow, ObserveState, WorkOrder } from './store'

/**
 * How the Observe view starts (docs/design/ai-factory-observe.md, 7.7), and what of that this browser remembers,
 * under which key. The store lays what is remembered over the start (store.ts), the view's opening puts back
 * what the address borrowed of it (index.ts), and the folder's tests put the store back to the start.
 *
 * It stands beside the store and not in it: the store's own test holds, name by name, what store.ts exports.
 */

/** Under what this browser keeps what it remembers of the view. The rest is the session's (4.9). */
export const OBSERVE_KEY = browserKey('observe')

export interface Remembered {
  bars: BarsShow
  look: Look
  order: WorkOrder
  fold: boolean
  captions: boolean
}

/** The remembered fields as the view starts (7.7); the whole start is `observeStart`. */
export const REMEMBERED_STARTS: Readonly<Remembered> = { bars: 'time', look: 'all', order: 'failures', fold: true, captions: false }

/** Everything this browser remembers of the view: a change to any of these fields makes the store write all of them. */
export const REMEMBERED_FIELDS = Object.keys(REMEMBERED_STARTS) as ReadonlyArray<keyof Remembered>

/** The store in a browser that remembers nothing: how the view starts, and nothing in hand. */
export function observeStart(): ObserveState {
  return {
    scope: 'all',
    ...REMEMBERED_STARTS,
    picked: null,
    detail: 'row',
    open: {},
    narrowed: null,
    zoom: 1,
    offset: 0,
    revision: 0,
  }
}
