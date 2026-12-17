import { MERMAID_LIMITS } from './limits'
import { walk } from './walk'
import type { Walked } from './walk'

/** What the bytes of a Mermaid file draw. A file over the bound is refused before a byte of it is read; bytes that are no UTF-8 text are refused. */
export function drawnOf(bytes: Uint8Array): Walked {
  if (bytes.length > MERMAID_LIMITS.fileBytes) return { refused: { kind: 'tooLarge' } }
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return { refused: { kind: 'notText' } }
  }
  return walk(text)
}
