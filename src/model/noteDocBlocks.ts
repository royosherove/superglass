import { blocksOfMarks } from './explanationMarks'
import { AS_NOTE } from './explanationRead'
import { cutTo } from './line'
import type { ExplanationBlock } from './types'

/*
 * The blocks of a note's text, by the one reader of marks. The one place that reads the text of a note that is
 * kept: whoever draws the note, names it by its words or asks whether it holds a mark asks here, and the text
 * is read once for them all. A file of its own beside ./noteDoc.ts: whoever asks what a note is loads no reader.
 */

/** How many texts are remembered with their blocks: more than the notes of a large drawing, and a bound all the same. */
const TEXTS_KEPT = 1_000

/** The blocks of each text read so far, the one read longest ago first. */
const read = new Map<string, readonly ExplanationBlock[]>()

/** Blocks that many read: nothing can change them for the others. */
function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const part of Object.values(value)) frozen(part)
  }
  return value
}

/**
 * The blocks of a note's text, read as a note. The reader is asked once a text, however many ask and however
 * often. A text is remembered by what a note holds of it, so the table never keeps more than a thousand labels.
 */
export function noteDocBlocks(text: string): readonly ExplanationBlock[] {
  const typed = cutTo(text, AS_NOTE.bounds.typed)
  const known = read.get(typed)
  if (known !== undefined) return known
  const blocks = frozen(blocksOfMarks(typed, [], AS_NOTE).blocks)
  if (read.size >= TEXTS_KEPT) read.delete(read.keys().next().value!)
  read.set(typed, blocks)
  return blocks
}
