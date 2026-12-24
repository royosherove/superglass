import { describe, expect, it } from 'vitest'
import { marksOfBlocks } from '../../../model/explanationMarks'
import type { ExplanationBlock } from '../../../model/types'
import { asCode, NO_ROOM } from './noteDocSteps'
import type { Caret } from './noteDocSteps'
import { heldAfter } from './noteDocStepsTestkit'
import { blocksOfNote, sign } from './noteDocStepsTexts'
import { TICKS } from './noteFencedTexts'
import { IN_NO_WORDS, pasted } from './noteLooksTyping'

/**
 * A text with fences from a clipboard or a drag is a stranger's: every count of it has a bound, and it is laid
 * as the reader keeps it or refused with a sentence that stands. Hostile letters are written by their numbers.
 */

const TICK = sign(0x60)
const fenced = (text: string, fence = TICKS): string => `${fence}\n${text}\n${fence}`
const codes = (blocks: readonly ExplanationBlock[]): string[] => blocks.flatMap((block) => (block.block === 'code' ? [block.text] : []))
const END_OF_RIM: Caret = { block: 0, item: 0, offset: 3 }

/** The blocks of code after a paste into a note with no words that is done, held to what every step is held to. */
function laidCodes(text: string): string[] {
  const { stepped } = pasted([], IN_NO_WORDS, text)
  heldAfter(stepped)
  return codes(stepped.blocks)
}

describe('a stranger\'s text with fences, pasted where a note is typed as it looks', () => {
  it('lays a block of 9,990 letters into a note with no words, and has no room for it beside words', () => {
    const text = fenced('x'.repeat(9_990))
    expect(laidCodes(text)).toEqual(['x'.repeat(9_990)])
    expect(pasted(blocksOfNote('rim'), END_OF_RIM, `\n${text}`).stepped).toEqual({ ok: false, why: NO_ROOM })
  })

  it('lays 4,990 lines of one letter as one block; 5,000 are cut by the bound of the dialog inside the block, and what is left has no room for its closing fence', () => {
    const lines = (count: number): string => Array.from({ length: count }, () => 'x').join('\n')
    expect(laidCodes(fenced(lines(4_990)))).toEqual([lines(4_990)])
    expect(pasted([], IN_NO_WORDS, fenced(lines(5_000)))).toEqual({ stepped: { ok: false, why: NO_ROOM }, cut: true })
  })

  it('lays a block as far as the bound of the dialog cuts it, where what is left has room for its fences, and says that the text was cut', () => {
    const { stepped, cut } = pasted([], IN_NO_WORDS, `${TICKS}${'w'.repeat(40)}\n${'spoke 12\n'.repeat(1_200)}`)
    heldAfter(stepped)
    expect(cut).toBe(true)
    const [block, ...more] = codes(stepped.blocks)
    expect(more).toEqual([])
    expect(block.startsWith('spoke 12\nspoke 12\n')).toBe(true)
    expect(block.length).toBeGreaterThan(9_900)
  })

  it('lays the block of a fence of 4,990 signs between the fences of the writer', () => {
    const { stepped } = pasted([], IN_NO_WORDS, fenced('true', TICK.repeat(4_990)))
    heldAfter(stepped)
    expect(marksOfBlocks(stepped.blocks)).toBe(fenced('true'))
  })

  it('has no room for a text of two fences of 5,000 signs: the bound of the dialog cuts the second, which then closes nothing and is a line of the block', () => {
    expect(pasted([], IN_NO_WORDS, fenced('true', TICK.repeat(5_000))).stepped).toEqual({ ok: false, why: NO_ROOM })
  })

  it('takes opening fences that are each one sign shorter than the one before for the lines of one block', () => {
    const shorter = [6, 5, 4, 3].map((signs) => TICK.repeat(signs)).join('\n')
    expect(laidCodes(`${shorter}\ntrue`)).toEqual([`${[5, 4, 3].map((signs) => TICK.repeat(signs)).join('\n')}\ntrue`])
  })

  it.each([
    ['__proto__', 'constructor'],
    ['constructor', '__proto__'],
    ['toString', 'hasOwnProperty'],
  ])('leaves out the word %s after the signs and lays the block %s as its letters', (word, text) => {
    expect(laidCodes(`${TICKS}${word}\n${text}\n${TICKS}`)).toEqual([text])
  })

  it.each([0xa0, 0x200d, 0x202e, 0, 0xd83d])('lays a block that holds the letter %i as the reader keeps it', (point) => {
    const text = `spoke${String.fromCharCode(point)}12\n${String.fromCharCode(point)}`
    expect(laidCodes(fenced(text))).toEqual([asCode(text)])
  })

  it.each([0xa0, 0x200d, 0x202e, 0, 0xd83d])('reads the letter %i on the line of a fence as the reader of blocks reads it: after the signs that open, and after those that would close', (point) => {
    const unseen = String.fromCharCode(point)
    for (const text of [`${TICKS}${unseen}\ntrue\n${TICKS}`, `${TICKS}\ntrue\n${TICKS}${unseen}`]) {
      const laid = laidCodes(text)
      expect(laid).toHaveLength(1)
      expect(laid).toEqual(codes(blocksOfNote(text)))
    }
  })

  it('lays an element of a page and a script between two fences as the letters of a block', () => {
    const page = '<img src="x" onerror="alert(1)">\n<script>alert(2)</script>'
    expect(laidCodes(fenced(page))).toEqual([page])
  })

  it('lays a block and 9,000 line breaks: the lines with no words cost no step each', () => {
    expect(laidCodes(`${fenced('true')}${'\n'.repeat(9_000)}`)).toEqual(['true'])
  })
})
