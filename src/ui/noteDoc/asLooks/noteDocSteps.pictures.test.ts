import { describe, expect, it } from 'vitest'
import { blocksOfMarks } from '../../../model/explanationMarks'
import { AS_NOTE } from '../../../model/explanationRead'
import { JPEG, PNG } from '../../../model/testing/pictures'
import { wordsOfRuns } from '../../../model/explanation'
import type { ExplanationBlock } from '../../../model/types'
import { BLOCKS_FULL, deleted, newParagraph, NO_ROOM, pictureLaid, sameBlocks, typed } from './noteDocSteps'
import type { Caret, Stepped } from './noteDocSteps'
import { heldAfter } from './noteDocStepsTestkit'
import { blocksOfNote } from './noteDocStepsTexts'
import { pasted } from './noteLooksTyping'

const kinds = (blocks: readonly { block: string }[]): string[] => blocks.map((block) => block.block)

describe('a picture laid into a note that is typed as it looks', () => {
  it('is a line of its own after the line of the caret, and a line with no words opens under it with the caret in it', () => {
    const stepped = pictureLaid(blocksOfNote('One\n\nTwo'), { block: 0, item: 0, offset: 1 }, PNG)
    heldAfter(stepped)
    expect(stepped.blocks).toEqual([{ block: 'text', runs: [{ text: 'One' }] }, { block: 'picture', src: PNG, alt: '' }, { block: 'text', runs: [{ text: 'Two' }] }])
    expect(stepped.caret).toEqual({ block: 1, item: 0, offset: 0, opens: 'text' })
    const next = pictureLaid(stepped.blocks, stepped.caret, JPEG)
    heldAfter(next)
    expect(next.blocks.map((block) => (block.block === 'picture' ? block.src : block.block))).toEqual(['text', PNG, JPEG, 'text'])
    const under = typed(next.blocks, next.caret, 'Seen at six')
    heldAfter(under)
    expect(kinds(under.blocks)).toEqual(['text', 'picture', 'picture', 'text', 'text'])
  })

  it('stands after the selected words, parts a list where the caret is in one, and stands last where the look has no place in hand', () => {
    const list = pictureLaid(blocksOfNote('- a\n- b\n- c'), { from: { block: 0, item: 0, offset: 0 }, to: { block: 0, item: 1, offset: 1 } }, PNG)
    heldAfter(list)
    expect(kinds(list.blocks)).toEqual(['list', 'picture', 'list'])
    const last = pictureLaid(blocksOfMarks('One\n\n![gate](picture 1)', [JPEG], AS_NOTE).blocks, null, PNG)
    heldAfter(last)
    expect(last.blocks.map((block) => (block.block === 'picture' ? block.src : block.block))).toEqual(['text', JPEG, PNG])
    const first = pictureLaid([], null, PNG)
    heldAfter(first)
    expect(kinds(first.blocks)).toEqual(['picture'])
  })

  it('is refused where the note has no room for one more block or for the line that names it', () => {
    const full = blocksOfNote(Array.from({ length: AS_NOTE.bounds.blocks }, (_, n) => `Line ${n}`).join('\n\n'))
    expect(pictureLaid(full, null, PNG)).toEqual({ ok: false, why: BLOCKS_FULL })
    expect(pictureLaid(blocksOfNote('a'.repeat(AS_NOTE.bounds.text - 5)), null, PNG)).toEqual({ ok: false, why: NO_ROOM })
  })
})

describe('words pasted into a note that holds a picture and is typed as it looks', () => {
  it('are laid: what the look writes is read with the pictures of the note in hand', () => {
    const blocks = blocksOfMarks('One\n\n![gate](picture 1)', [PNG], AS_NOTE).blocks
    const { stepped } = pasted(blocks, { block: 0, item: 0, offset: 3 }, ' and two')
    heldAfter(stepped)
    expect(stepped.blocks).toEqual([{ block: 'text', runs: [{ text: 'One and two' }] }, { block: 'picture', src: PNG, alt: 'gate' }])
  })
})

describe('two notes held against each other', () => {
  const note = (src: string, shows = 'gate') => blocksOfMarks(`One\n\n![${shows}](picture 1)`, [src], AS_NOTE).blocks

  it('say the same where their words, their marks and their pictures are the same, whichever text holds a picture', () => {
    expect(sameBlocks(note(PNG), note(`${PNG.slice(0, 40)}${PNG.slice(40)}`))).toBe(true)
    expect(sameBlocks(note(PNG), note(JPEG))).toBe(false)
    expect(sameBlocks(note(PNG), note(PNG, 'yard'))).toBe(false)
    expect(sameBlocks([...note(PNG), ...note(JPEG)], [...note(JPEG), ...note(PNG)])).toBe(false)
  })
})

describe('a caret beside a picture of a note that is typed as it looks', () => {
  const note = (markdown: string, ...srcs: string[]) => blocksOfMarks(markdown, srcs, AS_NOTE).blocks
  const SHOWN = '![gate](picture 1)'
  const before = (block: number): Caret => ({ block, item: 0, offset: 0 })
  const after = (block: number): Caret => ({ block, item: 0, offset: 1 })
  const inWords = (block: number, offset: number): Caret => ({ block, item: 0, offset })
  /** Every block by what it says: the words of a line, the picture itself. */
  const said = (blocks: readonly ExplanationBlock[]): string[] => blocks.map((block) => (block.block === 'picture' ? (block.src ?? '') : block.block === 'list' ? block.items.map(wordsOfRuns).join('|') : block.block === 'code' ? block.text : block.block === 'video' ? '' : wordsOfRuns(block.runs)))
  /** The blocks after a step that was done and is held. */
  const after2 = (stepped: Stepped): ExplanationBlock[] => {
    heldAfter(stepped)
    return stepped.blocks
  }
  const last = note(`One\n\n${SHOWN}`, PNG)
  const first = note(`${SHOWN}\n\nOne`, PNG)
  const mid = note(`One\n\n${SHOWN}\n\nTwo`, PNG)
  const two = note('![gate](picture 1)\n\n![yard](picture 2)', PNG, JPEG)

  it('opens a line of words under the picture where it is typed after it, and above it where it is typed before it', () => {
    const under = typed(last, after(1), 'Seen at six')
    heldAfter(under)
    expect(said(under.blocks)).toEqual(['One', PNG, 'Seen at six'])
    expect(under.caret).toEqual(inWords(2, 11))
    const above = typed(first, before(0), 'Look')
    heldAfter(above)
    expect(said(above.blocks)).toEqual(['Look', PNG, 'One'])
    expect(above.caret).toEqual(inWords(0, 4))
    const between = typed(two, after(0), 'Then')
    heldAfter(between)
    expect(said(between.blocks)).toEqual([PNG, 'Then', JPEG])
  })

  it('has a second picture laid under it where the caret stands after it, and above it where before', () => {
    expect(said(after2(pictureLaid(first, after(0), JPEG)))).toEqual([PNG, JPEG, 'One'])
    expect(said(after2(pictureLaid(first, before(0), JPEG)))).toEqual([JPEG, PNG, 'One'])
  })

  it('opens the line with no words there by Enter, and changes no block', () => {
    const under = newParagraph(last, after(1))
    heldAfter(under)
    expect(under).toMatchObject({ blocks: last, caret: { block: 1, item: 0, offset: 0, opens: 'text' } })
    expect(newParagraph(first, before(0))).toMatchObject({ blocks: first, caret: { block: -1, item: 0, offset: 0, opens: 'text' } })
    expect(newParagraph(last, before(1))).toMatchObject({ blocks: last, caret: { block: 0, item: 0, offset: 3, opens: 'text' } })
  })

  it('goes with its line by Backspace right after it and by Delete right before it', () => {
    const back = deleted(mid, after(1), 'back')
    heldAfter(back)
    expect(said(back.blocks)).toEqual(['One', 'Two'])
    expect(back.caret).toEqual(inWords(0, 3))
    const forward = deleted(mid, before(1), 'forward')
    heldAfter(forward)
    expect(said(forward.blocks)).toEqual(['One', 'Two'])
    expect(forward.caret).toEqual(inWords(1, 0))
    const only = deleted(note(SHOWN, PNG), after(0), 'back')
    heldAfter(only)
    expect(only).toMatchObject({ blocks: [], caret: { block: -1, item: 0, offset: 0, opens: 'text' } })
  })

  it('between two pictures the one on the side of the key goes, and the caret stays beside the other', () => {
    expect(deleted(two, after(0), 'forward')).toMatchObject({ blocks: [{ src: PNG }], caret: after(0) })
    expect(deleted(two, before(1), 'back')).toMatchObject({ blocks: [{ src: JPEG }], caret: before(0) })
    expect(deleted(two, after(0), 'back')).toMatchObject({ blocks: [{ src: JPEG }], caret: before(0) })
    expect(deleted(two, before(1), 'forward')).toMatchObject({ blocks: [{ src: PNG }], caret: after(0) })
  })

  it('is where the caret goes first, and nothing is taken, where a deleting key is pressed in the line beside it', () => {
    const steps: Array<[at: Caret, toward: 'back' | 'forward', stands: Caret]> = [
      [inWords(2, 0), 'back', after(1)],
      [inWords(0, 3), 'forward', before(1)],
      [{ ...before(1), opens: 'text' }, 'back', after(1)],
      [{ ...inWords(0, 3), opens: 'text' }, 'forward', before(1)],
      [after(1), 'forward', inWords(2, 0)],
      [before(1), 'back', inWords(0, 3)],
    ]
    for (const [at, toward, stands] of steps) expect(deleted(mid, at, toward), JSON.stringify(at)).toEqual({ ok: true, blocks: mid, caret: stands })
  })

  it('goes with the words of a range that spans it, in one step; a picture that an end of the range stands outside of stays', () => {
    const across = deleted(mid, { from: inWords(0, 1), to: inWords(2, 2) }, 'back')
    heldAfter(across)
    expect(said(across.blocks)).toEqual(['Oo'])
    expect(across.caret).toEqual(inWords(0, 1))
    const alone = deleted(mid, { from: before(1), to: after(1) }, 'back')
    heldAfter(alone)
    expect(said(alone.blocks)).toEqual(['One', 'Two'])
    expect(alone.caret).toEqual({ ...inWords(0, 3), opens: 'text' })
    expect(deleted(mid, { from: inWords(0, 1), to: before(1) }, 'back')).toMatchObject({ blocks: [{ runs: [{ text: 'O' }] }, { src: PNG }, {}], caret: inWords(0, 1) })
    expect(deleted(mid, { from: after(1), to: inWords(2, 1) }, 'back')).toMatchObject({ blocks: [{}, { src: PNG }, { runs: [{ text: 'wo' }] }], caret: inWords(2, 0) })
    const over = typed(mid, { from: before(1), to: after(1) }, 'Gone')
    heldAfter(over)
    expect(said(over.blocks)).toEqual(['One', 'Gone', 'Two'])
  })
})
