import type { ArchDocument } from '../../model/types'
import { OpError } from '../fields'
import { applyOps } from '../ops'

/** What a batch of one operation is refused with: the sentence of the refusal, or 'not refused'. */
export function refusal(doc: ArchDocument, op: object): string {
  try {
    applyOps(doc, [op])
  } catch (error) {
    if (error instanceof OpError) return error.message
    throw error
  }
  return 'not refused'
}
