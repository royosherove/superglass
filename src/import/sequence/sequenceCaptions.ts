import type { BlockHead } from './sequenceRead'

/**
 * What a note, the head of a block and a divider of a sequence diagram say as a step of its story: each once,
 * for every format. The words that a file gives are handed in as they are to be read; nothing is cut here.
 */

/**
 * The heads that do not say their own word, each as the start of a sentence. `alone`: what it says with no
 * words of its own. `before`: what stands before its words, where that is not `alone` and a comma.
 */
const HEADS: Partial<Record<BlockHead, { alone: string; before?: string }>> = {
  alt: { alone: 'Either', before: 'If ' },
  opt: { alone: 'Optionally', before: 'If ' },
  else: { alone: 'Else', before: 'Else if ' },
  loop: { alone: 'Repeat' },
  par: { alone: 'At the same time' },
}

/**
 * The head of a block with its words: a sentence that what follows completes, so it ends in a colon. A head
 * that is not of the table says its own word with a capital, then a comma and its words.
 */
export function headSays(head: BlockHead, words: string): string {
  const { alone, before = `${alone}, ` } = (Object.hasOwn(HEADS, head) ? HEADS[head] : undefined) ?? { alone: `${head.charAt(0).toUpperCase()}${head.slice(1)}` }
  return `${words === '' ? alone : `${before}${words}`}:`
}

/** A note with the names of the shapes that it stands at: said so that it is told apart from a message of a shape to itself. */
export function noteSays(names: readonly string[], words: string): string {
  const where = names.length === 0 ? 'Note' : `Note at ${names.join(' and ')}`
  return words === '' ? where : `${where}: ${words}`
}

/** A divider: its title, or its kind where it has none. */
export const dividerSays = (title: string): string => (title === '' ? 'Divider' : title)
