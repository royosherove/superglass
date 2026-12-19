import type { HeadingDepth, NodeItem } from './types'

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

/** How much larger than the words round it a heading of a note is set, in the look and on the stage: by one hash, by two, by three or more. */
export const HEADING_SCALES = [1.6, 1.3, 1.15] as const

/** Which of the three sizes a heading of this level is set in, from 1: no level is the first, and one deeper than the third is set as the third. */
export function headingSize(level: HeadingDepth | undefined): 1 | 2 | 3 {
  return level === undefined ? 1 : level === 2 ? 2 : 3
}

/** How much larger than the words round it a heading of this level is set. */
export function headingScale(level: HeadingDepth | undefined): number {
  return HEADING_SCALES[headingSize(level) - 1]
}
