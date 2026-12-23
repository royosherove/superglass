import { fenceCarriesAWord, openingFences } from '../../../model/explanationMarks'
import type { ReadExplanation } from '../../../model/explanationRead'
import type { ExplanationBlock } from '../../../model/types'
import type { Bounded } from '../noteDocBound'
import { keepsWhatIsRead } from './noteDocSteps'

const blocksOfCode = (blocks: readonly ExplanationBlock[]): number => blocks.filter((block) => block.block === 'code').length

/**
 * True where a sticky note is typed into as it looks. A key in the look writes the note's Markdown anew from
 * the blocks that were read, so the look is typed into only where those blocks say every letter of the note.
 * `held` is the note as the dialog holds it, `read` what the reader made of that.
 *
 * A note is typed as Markdown instead, where the field shows all that the dialog holds of it:
 * - where the dialog holds less than the whole note: a key would write what is held, without the rest;
 * - where the reader left something out or read it another way than it was written, and says so;
 * - where a fence that opens a block of code carries a word, which the reader leaves out of the block;
 * - where fences hold blanks alone, or nothing: the reader lays no block of code for them, so a key would write
 *   the note without those lines;
 * - where the blocks, written and read again, are other blocks.
 */
export const isTypedAsItLooks = (held: Bounded, read: Pick<ReadExplanation, 'blocks' | 'notes'>): boolean =>
  !held.cut && read.notes.length === 0 && !fenceCarriesAWord(held.text) && openingFences(held.text) === blocksOfCode(read.blocks) && keepsWhatIsRead(read.blocks)
