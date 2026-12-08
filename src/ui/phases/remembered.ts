import type { ID } from '../../model/types'
import { browserKey, readTabItem, writeTabItem } from '../../store/browserMemory'

/**
 * THE PHASE IN HAND IS KEPT FOR THIS TAB, by the drawing's id: a reload, and a diagram's tab that is come back
 * to, show the phase that was in hand. It is a way of looking: never in the document, never undone, never in a
 * file. The drawings looked at last are kept, `KEPT_MOST` of them. This file alone reads and writes the key.
 */

export const PHASE_KEY = browserKey('phase.v1')
const KEPT_MOST = 20

type Kept = [drawing: ID, phase: ID]

function kept(): Kept[] {
  try {
    const parsed: unknown = JSON.parse(readTabItem(PHASE_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((row): row is Kept => Array.isArray(row) && row.length === 2 && row.every((id) => typeof id === 'string')) : []
  } catch {
    return []
  }
}

/** The phase this tab had in hand for a drawing; null where it showed all phases at once, or never showed it. */
export function phaseRemembered(drawing: ID): ID | null {
  return kept().find(([id]) => id === drawing)?.[1] ?? null
}

/** `phase` null: all phases at once, which is how a drawing opens, so nothing is kept for it. */
export function rememberPhase(drawing: ID, phase: ID | null): void {
  const others = kept().filter(([id]) => id !== drawing)
  const rows = phase === null ? others : [...others, [drawing, phase]].slice(-KEPT_MOST)
  writeTabItem(PHASE_KEY, rows.length > 0 ? JSON.stringify(rows) : null)
}
