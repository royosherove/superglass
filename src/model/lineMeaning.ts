import type { EdgeItem } from './types'

/**
 * What a connector can say of its two shapes, in one word. A connector runs from the shape at its start to the
 * shape at its end, and its word reads the same way.
 *
 * THE ONE table of the words: for each, the word a file keeps (`EdgeItem.means`) and which way it reads. The
 * file's reader, the operations of the API, the rule that picks connectors and a run read it here; nothing else
 * names a word.
 */
const READS = {
  // Who trusts whom: where account B may assume role A, the connector runs from A to B.
  trusts: (start: string, end: string): string => `${start} trusts ${end}`,
} as const

/** The word a file keeps for what a connector means. */
export type LineMeaning = keyof typeof READS

/** Every word, in the order a list offers them. */
export const LINE_MEANINGS = Object.keys(READS) as LineMeaning[]

/** Which way a word reads, as a clause about the two shapes as `start` and `end` name them: `"from" trusts "to"`. */
export function meaningReads(word: LineMeaning, start: string, end: string): string {
  return READS[word](start, end)
}

/** What a connector means: only a word of the table, to the letter. A connector that holds anything else says nothing. */
export function meaningOf(edge: Pick<EdgeItem, 'means'>): LineMeaning | undefined {
  return typeof edge.means === 'string' && Object.hasOwn(READS, edge.means) ? edge.means : undefined
}
