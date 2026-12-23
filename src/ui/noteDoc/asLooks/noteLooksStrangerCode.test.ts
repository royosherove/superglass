import { describe, expect, it } from 'vitest'
import { blocksOfMarks } from '../../../model/explanationMarks'
import { AS_NOTE } from '../../../model/explanationRead'
import type { ExplanationBlock } from '../../../model/types'
import { deleted, EMPTY_ALREADY, newParagraph, NO_ROOM, typed } from './noteDocSteps'
import type { Caret, Stepped } from './noteDocSteps'
import { heldAfter } from './noteDocStepsTestkit'
import { sign } from './noteDocStepsTexts'
import { isTypedAsItLooks } from './noteLooksGate'
import { withinBound } from '../noteDocBound'
import { CODE_AS_MARKDOWN } from '../noteDocWords'

/**
 * The text of a block of code may be a stranger's: a file, an agent, a text pasted into the field of Markdown.
 * Such a note either is typed into as it looks and keeps every block to the letter through twenty steps under
 * its last block, done or refused, or the reader has a sentence of it and the look is not typed into: no letter
 * is lost.
 */

const TICK = sign(0x60)
const fenced = (text: string, signs = 3): string => `${TICK.repeat(signs)}\n${text}\n${TICK.repeat(signs)}`
const unseen = (point: number): string => `ramp${sign(point)}100`

const NOTES: Array<[name: string, texts: readonly string[], signs?: number]> = [
  ['a block of 9,990 letters', ['x'.repeat(9_990)]],
  ['4,990 lines of one letter', [Array.from({ length: 4_990 }, () => 'k').join('\n')]],
  ['a fence of 4,990 signs', ['cone 6'], 4_990],
  ['blocks whose fences are each one sign longer than the one before', Array.from({ length: 12 }, (_, n) => `${TICK.repeat(3 + n)}\nshelf ${n}`)],
  ['the word __proto__ as a block', ['__proto__']],
  ['the word constructor as a block', ['constructor']],
  ['a blank that does not break (160)', [unseen(160)]],
  ['a joiner of no width (8205)', [unseen(8205)]],
  ['a mark that turns the line (8238)', [unseen(8238)]],
  ['the sign of nothing (0)', [unseen(0)]],
  ['a lone half of a letter of two halves (55357)', [`ramp${String.fromCharCode(55357)}100`]],
]

const codes = (blocks: readonly ExplanationBlock[]): string[] => blocks.flatMap((block) => (block.block === 'code' ? [block.text] : []))

describe.each<[name: string, texts: readonly string[], signs?: number]>(NOTES)('a note that holds %s', (_name, texts, signs = 3) => {
  // Each fence is longer than every run of backticks that begins a line of its block.
  const markdown = texts.map((text, n) => fenced(text, Math.max(signs, 4 + n))).join('\n\n')
  const read = blocksOfMarks(markdown, [], AS_NOTE)
  const typedInto = isTypedAsItLooks(withinBound(markdown), read)

  it('is typed into as it looks only where every block is read to the letter', () => {
    if (typedInto) expect(codes(read.blocks)).toEqual(texts)
    else expect(read.notes.length).toBeGreaterThan(0)
  })

  it.runIf(typedInto)('keeps every block to the letter through twenty steps under its last block, whether a step is done or the note has no room for it', () => {
    let at: { blocks: readonly ExplanationBlock[]; caret: Caret } = { blocks: read.blocks, caret: { block: read.blocks.length - 1, item: 0, offset: 1 } }
    let done = 0
    for (let step = 0; step < 20; step += 1) {
      const stepped: Stepped = step % 5 === 3 ? newParagraph(at.blocks, at.caret) : step % 5 === 4 ? deleted(at.blocks, at.caret, 'back') : typed(at.blocks, at.caret, 'ash ')
      if (!stepped.ok) {
        expect([NO_ROOM, CODE_AS_MARKDOWN, EMPTY_ALREADY]).toContain(stepped.why)
        continue
      }
      heldAfter(stepped)
      expect(codes(stepped.blocks)).toEqual(texts)
      at = stepped
      done += 1
    }
    // A note that its block fills takes no word more; every other note takes most of the steps.
    if (markdown.length < 9_900) expect(done).toBeGreaterThan(12)
  })
})
