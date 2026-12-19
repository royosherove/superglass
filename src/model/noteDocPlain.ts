import { explanationLines } from './explanationWords'
import { readsAsMarkdown } from './noteDoc'
import { noteDocBlocks } from './noteDocBlocks'
import type { ExplanationBlock, NodeItem } from './types'

/*
 * The words of a shape's label where they are shown as plain text: a list that names shapes, a file written for
 * another program. A file of its own beside ./noteDoc.ts: the one reader of marks comes with whoever asks for
 * words, not with whoever asks what a note is.
 */

/** The words of blocks that were asked for before: kept for as long as the blocks are. */
const said = new WeakMap<readonly ExplanationBlock[], string>()

/** The words of a small document without its marks, a line a block. Its blocks are read once a text (./noteDocBlocks.ts), and laid out as words once. */
function wordsOfMarks(text: string): string {
  const blocks = noteDocBlocks(text)
  const known = said.get(blocks)
  if (known !== undefined) return known
  const words = explanationLines(blocks).join('\n')
  said.set(blocks, words)
  return words
}

/**
 * The words that a shape's label says. Of a sticky note that is a small document: its words without marks, a
 * line for each heading and paragraph, an item of a list a line behind its dash or its number, a link by its
 * words and never by its address. Of every other shape: its label, to the letter.
 */
export function labelWords(node: Pick<NodeItem, 'kind' | 'concept' | 'labelAs' | 'label'>): string {
  return readsAsMarkdown(node) ? wordsOfMarks(node.label) : node.label
}
