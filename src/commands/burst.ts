import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'

/**
 * Stepping commands (nudge, spread, text size, lift…) are pressed many times in a row. Each press is a
 * document edit, but twenty presses should not take twenty undos: presses of the same kind that follow one
 * another within a short pause fold into a single undo step.
 *
 * This is done without holding a gesture open between presses (`begin()` … a timer … `commit()`), because
 * anything else that ran in that pause would be swallowed into the gesture, and an undo would revert the
 * burst and one more step. Instead the first press records history as usual and the following presses
 * amend the document without adding to it, for as long as the document is still exactly the one the
 * previous press left behind.
 */

/** Presses further apart than this start a new undo step. */
export const BURST_PAUSE_MS = 600

let last: { key: string; doc: ArchDocument; at: number } | null = null

/**
 * Applies an edit that belongs to a burst.
 * @param key identifies what is being stepped and on what (same key = same burst)
 * @param fromPhaseOn the store's word for an edit that counts from the phase in hand on, handed on as it is
 * @returns true when the document changed
 */
export function applyBurst(key: string, recipe: (draft: ArchDocument) => void, fromPhaseOn = false): boolean {
  const store = useDoc.getState()
  const before = store.doc
  const now = performance.now()
  const continues =
    last !== null && last.key === key && last.doc === before && now - last.at <= BURST_PAUSE_MS && store.past.length > 0
  store.apply(recipe, { fromPhaseOn, ...(continues ? { history: false } : {}) })
  const after = useDoc.getState().doc
  if (after === before) return false
  last = { key, doc: after, at: now }
  return true
}

/** Forgets the burst in progress, so the next press starts a new undo step (used by tests). */
export function endBurst(): void {
  last = null
}
