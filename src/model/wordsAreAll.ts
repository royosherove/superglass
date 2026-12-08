import type { NodeItem } from './types'

/**
 * True for a text and a note: the shapes whose words are all they are. A double click on one goes on opening its
 * words in place, where every other shape opens its options.
 */
export function wordsAreAll(node: Pick<NodeItem, 'kind'>): boolean {
  return node.kind === 'text' || node.kind === 'note'
}
