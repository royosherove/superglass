import type { ArchDocument } from '../model/types'
import { hasRecent, keepRecent } from './recent'
import type { Kept } from './recent'

/**
 * The previous diagram: the most recent of the recent diagrams (`recent.ts`), under the names this module had
 * for it when it kept one diagram only. Other modules still use them.
 */

export type { Kept } from './recent'

/** Puts the outgoing diagram on the list of recent diagrams (see `keepRecent`). */
export function keepAsPrevious(doc: ArchDocument, unsaved: boolean): Kept {
  return keepRecent(doc, unsaved).kept
}

export function hasPrevious(): boolean {
  return hasRecent()
}
