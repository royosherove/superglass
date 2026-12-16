import { DRAWIO_LIMITS } from './limits'

/** How far the reading of a file is: the bytes walked of the bytes of the file, and the shapes and connectors so far. */
export interface DrawioProgress {
  read: number
  of: number
  shapes: number
  connectors: number
}

/** What is told how far the reading is. The reading waits for its answer before it walks on. */
export type DrawioListener = (at: DrawioProgress) => void | Promise<void>

/** The counts of a report: never above the most of each kind that a file may hold. */
export const soFar = (shapes: number, connectors: number): Pick<DrawioProgress, 'shapes' | 'connectors'> => ({
  shapes: Math.min(shapes, DRAWIO_LIMITS.ofEach),
  connectors: Math.min(connectors, DRAWIO_LIMITS.ofEach),
})

/** The bytes handed to the walk at a time where a listener is told: no more than one part of the file, so that each part is told. */
export const stepOf = (bytes: number): number => Math.min(DRAWIO_LIMITS.slice, Math.max(1, Math.ceil(bytes / DRAWIO_LIMITS.parts)))

/**
 * Tells a listener how far the reading is: before the first byte, once for each further part of the bytes that
 * was walked, and once more when the diagram stands (`last`). A listener that throws or rejects is told no more.
 */
export function teller(listener: DrawioListener, of: number): (read: number, counts: Pick<DrawioProgress, 'shapes' | 'connectors'>, last?: boolean) => Promise<void> {
  let heard = true
  let told = -1
  return async (read, counts, last = false) => {
    const part = last ? DRAWIO_LIMITS.parts : Math.min(DRAWIO_LIMITS.parts - 1, Math.floor((read * DRAWIO_LIMITS.parts) / Math.max(1, of)))
    if (!heard || part <= told) return
    told = part
    try {
      await listener({ read, of, ...counts })
    } catch {
      heard = false
    }
  }
}
