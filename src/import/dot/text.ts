import type { Refused } from '../result'
import { DOT_LIMITS } from './limits'

/**
 * The text of a DOT file, decoded once: refused where the file is over its bound, before a byte is read, and where
 * it is no UTF-8. A file saved as UTF-16 is no UTF-8 from its first two bytes on.
 */
export function textOf(bytes: Uint8Array): string | Refused {
  if (bytes.byteLength > DOT_LIMITS.fileBytes) return { kind: 'tooLarge' }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return { kind: 'notText' }
  }
}
