import { describe, expect, it } from 'vitest'
import { marksOfBlocks } from '../../../model/explanationMarks'
import type { ExplanationBlock } from '../../../model/types'
import type { Caret, Stepped } from './noteDocSteps'
import { endOf, heldAfter } from './noteDocStepsTestkit'
import { blocksOfNote } from './noteDocStepsTexts'
import { inputStep } from './noteLooksTyping'

type Done = Extract<Stepped, { ok: true }>

/** Keys typed one after another from a caret, as the look hands them to its steps: the note and the caret after the last. */
function typedFrom(blocks: readonly ExplanationBlock[], caret: Caret, keys: string): Done {
  let at: Done = { ok: true, blocks: [...blocks], caret }
  for (const key of keys) {
    const stepped = key === '\n' ? inputStep(at.blocks, at.caret, 'insertParagraph', '') : inputStep(at.blocks, at.caret, 'insertText', key)
    if (!stepped) throw new Error(`no step for ${JSON.stringify(key)}`)
    heldAfter(stepped)
    at = stepped
  }
  return at
}

/** Keys typed at the end of a note. */
const typedAfter = (markdown: string, keys: string): Done => {
  const blocks = blocksOfNote(markdown)
  return typedFrom(blocks, endOf(blocks), keys)
}

const saidBy = (done: Done): string => marksOfBlocks(done.blocks)

describe('a mark typed at the start of a line of the look', () => {
  it('begins a list at the blank after a dash: the dash goes and an item with no words stands open', () => {
    const begun = typedAfter('Shopping', '\n- ')
    expect(saidBy(begun)).toBe('Shopping')
    expect(begun.caret).toEqual({ block: 0, item: 0, offset: 8, opens: 'bullet' })
    expect(saidBy(typedFrom(begun.blocks, begun.caret, 'Oats'))).toBe('Shopping\n\n- Oats')
  })

  it('makes the next item at Enter in an item and ends the list at Enter in an item with no words', () => {
    const two = typedAfter('Shopping', '\n- Oats\nPears')
    expect(saidBy(two)).toBe('Shopping\n\n- Oats\n- Pears')
    const left = typedFrom(two.blocks, two.caret, '\n\nDone')
    expect(saidBy(left)).toBe('Shopping\n\n- Oats\n- Pears\n\nDone')
  })

  it('begins a list in a note with no words yet', () => {
    const begun = typedFrom([], { block: -1, item: 0, offset: 0, opens: 'text' }, '- ')
    expect(begun.blocks).toEqual([])
    expect(begun.caret).toEqual({ block: -1, item: 0, offset: 0, opens: 'bullet' })
    expect(saidBy(typedFrom(begun.blocks, begun.caret, 'Oats'))).toBe('- Oats')
  })

  it('makes an item of the words that stand after the caret', () => {
    const blocks = blocksOfNote('Shopping\n\n-Oats and pears')
    const begun = typedFrom(blocks, { block: 1, item: 0, offset: 1 }, ' ')
    expect(saidBy(begun)).toBe('Shopping\n\n- Oats and pears')
    expect(begun.caret).toEqual({ block: 1, item: 0, offset: 0 })
  })

  it.each([
    ['1.', '1. Oats'],
    ['7)', '1. Oats'],
    ['*', '- Oats'],
  ])('begins a list by %s as the reader of a note reads it', (mark, said) => {
    expect(saidBy(typedAfter('', `${mark} Oats`))).toBe(said)
  })

  it.each([
    ['#', '# Plan'],
    ['##', '## Plan'],
    ['###', '### Plan'],
  ])('begins a heading of its size by %s', (hashes, said) => {
    const begun = typedAfter('Above', `\n${hashes} `)
    expect(saidBy(begun)).toBe('Above')
    expect(begun.caret.opens).toBe('heading')
    expect(saidBy(typedFrom(begun.blocks, begun.caret, 'Plan'))).toBe(`Above\n\n${said}`)
  })

  it('follows a heading by a paragraph at Enter', () => {
    expect(saidBy(typedAfter('', '## Plan\nWords'))).toBe('## Plan\n\nWords')
  })

  it.each([
    ['in the middle of a line', 'Oats', ' - '],
    ['after words and a blank', 'Oats -', ' '],
    ['after a sign that is no mark', '', '+ '],
    ['after seven hashes', '', '####### '],
  ])('leaves a dash or a hash %s as it was typed', (_, markdown, keys) => {
    const typed = typedAfter(markdown, `${keys}x`)
    expect(typed.blocks.map((block) => block.block)).toEqual(['text'])
  })

  it('leaves the line of a list or of a heading of the kind it is', () => {
    const item = blocksOfNote('- #')
    expect(saidBy(typedFrom(item, endOf(item), ' x'))).toBe('- # x')
    const heading = blocksOfNote('## -')
    expect(saidBy(typedFrom(heading, endOf(heading), ' x'))).toBe('## - x')
  })

  it('keeps the size of a heading whose words were all taken away', () => {
    const blocks = blocksOfNote('Above\n\n### P')
    const emptied = inputStep(blocks, endOf(blocks), 'deleteContentBackward', '')
    heldAfter(emptied!)
    expect(saidBy(typedFrom(emptied.blocks, emptied.caret, 'Q'))).toBe('Above\n\n### Q')
  })
})
