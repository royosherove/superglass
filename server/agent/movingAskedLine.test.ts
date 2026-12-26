import { describe, expect, it } from 'vitest'
import { describedByAnswer, describeToolCall } from './activity'

/*
 * The line that the chat writes for a call of set_view with "moving": what was asked in fixed words while the
 * tool is at work, and once it has answered what became of it by the word of the answer. A value that the word
 * does not take is never repeated.
 */

const TOOL = 'mcp__superglass__set_view'
const CALLS = [
  { call: { moving: false }, ask: 'hold the moving dashes and glows still', done: 'Held the moving dashes and glows still' },
  { call: { moving: true }, ask: 'let the dashes and glows move again', done: 'Let the dashes and glows move again' },
] as const

const line = (call: object, answer: string): string | undefined => describedByAnswer(TOOL, { id: 'orrery', ...call })?.(answer).line
/** The answer of the tool: its first sentence, then the word of the page. */
const toolSays = (word: string): string => `Asked for the switch "moving" of the page of the person.\nWhat became of it: ${word}\nThe person now sees: the 3D view.`
/** A text made from the numbers of its marks: an escape, a bell, a mark that turns the direction of a line and a mark of no width. */
const MARKS = String.fromCodePoint(0x1b, 0x07, 0x202e, 0x200b)

describe('the line of the chat for the word moving of set_view', () => {
  it.each(CALLS)('says that it was asked to $ask while the tool is at work', ({ call, ask }) => {
    expect(describeToolCall(TOOL, { id: 'orrery', ...call })).toEqual({ line: `Asked to ${ask}`, kind: 'view' })
  })

  it.each(CALLS)('says $done only where the word of the page says done', ({ call, done }) => {
    expect(line(call, toolSays('done; the switch holds until the page is loaded again, and no drawing is changed.'))).toBe(done)
  })

  it.each(CALLS)('says that it was asked and not done, with the word, for $ask', ({ call, ask }) => {
    const words = [
      'nothing to do; the page holds dashes and glows still already.',
      'refused: The page of the person says "Your system reduces motion": every moving dash and pulsing glow holds still there already, and nothing was changed.',
      'held back: The person is presenting.',
      'dropped: the hand was busy. The person was typing.',
    ]
    for (const word of words) expect(line(call, toolSays(word)), word).toBe(`Asked to ${ask}, which was not done (${word})`)
  })

  it('says a value that is no boolean in the fixed words of any switch, never the value', () => {
    for (const value of ['off', `false${MARKS}`, 0, null, ['false'], { held: true }, '__proto__']) {
      const said = describeToolCall(TOOL, { id: 'orrery', moving: value }).line
      expect(said, JSON.stringify(value)).toBe('Asked to turn a switch of the page')
    }
  })

  it('writes every hidden mark of the word of an answer out by its number, and cuts the word at 200 letters', () => {
    const marked = line(CALLS[0].call, toolSays(`refused: ${MARKS}no`)) ?? ''
    for (const mark of MARKS) expect(marked).not.toContain(mark)
    expect(marked).toContain('\\u202e')
    expect((line(CALLS[1].call, toolSays(`refused: ${'z'.repeat(60_000)}`)) ?? '').length).toBeLessThan(CALLS[1].ask.length + 240)
  })
})
