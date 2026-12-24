import { describe, expect, it } from 'vitest'
import { wordsOfRuns } from '../../../model/explanation'
import { blocksOfMarks } from '../../../model/explanationMarks'
import { AS_NOTE } from '../../../model/explanationRead'
import { JPEG, PNG } from '../../../model/testing/pictures'
import type { ExplanationBlock } from '../../../model/types'
import { linked } from './noteDocLinkStep'
import { asKind, blocksOf, deleted, isEmpty, linesOf, marked, newParagraph, NOT_SAID, NOTHING_TO_DELETE, pictureLaid, typed, wordsByLine } from './noteDocSteps'
import type { Caret, Place, Range } from './noteDocSteps'
import { heldAfter } from './noteDocStepsTestkit'
import { blocksOfNote } from './noteDocStepsTexts'
import { kindPressed } from './noteLooksLineKinds'
import { CODE_AS_MARKDOWN } from '../noteDocWords'

/**
 * A block of code in a note that is typed as it looks: a line with two places, before it (0) and after it (1),
 * that no step changes a letter of. The words are a made-up firing log of a pottery.
 */

const FENCE = '`'.repeat(3)
const fenced = (text: string, fence = FENCE): string => `${fence}\n${text}\n${fence}`
const SCHEDULE = 'cone 06\n  hold 10 min'
const LOG = `Bisque firing\n\n${fenced(SCHEDULE)}\n\nGlaze firing`
const log = (): ExplanationBlock[] => blocksOfNote(LOG)
const at = (block: number, offset: number, item = 0): Place => ({ block, item, offset })
const [BEFORE, AFTER] = [at(1, 0), at(1, 1)]
const CODE = `code:${SCHEDULE}`
const refused = { ok: false, why: CODE_AS_MARKDOWN }

/** Every block as one word: the words of its lines, or what it is. */
const said = (blocks: readonly ExplanationBlock[]): string[] =>
  blocks.map((block) => (block.block === 'code' ? `code:${block.text}` : block.block === 'picture' || block.block === 'video' ? 'picture' : block.block === 'list' ? `list:${block.items.map(wordsOfRuns).join('|')}` : wordsOfRuns(block.runs)))
const codes = (blocks: readonly ExplanationBlock[]): string[] => blocks.flatMap((block) => (block.block === 'code' ? [block.text] : []))

describe('a block of code among the lines of a note that is typed as it looks', () => {
  it('is a line with no words that is never a line without words, and comes back as the block it was', () => {
    const blocks = log()
    expect(wordsByLine(blocks)).toEqual(['Bisque firing', null, 'Glaze firing'])
    expect(linesOf(blocks).map(isEmpty)).toEqual([false, false, false])
    expect(blocksOf(linesOf(blocks))).toEqual(blocks)
  })

  it('has words typed before it as a line of their own above it, and after it as a line under it', () => {
    const above = typed(log(), BEFORE, 'Dry the pots')
    heldAfter(above)
    expect(said(above.blocks)).toEqual(['Bisque firing', 'Dry the pots', CODE, 'Glaze firing'])
    expect(above.caret).toEqual(at(1, 12))
    const under = typed(log(), AFTER, 'Cool slowly')
    heldAfter(under)
    expect(said(under.blocks)).toEqual(['Bisque firing', CODE, 'Cool slowly', 'Glaze firing'])
    expect(under.caret).toEqual(at(2, 11))
  })

  it('has Enter open the line with no words above it from the place before it, and under it from the place after it', () => {
    const above = newParagraph(log(), BEFORE)
    heldAfter(above)
    expect(above).toMatchObject({ blocks: log(), caret: { ...at(0, 13), opens: 'text' } })
    const under = newParagraph(log(), AFTER)
    heldAfter(under)
    expect(under).toMatchObject({ blocks: log(), caret: { ...BEFORE, opens: 'text' } })
    const typedUnder = typed(under.blocks, under.caret, 'Cool slowly')
    heldAfter(typedUnder)
    expect(said(typedUnder.blocks)).toEqual(['Bisque firing', CODE, 'Cool slowly', 'Glaze firing'])
  })

  it.each<[name: string, caret: Caret, toward: 'back' | 'forward']>([
    ['Backspace before it', BEFORE, 'back'],
    ['Delete before it', BEFORE, 'forward'],
    ['Backspace after it', AFTER, 'back'],
    ['Delete after it', AFTER, 'forward'],
    ['Delete at the end of the line above', at(0, 13), 'forward'],
    ['Backspace at the start of the line under', at(2, 0), 'back'],
  ])('is never taken by a deleting key at a caret, which changes nothing and says why: %s', (_name, caret, toward) => {
    expect(deleted(log(), caret, toward)).toEqual(refused)
  })

  it('lets a deleting key close the line with no words that stands open beside it: the caret then stands at the block', () => {
    const open = newParagraph(log(), AFTER)
    heldAfter(open)
    const closed = deleted(open.blocks, open.caret, 'back')
    heldAfter(closed)
    expect(closed).toMatchObject({ blocks: log(), caret: AFTER })
    expect(deleted(closed.blocks, closed.caret, 'back')).toEqual(refused)
  })

  it('goes with the words of a range that holds it from its place before to its place after, in one step', () => {
    const across: Range = { from: at(0, 7), to: at(2, 6) }
    const gone = deleted(log(), across, 'back')
    heldAfter(gone)
    expect(said(gone.blocks)).toEqual(['Bisque firing'])
    const alone = deleted(log(), { from: BEFORE, to: AFTER }, 'back')
    heldAfter(alone)
    expect(said(alone.blocks)).toEqual(['Bisque firing', 'Glaze firing'])
    expect(alone.caret).toEqual({ ...at(0, 13), opens: 'text' })
    const over = typed(log(), { from: AFTER, to: BEFORE }, 'Raku')
    heldAfter(over)
    expect(said(over.blocks)).toEqual(['Bisque firing', 'Raku', 'Glaze firing'])
  })

  it('stays where a range ends at the place beside it and does not hold it', () => {
    const above = deleted(log(), { from: at(0, 6), to: BEFORE }, 'back')
    heldAfter(above)
    expect(said(above.blocks)).toEqual(['Bisque', CODE, 'Glaze firing'])
    const under = deleted(log(), { from: AFTER, to: at(2, 6) }, 'back')
    heldAfter(under)
    expect(said(under.blocks)).toEqual(['Bisque firing', CODE, 'firing'])
  })

  const REACHES: Range = { from: at(0, 0), to: at(2, 5) }

  it('is left as it is by a mark and by an address over a range that reaches it: the lines of words wear them', () => {
    const strong = marked(log(), REACHES, 'strong', true)
    heldAfter(strong)
    expect(strong.blocks).toEqual([{ block: 'text', runs: [{ text: 'Bisque firing', strong: true }] }, { block: 'code', text: SCHEDULE }, { block: 'text', runs: [{ text: 'Glaze', strong: true }, { text: ' firing' }] }])
    const address = 'https://kiln.example/log'
    const link = linked(log(), REACHES, address)
    heldAfter(link)
    expect(link.blocks).toEqual([{ block: 'text', runs: [{ text: 'Bisque firing', link: address }] }, { block: 'code', text: SCHEDULE }, { block: 'text', runs: [{ text: 'Glaze', link: address }, { text: ' firing' }] }])
  })

  it('stays a block under every kind that a range which reaches it is made: the lines of words turn', () => {
    const items = asKind(log(), REACHES, 'bullet')
    heldAfter(items)
    expect(said(items.blocks)).toEqual(['list:Bisque firing', CODE, 'list:Glaze firing'])
    const heading = kindPressed(log(), REACHES, 'heading')
    if (!heading) throw new Error('no step')
    heldAfter(heading)
    expect(heading.blocks.map((block) => block.block)).toEqual(['heading', 'code', 'heading'])
    expect(codes(heading.blocks)).toEqual([SCHEDULE])
    const beside = asKind(log(), BEFORE, 'heading')
    heldAfter(beside)
    expect(beside.blocks).toEqual(log())
  })

  it('has a picture laid at the place before it stand above it, and at the place after it under it', () => {
    const above = pictureLaid(log(), BEFORE, PNG)
    heldAfter(above)
    expect(above.blocks.map((block) => block.block)).toEqual(['text', 'picture', 'code', 'text'])
    const under = pictureLaid(log(), AFTER, PNG)
    heldAfter(under)
    expect(under.blocks.map((block) => block.block)).toEqual(['text', 'code', 'picture', 'text'])
    expect(codes(under.blocks)).toEqual([SCHEDULE])
  })

  it('stays between two pictures whatever deleting key is pressed beside it: a picture goes from its own places alone', () => {
    const blocks = blocksOfMarks(`![kiln](picture 1)\n\n${fenced(SCHEDULE)}\n\n![shelf](picture 2)`, [PNG, JPEG], AS_NOTE).blocks
    expect(said(blocks)).toEqual(['picture', CODE, 'picture'])
    for (const [caret, toward] of [[BEFORE, 'back'], [BEFORE, 'forward'], [AFTER, 'back'], [AFTER, 'forward'], [at(0, 1), 'forward'], [at(2, 0), 'back']] as const) expect(deleted(blocks, caret, toward)).toEqual(refused)
    const first = deleted(blocks, at(0, 1), 'back')
    heldAfter(first)
    expect(said(first.blocks)).toEqual([CODE, 'picture'])
    const last = deleted(blocks, at(2, 0), 'forward')
    heldAfter(last)
    expect(said(last.blocks)).toEqual(['picture', CODE])
    const between = typed(blocks, AFTER, 'Stilts under each pot')
    heldAfter(between)
    expect(said(between.blocks)).toEqual(['picture', CODE, 'Stilts under each pot', 'picture'])
  })

  it('is typed around as the first, the last and the only line of a note, and a range that holds it leaves a note with no words', () => {
    const only = blocksOfNote(fenced(SCHEDULE))
    const [above, under] = [typed(only, at(0, 0), 'Above'), typed(only, at(0, 1), 'Under')]
    heldAfter(above)
    heldAfter(under)
    expect(said(above.blocks)).toEqual(['Above', CODE])
    expect(said(under.blocks)).toEqual([CODE, 'Under'])
    expect(deleted(only, at(0, 0), 'back')).toEqual({ ok: false, why: NOTHING_TO_DELETE })
    expect(deleted(only, at(0, 1), 'forward')).toEqual({ ok: false, why: NOTHING_TO_DELETE })
    expect(deleted(only, at(0, 0), 'forward')).toEqual(refused)
    expect(deleted(only, at(0, 1), 'back')).toEqual(refused)
    const opened = newParagraph(only, at(0, 0))
    heldAfter(opened)
    expect(opened).toMatchObject({ blocks: only, caret: { block: -1, opens: 'text' } })
    const none = deleted(only, { from: at(0, 0), to: at(0, 1) }, 'back')
    heldAfter(none)
    expect(none).toMatchObject({ blocks: [], caret: { block: -1, opens: 'text' } })
  })

  it('parts a list in two where it stands in the middle of one, and the two stay two after a step in an item', () => {
    const blocks = blocksOfNote(`- wedge\n- throw\n\n${fenced('trim at leather hard')}\n\n- glaze`)
    expect(said(blocks)).toEqual(['list:wedge|throw', 'code:trim at leather hard', 'list:glaze'])
    const item = typed(blocks, at(0, 5, 1), 'n')
    heldAfter(item)
    expect(said(item.blocks)).toEqual(['list:wedge|thrown', 'code:trim at leather hard', 'list:glaze'])
    const numbered = asKind(blocks, { from: at(0, 0), to: at(2, 5) }, 'number')
    heldAfter(numbered)
    expect(numbered.blocks.map((block) => (block.block === 'list' ? `${block.ordered} ${block.items.length}` : block.block))).toEqual(['true 2', 'code', 'true 1'])
  })

  it('keeps two blocks to the letter through steps in the lines of words: blanks at the ends of lines, tabs, a line with no letter, three backticks inside a longer fence', () => {
    const [ramp, nested] = ['cone 6  \n\tramp 100 an hour\n\nhold 10 ', `${FENCE}\nno fence of the note\n${FENCE}`]
    const blocks = blocksOfNote(`Log\n\n${fenced(ramp)}\n\nBetween firings\n\n${fenced(nested, '`'.repeat(4))}\n\nEnd`)
    expect(codes(blocks)).toEqual([ramp, nested])
    const steps = [typed(blocks, at(2, 7), ' the'), deleted(blocks, at(4, 3), 'back'), newParagraph(blocks, at(0, 2)), marked(blocks, { from: at(0, 0), to: at(4, 3) }, 'em', true), asKind(blocks, at(2, 0), 'bullet')]
    for (const stepped of steps) {
      heldAfter(stepped)
      expect(codes(stepped.blocks)).toEqual([ramp, nested])
    }
  })

  it.each([['backtick', '`'], ['tilde', '~']])('does not let a line of words begin as a fence: the third %s typed at the start of a line is refused as in a note with no block', (_name, sign) => {
    const two = sign.repeat(2)
    expect(typed(blocksOfNote(`${LOG}\n\n${two}`), at(3, 2), sign)).toEqual({ ok: false, why: NOT_SAID })
    expect(typed(blocksOfNote(`${two}\n\n${LOG}`), at(0, 2), sign)).toEqual({ ok: false, why: NOT_SAID })
    expect(typed(blocksOfNote(`${LOG}\n${two}`), at(2, 15), sign)).toEqual({ ok: false, why: NOT_SAID })
  })
})
