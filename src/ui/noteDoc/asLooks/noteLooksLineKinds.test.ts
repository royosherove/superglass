import { describe, expect, it } from 'vitest'
import { marksOfBlocks } from '../../../model/explanationMarks'
import { asKind } from './noteDocSteps'
import type { Caret, Range } from './noteDocSteps'
import { heldAfter } from './noteDocStepsTestkit'
import { blocksOfNote } from './noteDocStepsTexts'
import { begunAsTyped, kindPressed, sameWordsIn } from './noteLooksLineKinds'
import { shownOf } from './noteLooksTyping'

/** A made-up PNG of one pixel: a picture that a note holds. */
const DOT = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

const NOTE = 'Shopping\n\nOats\n\nPears\n\n## Later'
const blocks = blocksOfNote(NOTE)
const at = (block: number, offset: number, item = 0): Caret => ({ block, item, offset })
const said = (stepped: ReturnType<typeof kindPressed>): string => {
  if (!stepped) throw new Error('no step')
  heldAfter(stepped)
  return marksOfBlocks(stepped.blocks)
}

describe('a press on the button of a list or of a heading in the look', () => {
  it('makes the line of the caret a list item and keeps the caret among its words', () => {
    const pressed = kindPressed(blocks, at(1, 2), 'bullet')
    expect(said(pressed)).toBe('Shopping\n\n- Oats\n\nPears\n\n## Later')
    expect(pressed).toMatchObject({ caret: { block: 1, item: 0, offset: 2 } })
  })

  it('makes a paragraph again of a line that is one already', () => {
    const list = blocksOfNote('- Oats\n- Pears')
    expect(said(kindPressed(list, at(0, 1, 1), 'bullet'))).toBe('- Oats\n\nPears')
    expect(said(kindPressed(blocks, at(3, 0), 'heading'))).toBe('Shopping\n\nOats\n\nPears\n\nLater')
  })

  it('makes one list of every line that a selection reaches, in either order', () => {
    const range: Range = { from: at(2, 3), to: at(1, 1) }
    expect(said(kindPressed(blocks, range, 'bullet'))).toBe('Shopping\n\n- Oats\n- Pears\n\n## Later')
  })

  it('says where the selected words stand after their lines became one list', () => {
    const range: Range = { from: at(2, 3), to: at(1, 1) }
    const listed = kindPressed(blocks, range, 'bullet')
    if (!listed?.ok) throw new Error('refused')
    expect(sameWordsIn(blocks, listed.blocks, range)).toEqual({ from: at(1, 3, 1), to: at(1, 1, 0) })
    expect(sameWordsIn(blocks, blocksOfNote('Oats'), range)).toBeUndefined()
  })

  it('makes paragraphs of selected lines only where each of them is of the kind already', () => {
    const mixed = blocksOfNote('- Oats\n\nPears')
    const range: Range = { from: at(0, 0), to: at(1, 2) }
    const listed = kindPressed(mixed, range, 'bullet')
    expect(said(listed)).toBe('- Oats\n- Pears')
    if (!listed?.ok) throw new Error('refused')
    expect(said(kindPressed(listed.blocks, { from: at(0, 0, 0), to: at(0, 2, 1) }, 'bullet'))).toBe('Oats\n\nPears')
  })

  it('makes a heading of the first size, and takes the size of a smaller one with it', () => {
    expect(said(kindPressed(blocks, at(1, 0), 'heading'))).toBe('Shopping\n\n# Oats\n\nPears\n\n## Later')
    expect(said(kindPressed(blocks, at(3, 1), 'bullet'))).toBe('Shopping\n\nOats\n\nPears\n\n- Later')
  })

  it('turns the line with no words yet into an open item, and back', () => {
    const open: Caret = { ...at(0, 8), opens: 'text' }
    const item = kindPressed(blocks, open, 'bullet')
    expect(item).toMatchObject({ ok: true, caret: { ...at(0, 8), opens: 'bullet' } })
    if (!item?.ok) throw new Error('refused')
    expect(kindPressed(item.blocks, item.caret, 'bullet')).toMatchObject({ ok: true, caret: { opens: 'text' } })
  })

  it('leaves a picture a picture: beside one alone the press is no step, among lines its line stays', () => {
    const withPicture = [...blocksOfNote('Oats'), { block: 'picture' as const, src: DOT, alt: '' }, ...blocksOfNote('Pears')]
    expect(kindPressed(withPicture, at(1, 1), 'bullet')).toBeNull()
    const listed = kindPressed(withPicture, { from: at(0, 0), to: at(2, 2) }, 'bullet')
    if (!listed?.ok) throw new Error('refused')
    expect(listed.blocks.map((block) => block.block)).toEqual(['list', 'picture', 'list'])
    expect(listed.blocks[1]).toEqual(withPicture[1])
  })
})

describe('a heading of a size in the look', () => {
  it('is made of a line by its size and of an open line, which is drawn in that size', () => {
    const sized = asKind(blocks, at(1, 0), 'heading', 3)
    heldAfter(sized)
    expect(marksOfBlocks(sized.blocks)).toBe('Shopping\n\n### Oats\n\nPears\n\n## Later')
    const open = asKind(blocks, { ...at(0, 8), opens: 'text' }, 'heading', 2)
    heldAfter(open)
    expect(open.caret).toEqual({ ...at(0, 8), opens: 'heading', level: 2 })
    expect(shownOf(open.blocks, open.caret)).toMatchObject({ open: 'heading', openLevel: 2 })
    expect(shownOf(blocks, { ...at(0, 8), opens: 'heading' })).not.toHaveProperty('openLevel')
  })

  it('says no size of a line that is no heading', () => {
    const item = asKind(blocks, at(3, 0), 'bullet', 3)
    heldAfter(item)
    expect(marksOfBlocks(item.blocks)).toBe('Shopping\n\nOats\n\nPears\n\n- Later')
  })
})

describe('a blank that is typed', () => {
  it('is a blank like any other over a selection, after a blank, in an open line and at the start of a line', () => {
    const dash = blocksOfNote('-')
    expect(begunAsTyped(dash, { from: at(0, 0), to: at(0, 1) }, ' ')).toBeNull()
    expect(begunAsTyped(dash, { ...at(0, 1), space: true }, ' ')).toBeNull()
    expect(begunAsTyped(dash, { ...at(0, 1), opens: 'text' }, ' ')).toBeNull()
    expect(begunAsTyped(dash, at(0, 0), ' ')).toBeNull()
    expect(begunAsTyped(dash, at(0, 1), 'x')).toBeNull()
  })

  it('begins no list after a dash that stands under a line break of its paragraph', () => {
    const soft = blocksOfNote('Oats\n-')
    expect(soft).toHaveLength(1)
    expect(begunAsTyped(soft, at(0, 6), ' ')).toBeNull()
  })

  it('keeps a picture of the note where a line beside it becomes an item', () => {
    const withPicture = [{ block: 'picture' as const, src: DOT, alt: '' }, ...blocksOfNote('-')]
    const begun = begunAsTyped(withPicture, at(1, 1), ' ')
    if (!begun?.ok) throw new Error('no step')
    expect(begun.blocks).toEqual([withPicture[0]])
    expect(begun.caret).toMatchObject({ block: 0, opens: 'bullet' })
  })
})
