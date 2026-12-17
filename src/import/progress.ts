import { IMPORT_LIMITS } from './limits'
import type { ImportListener, ImportProgress } from './result'

type Counts = Pick<ImportProgress, 'shapes' | 'connectors'>

/** The counts of a report: never above the most of each kind that is opened. */
export const soFar = (shapes: number, connectors: number, most: number = IMPORT_LIMITS.ofEach): Counts => ({
  shapes: Math.min(shapes, most),
  connectors: Math.min(connectors, most),
})

/** The bytes handed to the walk at a time where a listener is told: no more than one part of the file, so that each part is told. */
export const stepOf = (bytes: number): number => Math.min(IMPORT_LIMITS.slice, Math.max(1, Math.ceil(bytes / IMPORT_LIMITS.parts)))

/**
 * Tells a listener how far the reading is: before the first byte, once for each further part of the bytes that
 * was walked, and once more when the diagram stands (`last`). A listener that throws or rejects is told no more.
 */
export function teller(listener: ImportListener, of: number): (read: number, counts: Counts, last?: boolean) => Promise<void> {
  let heard = true
  let told = -1
  return async (read, counts, last = false) => {
    const part = last ? IMPORT_LIMITS.parts : Math.min(IMPORT_LIMITS.parts - 1, Math.floor((read * IMPORT_LIMITS.parts) / Math.max(1, of)))
    if (!heard || part <= told) return
    told = part
    try {
      await listener({ read, of, ...counts })
    } catch {
      heard = false
    }
  }
}
