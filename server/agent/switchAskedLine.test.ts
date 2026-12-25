import { describe, expect, it } from 'vitest'
import { describedByAnswer, describeToolCall } from './activity'

/*
 * The line that the chat writes for a call of set_view that turns a switch of the page of the person: what was
 * asked in fixed words while the tool is at work, and once it has answered what became of it by the word of
 * the answer, every mark of that word written out.
 */

const TOOL = 'mcp__superglass__set_view'
const CALLS = [
  { call: { theme: 'dark' }, ask: 'turn the page dark', done: 'Turned the page dark' },
  { call: { theme: 'light' }, ask: 'turn the page light', done: 'Turned the page light' },
  { call: { waits: true }, ask: 'draw the signs for waiting work', done: 'Drew the signs for waiting work' },
  { call: { waits: false }, ask: 'hide the signs for waiting work', done: 'Hid the signs for waiting work' },
  { call: { spotlight: true }, ask: 'turn the spotlight while presenting on', done: 'Turned the spotlight while presenting on' },
  { call: { spotlight: false }, ask: 'turn the spotlight while presenting off', done: 'Turned the spotlight while presenting off' },
] as const

const line = (call: object, answer: string): string | undefined => describedByAnswer(TOOL, { id: 'lighthouse', ...call })?.(answer).line
/** The answer of the tool: its first sentence, then the word of the page. */
const toolSays = (word: string): string => `Asked for a switch of the page of the person.\nWhat became of it: ${word}\nThe person now sees: the 3D view.`
/** A text made from the numbers of its marks: an escape, a bell, a mark that turns the direction of a line and a mark of no width. */
const MARKS = String.fromCodePoint(0x1b, 0x07, 0x202e, 0x200b)

describe('the line of the chat for a switch of the page', () => {
  it.each(CALLS)('says that it was asked to $ask while the tool is at work', ({ call, ask }) => {
    expect(describeToolCall(TOOL, { id: 'lighthouse', ...call })).toEqual({ line: `Asked to ${ask}`, kind: 'view' })
  })

  it.each(CALLS)('says $done only where the word of the page says done', ({ call, done }) => {
    expect(line(call, toolSays('done; the browser of the person keeps it as after their own press.'))).toBe(done)
  })

  it.each(CALLS)('says that it was asked and not done, with the word, for $ask', ({ call, ask }) => {
    for (const word of ['nothing to do; the page is dark already.', 'refused: 8 turns by a program are the most for one page.', 'held back: The person is presenting.', 'dropped: the hand was busy. The person was typing.']) {
      expect(line(call, toolSays(word)), word).toBe(`Asked to ${ask}, which was not done (${word})`)
    }
  })

  it('takes the one sentence of the hold of the chat as the word, and says so where the answer does not say what became of it', () => {
    const held = 'Not turned: the agent turns a switch of the page only in the drawing that its chat is about.'
    expect(line(CALLS[0].call, held)).toBe(`Asked to turn the page dark, which was not done (${held})`)
    expect(line(CALLS[3].call, 'Asked for a switch.\nNobody has it open.')).toBe('Asked to hide the signs for waiting work; the page did not say what became of it')
  })

  it('writes every hidden mark of the word of an answer out by its number, and cuts the word at 200 letters', () => {
    const marked = line(CALLS[1].call, toolSays(`refused: ${MARKS}no`)) ?? ''
    for (const mark of MARKS) expect(marked).not.toContain(mark)
    expect(marked).toContain('\\u202e')
    const long = line(CALLS[1].call, toolSays(`refused: ${'z'.repeat(60_000)}`)) ?? ''
    expect(long.length).toBeLessThan(260)
  })

  it('says a value that is none of the two in fixed words, never the value', () => {
    expect(describeToolCall(TOOL, { id: 'lighthouse', theme: `bright${MARKS}` }).line).toBe('Asked to turn a switch of the page')
    expect(describeToolCall(TOOL, { id: 'lighthouse', waits: 'off' }).line).toBe('Asked to turn a switch of the page')
  })

  it('leaves the line of a call with none of the three words as it was', () => {
    expect(describedByAnswer(TOOL, { id: 'lighthouse', mode: '3d' })).toBeUndefined()
    expect(describeToolCall(TOOL, { id: 'lighthouse', mode: '3d' }).line).toBe('Switched to the 3D view')
  })
})
