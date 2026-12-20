import { walkClasses } from './classes'
import { walkEntities } from './entities'
import { headerOf } from './header'
import { MERMAID_LIMITS } from './limits'
import { walkSequence } from './sequence'
import { walkServices } from './services'
import { walkStates } from './states'
import { walk } from './walk'
import type { Walked } from './walk'

/**
 * What the bytes of a Mermaid file draw, each kind by its own walk, or the whole text of one that is a Sankey by its header. A file over the
 * bound is refused before a byte of it is read; bytes that are no UTF-8 text are refused.
 */
export function drawnOf(bytes: Uint8Array): Walked | ReturnType<typeof walkSequence> | { sankey: string } {
  if (bytes.length > MERMAID_LIMITS.fileBytes) return { refused: { kind: 'tooLarge' } }
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return { refused: { kind: 'notText' } }
  }
  const header = headerOf(text, true)
  if (header?.kind === 'sankey') return { sankey: text }
  if (header?.kind === 'state') return walkStates(text, header.body)
  if (header?.kind === 'entity') return walkEntities(text, header.body)
  if (header?.kind === 'class') return walkClasses(text, header.body)
  if (header?.kind === 'architecture') return walkServices(text, header.body)
  if (header?.kind === 'sequence') return walkSequence(text, header.body)
  return walk(text, header)
}
