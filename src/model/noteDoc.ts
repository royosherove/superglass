import type { NodeItem } from './types'

/**
 * True for a sticky note: a note that is no shape of a pack. A pack's shape that wears a note's outline is named
 * by its concept and its words are a name; a sticky note's words are a small document of a person's own.
 */
export function isStickyNote(node: Pick<NodeItem, 'kind' | 'concept'>): boolean {
  return node.kind === 'note' && node.concept === undefined
}

/**
 * True for a sticky note whose label is a small document: the note says so by its word, `labelAs`. The one
 * question of whoever draws, finds or writes out a note; a note is never read for marks by its text.
 */
export function readsAsMarkdown(node: Pick<NodeItem, 'kind' | 'concept' | 'labelAs'>): boolean {
  return isStickyNote(node) && node.labelAs === 'markdown'
}
