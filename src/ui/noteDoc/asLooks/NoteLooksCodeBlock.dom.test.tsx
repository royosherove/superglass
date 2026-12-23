// @vitest-environment jsdom
import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { CODE_AS_MARKDOWN } from '../noteDocWords'
import { HEBREW, sign } from './noteDocStepsTexts'
import { amongCodeLines, pointOf, standOf, wordsRead } from './noteLooksPlaces'
import { carried, composed, key, markdown, said, select, selection, shows, surface, tags } from './noteLooksDomKit'

/*
 * A block of code in the look of a sticky note that is typed into, in a DOM without layout and without editing:
 * the places beside it, and that no event of a browser changes a letter of it. Real keys and a real pointer are
 * held in the running app (e2e/note-fence.spec.ts). The words are a made-up firing log of a pottery.
 */

const FENCE = sign(0x60).repeat(3)
const fenced = (text: string, fence = FENCE): string => `${fence}\n${text}\n${fence}`
const SCHEDULE = 'cone 06\n  hold 10 min'
const LOG = `Bisque firing\n\n${fenced(SCHEDULE)}\n\nGlaze firing`

const block = () => surface().querySelector('pre')!
const letters = () => block().firstChild as Text
/** The caret of the page among the letters of the block, or a selection from a place of a line to there. */
const among = (offset: number, from?: [line: number, offset: number]): void => {
  const start = from ? pointOf(surface(), { line: from[0], offset: from[1] })! : [letters(), offset] as const
  act(() => selection().setBaseAndExtent(start[0], start[1], letters(), offset))
}

/** A change that a browser is about to make, with the range that it names for it where it names one: true where the look cancelled it. */
function about(inputType: string, data: string | null = null, named?: { startContainer: Node; startOffset: number; endContainer: Node; endOffset: number }): boolean {
  const event = Object.assign(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType, data }), named ? { getTargetRanges: () => [named] } : {})
  act(() => void surface().dispatchEvent(event))
  return event.defaultPrevented
}

const unchanged = (): void => {
  expect(markdown()).toBe(LOG)
  expect(block().textContent).toBe(SCHEDULE)
  expect(block().childNodes).toHaveLength(1)
  expect(said()).toEqual([CODE_AS_MARKDOWN])
}

describe('a block of code in the look of a note that is typed into', () => {
  it('is a line with no words between the lines of words: a letter typed in the paragraph under it lands in that paragraph, and the block holds its text to the letter', () => {
    shows(LOG)
    expect(wordsRead(surface())).toEqual(['Bisque firing', null, 'Glaze firing'])
    select(2, 5)
    expect(about('insertText', 'd')).toBe(true)
    expect(markdown()).toBe(`Bisque firing\n\n${fenced(SCHEDULE)}\n\nGlazed firing`)
    expect(block().textContent).toBe(SCHEDULE)
    expect(block().childNodes).toHaveLength(1)
    expect(said()).toEqual([])
  })

  it('has two places, before its first letter and after its last, there and back; any point between them is among its lines', () => {
    shows(LOG)
    const [text, end] = [letters(), SCHEDULE.length]
    expect(pointOf(surface(), { line: 1, offset: 0 })).toEqual([text, 0])
    expect(pointOf(surface(), { line: 1, offset: 1 })).toEqual([text, end])
    expect([0, 4, end].map((offset) => standOf(surface(), text, offset))).toEqual([{ line: 1, offset: 0 }, { line: 1, offset: 1 }, { line: 1, offset: 1 }])
    expect([0, 1, 4, end - 1, end].map((offset) => amongCodeLines(surface(), text, offset))).toEqual([false, true, true, true, false])
    // The points beside the block in what holds it are its two places too, and are not among its lines.
    const holds = block().parentElement!
    const at = [...holds.childNodes].indexOf(block())
    expect([at, at + 1].map((offset) => standOf(surface(), holds, offset))).toEqual([{ line: 1, offset: 0 }, { line: 1, offset: 1 }])
    expect(amongCodeLines(surface(), holds, at)).toBe(false)
    expect(amongCodeLines(surface(), pointOf(surface(), { line: 0, offset: 3 })![0], 3)).toBe(false)
  })

  it('takes typing at its two places: a letter after it opens a line of words under it, one before it a line above it', () => {
    shows(LOG)
    select(1, 1)
    about('insertText', 'x')
    expect(markdown()).toBe(`Bisque firing\n\n${fenced(SCHEDULE)}\n\nx\n\nGlaze firing`)
    select(1, 0)
    about('insertText', 'y')
    expect(markdown()).toBe(`Bisque firing\n\ny\n\n${fenced(SCHEDULE)}\n\nx\n\nGlaze firing`)
    expect(block().textContent).toBe(SCHEDULE)
    expect(said()).toEqual([])
  })

  it.each<[name: string, press: () => unknown]>([
    ['a letter', () => about('insertText', 'z')],
    ['Enter', () => about('insertParagraph')],
    ['Backspace', () => about('deleteContentBackward')],
    ['Delete', () => about('deleteContentForward')],
    ['a word taken away', () => about('deleteWordBackward')],
    ['Cut', () => carried('cut', {})],
    ['a paste of words', () => carried('paste', { 'text/plain': 'ash glaze' })],
  ])('changes nothing and says why where the caret stands among its lines: %s', (_name, press) => {
    shows(LOG)
    among(4)
    expect(press()).toBe(true)
    unchanged()
    // The next step that is done takes the sentence away.
    select(0, 6)
    about('insertText', '!')
    expect(said()).toEqual([])
  })

  it('is not taken by a deleting key or by Cut where a selection ends among its lines, and nothing is laid on the clipboard', () => {
    shows(LOG)
    among(4, [0, 2])
    about('deleteContentBackward')
    unchanged()
    const held: Record<string, string> = {}
    carried('cut', held)
    expect(held).toEqual({})
    unchanged()
  })

  it.each<[name: string, line: number, offset: number, inputType: string]>([
    ['Backspace after its last letter', 1, 1, 'deleteContentBackward'],
    ['Delete before its first letter', 1, 0, 'deleteContentForward'],
    ['Delete at the end of the line above', 0, 13, 'deleteContentForward'],
    ['Backspace at the start of the line under', 2, 0, 'deleteContentBackward'],
    ['the words to the start of the line taken away after its last letter', 1, 1, 'deleteHardLineBackward'],
  ])('is not taken by a deleting key at a caret beside it: %s', (_name, line, offset, inputType) => {
    shows(LOG)
    select(line, offset)
    about(inputType)
    unchanged()
  })

  it('is not taken where a browser names words for a key at a caret that reach into it: a word taken away from the start of the line under it', () => {
    shows(LOG)
    select(2, 0)
    const under = pointOf(surface(), { line: 2, offset: 0 })!
    about('deleteWordBackward', null, { startContainer: letters(), startOffset: 0, endContainer: under[0], endOffset: under[1] })
    unchanged()
  })

  it('goes with the words of a selection that holds it whole, in one step, and one step back gives it again', () => {
    shows(LOG)
    select(0, 7, 2, 6)
    about('deleteContentBackward')
    expect(markdown()).toBe('Bisque firing')
    expect(surface().querySelector('pre')).toBeNull()
    key({ key: 'z', ctrlKey: true })
    expect(markdown()).toBe(LOG)
    expect(block().textContent).toBe(SCHEDULE)
  })

  it('loses what an input method wrote among its lines when the look is drawn again, and says why', async () => {
    shows(LOG)
    among(4)
    act(() => void surface().dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })))
    letters().insertData(4, HEBREW)
    await composed(HEBREW)
    unchanged()
  })

  it('takes what an input method composed after its last letter as a line of words under it, and its own text is as it was', async () => {
    shows(LOG)
    select(1, 1)
    act(() => void surface().dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })))
    letters().appendData(HEBREW)
    await composed(HEBREW)
    expect(markdown()).toBe(`Bisque firing\n\n${fenced(SCHEDULE)}\n\n${HEBREW}\n\nGlaze firing`)
    expect(block().textContent).toBe(SCHEDULE)
    expect(said()).toEqual([])
  })

  it('keeps the Markdown to the letter while no block changes, and is written between the fences of the writer by the first step that changes a line', () => {
    const tildes = `One\n\n~~~~\n${SCHEDULE}\n~~~~\n\nTwo`
    shows(tildes)
    select(0, 3)
    about('insertParagraph')
    expect(markdown()).toBe(tildes)
    about('insertText', 'x')
    expect(markdown()).toBe(`One\n\nx\n\n${fenced(SCHEDULE)}\n\nTwo`)
    expect(block().textContent).toBe(SCHEDULE)
  })

  it('shows the text of a stranger as the letters of one text node: the look holds no element that the renderer does not draw', () => {
    const LT = sign(0x3c)
    const markup = `${LT}img src="https://pictures.example/a.png" onerror="alert(1)">\n${LT}script>alert(2)${LT}/script>`
    shows(`Seen\n\n${fenced(markup)}\n\nEnd`)
    expect(tags()).toEqual(['DIV', 'P', 'PRE'])
    expect(block().childNodes).toHaveLength(1)
    expect(block().firstChild!.nodeType).toBe(Node.TEXT_NODE)
    select(2, 3)
    about('insertText', '!')
    expect(markdown()).toBe(`Seen\n\n${fenced(markup)}\n\nEnd!`)
    expect(tags()).toEqual(['DIV', 'P', 'PRE'])
    expect(block().textContent).toBe(markup)
  })
})
