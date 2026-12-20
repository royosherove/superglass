import { headerOf } from './header'
import { MERMAID_LIMITS } from './limits'
import { walkStates } from './states'
import { walk } from './walk'
import type { Walked } from './walk'

/**
 * What the bytes of a Mermaid file draw, or the whole text of one that is a Sankey by its header. A file over the
 * bound is refused before a byte of it is read; bytes that are no UTF-8 text are refused.
 */
export function drawnOf(bytes: Uint8Array): Walked | { sankey: string } {
  if (bytes.length > MERMAID_LIMITS.fileBytes) return { refused: { kind: 'tooLarge' } }
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return { refused: { kind: 'notText' } }
  }
  const header = headerOf(text, true)
  if (header?.kind === 'sankey') return { sankey: text }
  return header?.kind === 'state' ? walkStates(text, header.body) : walk(text, header)
}
