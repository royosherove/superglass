import { describe, expect, it } from 'vitest'
import { wordsOfRuns } from '../../../model/explanation'
import { marksOfBlocks } from '../../../model/explanationMarks'
import { PNG } from '../../../model/testing/pictures'
import type { ExplanationBlock } from '../../../model/types'
import { withinBound } from '../noteDocBound'
import { BLOCKS_FULL, codeLaid, NO_ROOM, NOT_SAID, typed } from './noteDocSteps'
import type { Caret, Place, Range, Stepped } from './noteDocSteps'
import { heldAfter } from './noteDocStepsTestkit'
import { blocksOfNote, sign } from './noteDocStepsTexts'
import { fencedLog, lettersOf, LOG, MORE_THAN_A_WORD, TICKS, TILDES } from './noteFencedTexts'
import { isTypedAsItLooks } from './noteLooksGate'
import { IN_NO_WORDS, LINES_BY_WHOLE_STEPS, pasted, TOO_MANY_LINES } from './noteLooksTyping'

/** A text with code between two fences, pasted or dropped into a note that is typed as it looks. */

const at = (block: number, offset: number, item = 0): Place => ({ block, item, offset })
const CODE = `code:${LOG}`
const fenced = (text: string, fence = TICKS): string => `${fence}\n${text}\n${fence}`

/** Every block as one word: the words of its lines, or what it is. */
const said = (blocks: readonly ExplanationBlock[]): string[] =>
  blocks.map((block) => (block.block === 'code' ? `code:${block.text}` : block.block === 'picture' || block.block === 'video' ? 'picture' : block.block === 'list' ? `${block.ordered ? 'numbers' : 'dots'}:${block.items.map(wordsOfRuns).join('|')}` : `${block.block === 'heading' ? '#' : ''}${wordsOfRuns(block.runs)}`))

type Done = Extract<Stepped, { ok: true }>

/** A paste that is done: held to what every step is held to, and the note after it is still typed as it looks. */
function done(blocks: readonly ExplanationBlock[], where: Caret | Range, text: string): Done {
  const { stepped, cut } = pasted(blocks, where, text)
  heldAfter(stepped)
  expect(cut).toBe(false)
  expect(isTypedAsItLooks(withinBound(marksOfBlocks(stepped.blocks)), { blocks: stepped.blocks, notes: [] })).toBe(true)
  return stepped
}
const refusedWith = (blocks: readonly ExplanationBlock[], where: Caret | Range, text: string): string => {
  const { stepped } = pasted(blocks, where, text)
  return stepped.ok ? 'done' : stepped.why
}
const withPicture = (markdown: string): ExplanationBlock[] => blocksOfNote(markdown).map((block) => (block.block === 'text' && wordsOfRuns(block.runs) === 'PICTURE' ? { block: 'picture', src: PNG, alt: '' } : block))

describe('a text with a block between two fences, pasted where a note is typed as it looks', () => {
  it('is a paragraph, a block with its lines to the letter and a paragraph in a note with no words; the word after the opening signs is left out', () => {
    const laid = done([], IN_NO_WORDS, fencedLog())
    expect(said(laid.blocks)).toEqual(['Wheel 14, rear', CODE, 'Trued by noon'])
    expect(laid.caret).toEqual(at(2, 13))
    expect(marksOfBlocks(laid.blocks)).toBe(`Wheel 14, rear\n\n${fenced(LOG)}\n\nTrued by noon`)
  })

  it.each([
    ['tildes', fencedLog(TILDES)],
    ['a carriage return before every line feed', fencedLog(TICKS, '\r\n')],
    ['lone carriage returns', fencedLog(TICKS, '\r')],
  ])('is the same three blocks with %s', (_name, text) => {
    expect(said(done([], IN_NO_WORDS, text).blocks)).toEqual(['Wheel 14, rear', CODE, 'Trued by noon'])
  })

  it('parts a line of words in its middle: the words after the caret are a line of their own under all that was laid', () => {
    const laid = done(blocksOfNote('Front hub'), at(0, 5), fencedLog())
    expect(said(laid.blocks)).toEqual(['FrontWheel 14, rear', CODE, 'Trued by noon', 'hub'])
    expect(laid.caret).toEqual(at(2, 13))
  })

  it('joins its first words to the end of a line and stands its block under that line', () => {
    expect(said(done(blocksOfNote('Front hub\n\nRear hub'), at(0, 9), fencedLog()).blocks)).toEqual(['Front hubWheel 14, rear', CODE, 'Trued by noon', 'Rear hub'])
  })

  it('stands a block that begins the text above the line at whose start it is pasted, under the line at whose end, and between the words inside it', () => {
    const block = fenced('true')
    expect(said(done(blocksOfNote('Front hub'), at(0, 0), block).blocks)).toEqual(['code:true', 'Front hub'])
    expect(said(done(blocksOfNote('Front hub'), at(0, 9), block).blocks)).toEqual(['Front hub', 'code:true'])
    const inside = done(blocksOfNote('Front hub'), at(0, 5), block)
    expect(said(inside.blocks)).toEqual(['Front', 'code:true', 'hub'])
    expect(inside.caret).toEqual(at(1, 1))
  })

  it('leaves the words after the caret of a heading as a paragraph under the block', () => {
    expect(said(done(blocksOfNote('## Front hub'), at(0, 5), fencedLog()).blocks)).toEqual(['#FrontWheel 14, rear', CODE, 'Trued by noon', 'hub'])
  })

  it('parts a numbered list in two where it is pasted into the second of three items', () => {
    const laid = done(blocksOfNote('1. hub\n2. rim tape\n3. tyre'), at(0, 3, 1), fencedLog())
    expect(said(laid.blocks)).toEqual(['numbers:hub|rimWheel 14, rear', CODE, 'Trued by noon', 'numbers:tape|tyre'])
  })

  it('takes the place of the line with no words yet', () => {
    const open: Caret = { ...at(0, 9), opens: 'text' }
    expect(said(done(blocksOfNote('Front hub\n\nRear hub'), open, fenced('true')).blocks)).toEqual(['Front hub', 'code:true', 'Rear hub'])
  })

  it('stands above a picture from the place before it and under it from the place after it', () => {
    const note = withPicture('Front hub\n\nPICTURE\n\nRear hub')
    expect(said(done(note, at(1, 0), fenced('true')).blocks)).toEqual(['Front hub', 'code:true', 'picture', 'Rear hub'])
    expect(said(done(note, at(1, 1), fenced('true')).blocks)).toEqual(['Front hub', 'picture', 'code:true', 'Rear hub'])
  })

  it('stands above a block from the place before it and under it from the place after it', () => {
    const note = blocksOfNote(`Front hub\n\n${fenced('old')}\n\nRear hub`)
    expect(said(done(note, at(1, 0), fenced('true')).blocks)).toEqual(['Front hub', 'code:true', 'code:old', 'Rear hub'])
    expect(said(done(note, at(1, 1), fenced('true')).blocks)).toEqual(['Front hub', 'code:old', 'code:true', 'Rear hub'])
  })

  it('goes in place of a range, with the picture and with the block that the range holds', () => {
    const picture = withPicture('Front hub\n\nPICTURE\n\nRear hub')
    expect(said(done(picture, { from: at(0, 5), to: at(2, 4) }, fencedLog()).blocks)).toEqual(['FrontWheel 14, rear', CODE, 'Trued by noon', 'hub'])
    const block = blocksOfNote(`Front hub\n\n${fenced('old')}\n\nRear hub`)
    expect(said(done(block, { from: at(0, 5), to: at(2, 4) }, fenced('true')).blocks)).toEqual(['Front', 'code:true', 'hub'])
  })

  it('goes in place of all of a note that is a block alone', () => {
    const laid = done(blocksOfNote(fenced('old')), { from: at(0, 0), to: at(0, 1) }, fenced('true'))
    expect(said(laid.blocks)).toEqual(['code:true'])
    expect(laid.caret).toEqual(at(0, 1))
  })

  it('lays two blocks that follow each other, and a block as the first and as the last part of a text', () => {
    expect(said(done([], IN_NO_WORDS, `${fenced('one')}\n${fenced('two', TILDES)}`).blocks)).toEqual(['code:one', 'code:two'])
    expect(said(done([], IN_NO_WORDS, `${fenced('one')}\nhub\n\nrim\n${fenced('two')}`).blocks)).toEqual(['code:one', 'hub', 'rim', 'code:two'])
  })

  it('gives a fence that no line closes the pasted lines to the end of the pasted text, and no line of the note', () => {
    const note = blocksOfNote('Front hub\n\nRear hub\n\nSpare')
    const laid = done(note, at(0, 9), `\n${TICKS}\ntrue\n  dish`)
    expect(said(laid.blocks)).toEqual(['Front hub', 'code:true\n  dish', 'Rear hub', 'Spare'])
  })

  it('keeps the mark of a picture between two fences as its letters, and lays one outside them between backticks', () => {
    const mark = '![rim](picture 1)'
    const laid = done([], IN_NO_WORDS, `${mark}\n${fenced(mark)}`)
    expect(laid.blocks).toEqual([{ block: 'text', runs: [{ text: mark, code: true }] }, { block: 'code', text: mark }])
  })

  it('leaves the caret after the block where the text ends at its closing fence, and in the line with no words yet under it where a line break ends the text', () => {
    expect(done(blocksOfNote('hub'), at(0, 3), `\n${fenced('true')}`).caret).toEqual(at(1, 1))
    expect(done(blocksOfNote('hub'), at(0, 3), `\n${fenced('true')}\n`).caret).toEqual({ ...at(1, 0), opens: 'text' })
  })

  it('has the next letter typed as a line under a block whose text ends in two lines with no letter', () => {
    const laid = done(blocksOfNote('hub'), at(0, 3), `\n${TICKS}\ntrue\n\n\n${TICKS}`)
    expect(said(laid.blocks)).toEqual(['hub', 'code:true\n\n'])
    const next = typed(laid.blocks, laid.caret, 'x')
    heldAfter(next)
    expect(said(next.blocks)).toEqual(['hub', 'code:true\n\n', 'x'])
  })

  it('lays nothing for fences with no letter between them: the words under them begin on the next line', () => {
    expect(said(done([], IN_NO_WORDS, `hub\n${TICKS}\n   \n${TICKS}\nrim\n${fenced('true')}`).blocks)).toEqual(['hub', 'rim', 'code:true'])
  })
})

describe('a text that held a block and was laid as words before', () => {
  it('is laid with its block where its first fence joins a line of words, and at the start of a heading', () => {
    const open = `${TICKS}truing\nspoke 3\ntension 92`
    expect(said(done(blocksOfNote('rim'), at(0, 3), open).blocks)).toEqual(['rim', 'code:spoke 3\ntension 92'])
    expect(said(done(blocksOfNote('# rim'), at(0, 0), open).blocks)).toEqual(['code:spoke 3\ntension 92', '#rim'])
  })

  it('is laid with its block in an item of a list: its other lines are items as before', () => {
    expect(said(done(blocksOfNote('- hub\n- rim'), at(0, 0, 1), fencedLog()).blocks)).toEqual(['dots:hub|Wheel 14, rear', CODE, 'Trued by noon', 'dots:rim'])
  })

  it('is refused, nothing changed, in a note with no room for the two fences or for one block more', () => {
    const full = blocksOfNote(`- hub ${'x'.repeat(9_987)}`)
    expect(marksOfBlocks(full)).toHaveLength(9_993)
    expect(refusedWith(full, at(0, 0), `${TICKS}\ny`)).toBe(NO_ROOM)
    const many = blocksOfNote(Array.from({ length: 100 }, (_, nth) => `hub ${nth}\n\n- rim`).join('\n\n'))
    expect(many).toHaveLength(200)
    expect(refusedWith(many, at(199, 3), `${TICKS}\ny`)).toBe(BLOCKS_FULL)
  })
})

describe('a text that was laid or refused before a paste read its fences', () => {
  const rim = (): ExplanationBlock[] => blocksOfNote('rim')

  it.each([
    ['three backticks inside a line', `a ${TICKS} b`, [`a ${TICKS} b`]],
    ['two tildes', 'a\n~~\nb', ['a', '~~', 'b']],
  ])('is laid as words as before: %s', (_name, text, blocks) => {
    expect(said(done([], IN_NO_WORDS, text).blocks)).toEqual(blocks)
  })

  it('joins three backticks alone to the end of a line of words as before', () => {
    expect(said(done(rim(), at(0, 3), TICKS).blocks)).toEqual([`rim${TICKS}`])
  })

  it.each([
    ['a line of four blanks and three backticks', `a\n    ${TICKS}\nb`],
    ['an opening fence as the last line', `a\n${TICKS}`],
    ['fences with nothing between them', `a\n${TICKS}\n${TICKS}\nb`],
    ['fences with blanks alone between them', `a\n${TICKS}\n  \n${TICKS}\nb`],
  ])('is refused as before: %s', (_name, text) => {
    expect(refusedWith([], IN_NO_WORDS, text)).toBe(NOT_SAID)
  })
})

describe('a text with more behind the signs of a fence than one word', () => {
  const rear = (): ExplanationBlock[] => blocksOfNote('Rear wheel')
  const END = at(0, 10)

  it.each(MORE_THAN_A_WORD.filter((one) => one.laid === 'words'))('comes in as words, as a text with no block does, with every letter of it: $name', ({ text }) => {
    const marks = marksOfBlocks(done(rear(), END, text).blocks)
    expect(marks).toBe(`Rear wheel${text.split('\n').join('\n\n')}`)
    expect(lettersOf(marks)).toBe(lettersOf('Rear wheel') + lettersOf(text))
  })

  it.each(MORE_THAN_A_WORD.filter((one) => one.laid === 'nothing'))('is not laid, and the sentence that stands says so: $name', ({ text }) => {
    expect(refusedWith(rear(), END, text)).toBe(NOT_SAID)
  })

  it.each([
    ['a word in braces', `${TICKS}{log}`],
    ['a word after a blank, tildes', `${TILDES} log `],
  ])('is a block still where one word stands there, and the word is left out: %s', (_name, fence) => {
    expect(said(done(rear(), END, `${fence}\n${LOG}\n${fence.slice(0, 3)}\nTrued by noon`).blocks)).toEqual(['Rear wheel', CODE, 'Trued by noon'])
  })
})

describe('the step that lays a block of code', () => {
  it('lays the text as a note keeps it: what is not seen is one blank each, tabs and line breaks stay', () => {
    const laid = codeLaid([], IN_NO_WORDS, `a${sign(0x202e)}b\n${sign(0x9)}c${sign(0)}d`)
    heldAfter(laid)
    expect(laid.blocks).toEqual([{ block: 'code', text: `a b\n${sign(0x9)}c d` }])
  })

  it('is not done for a text of which a note keeps no block, and says the sentence that stands', () => {
    expect(codeLaid(blocksOfNote('rim'), at(0, 3), ' \n ')).toEqual({ ok: false, why: NOT_SAID })
  })
})

describe('the bound of lines of words beside a block', () => {
  const lines = (count: number): string => Array.from({ length: count }, (_, nth) => `spoke ${nth}`).join('\n')

  it('lays 300 lines of which 250 stand in one block', () => {
    const laid = done([], IN_NO_WORDS, `${lines(25)}\n${fenced(lines(250))}\n${lines(25)}`)
    expect(laid.blocks).toHaveLength(51)
  })

  it('lays 199 lines of words beside a block, which fill the blocks of a note, and says that the note is full at one line more', () => {
    expect(done([], IN_NO_WORDS, `${lines(199)}\n${fenced('true')}`).blocks).toHaveLength(200)
    expect(refusedWith([], IN_NO_WORDS, `${lines(200)}\n${fenced('true')}`)).toBe(BLOCKS_FULL)
  })

  it('refuses a text with more lines of words outside its blocks than are laid by whole steps, before a step is taken', () => {
    expect(refusedWith([], IN_NO_WORDS, `${lines(LINES_BY_WHOLE_STEPS + 2)}\n${fenced('true')}`)).toBe(TOO_MANY_LINES)
    expect(refusedWith([], IN_NO_WORDS, `${fenced(lines(400))}\n${lines(LINES_BY_WHOLE_STEPS + 1)}`)).toBe(TOO_MANY_LINES)
  })
})
