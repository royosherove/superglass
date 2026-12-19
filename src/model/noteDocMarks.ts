import { noteDocBlocks } from './noteDocBlocks'
import type { ExplanationRun } from './types'

/*
 * What a note's text holds, by the one reader of marks. A file of its own beside ./noteDoc.ts: whoever asks what
 * a note is loads no reader; the reader comes with whoever keeps a note's text.
 */

const marked = (run: ExplanationRun): boolean => run.strong === true || run.em === true || run.code === true || run.link !== undefined

/**
 * True where the one reader of marks reads more in a note's text than paragraphs of plain words: a heading, a
 * list, or words that are strong, emphasised, code or a link. Asked once where a note's text is kept.
 */
export function holdsAMark(text: string): boolean {
  return noteDocBlocks(text).some((block) => block.block !== 'text' || block.runs.some(marked))
}
