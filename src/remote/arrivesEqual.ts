import { sameInEveryValue } from '../model/stageGaps'
import type { ArchDocument } from '../model/types'

/**
 * Whether a version of the drawing that arrives says what the page already holds, value for value, both with
 * the same diagram open. Such a version changes nothing that a person could take back, so the tab that follows
 * a file lays no step of Undo for it. A question that cannot be answered counts as no: the step is then laid.
 */
export function arrivesEqual(held: ArchDocument, arrives: ArchDocument): boolean {
  try {
    return sameInEveryValue(held, arrives)
  } catch {
    return false
  }
}
