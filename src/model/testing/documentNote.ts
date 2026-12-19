import { createNode } from '../defaults'
import type { ID, NodeItem } from '../types'

/** A small document as a person types it into a sticky note: a heading, then a list of one item with strong words. */
export const NOTE_TYPED = '# Plan\n\n- **first** step'

/** Its words on one line, as a sentence or a row names the note. */
export const NOTE_WORDS = 'Plan - first step'

/** What it is typed as on one line: what a plain note of the same text is called. */
export const NOTE_TYPED_ON_ONE_LINE = '# Plan - **first** step'

/** A sticky note on a layer: a small document, or a plain note of the same text where `plain` is asked. */
export function stickyNote(layerId: ID, as: 'document' | 'plain' = 'document', label: string = NOTE_TYPED): NodeItem {
  const note = createNode({ kind: 'note', layerId, label })
  return as === 'document' ? { ...note, labelAs: 'markdown' } : note
}
