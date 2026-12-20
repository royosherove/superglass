import { describe, expect, it } from 'vitest'
import { blocksOfMarks, marksOfBlocks } from '../../../model/explanationMarks'
import { AS_NOTE } from '../../../model/explanationRead'
import { deleted, marked, newParagraph, typed } from './noteDocSteps'
import { heldAfter } from './noteDocStepsTestkit'

/** A note of a heading of the second size, a heading of the third and a paragraph, as the reader reads it. */
const NOTE = '## Plan\n\n### Risks today\n\nWords under them.'
const blocks = blocksOfMarks(NOTE, [], AS_NOTE).blocks

describe('a step on a note whose headings have sizes', () => {
  it('reads the note as it is written', () => {
    expect(marksOfBlocks(blocks)).toBe(NOTE)
  })

  it('keeps the size of every heading where a letter is typed into a paragraph', () => {
    const stepped = typed(blocks, { block: 2, item: 0, offset: 5 }, '!')
    heldAfter(stepped)
    expect(marksOfBlocks(stepped.blocks)).toBe('## Plan\n\n### Risks today\n\nWords! under them.')
  })

  it('keeps the size of a heading that is typed into, deleted in and marked', () => {
    const more = typed(blocks, { block: 0, item: 0, offset: 4 }, 's')
    heldAfter(more)
    expect(marksOfBlocks(more.blocks)).toBe('## Plans\n\n### Risks today\n\nWords under them.')
    const less = deleted(more.blocks, more.caret, 'back')
    heldAfter(less)
    expect(marksOfBlocks(less.blocks)).toBe(NOTE)
    const strong = marked(blocks, { from: { block: 1, item: 0, offset: 0 }, to: { block: 1, item: 0, offset: 5 } }, 'strong', true)
    heldAfter(strong)
    expect(marksOfBlocks(strong.blocks)).toBe('## Plan\n\n### **Risks** today\n\nWords under them.')
  })

  it('leaves the first part of a parted heading at its size and makes the second a paragraph', () => {
    const parted = newParagraph(blocks, { block: 1, item: 0, offset: 6 })
    heldAfter(parted)
    expect(marksOfBlocks(parted.blocks)).toBe('## Plan\n\n### Risks\n\ntoday\n\nWords under them.')
  })
})
