import { describe, expect, it } from 'vitest'
import { describedByAnswer } from './activity'

/*
 * The line that the chat writes for a call of focus_layers that raises a layer, lets it down or puts all layers
 * back, once the tool has answered: what became of it by the word of the answer, in fixed words.
 */

const TOOL = 'mcp__superglass__focus_layers'
const CALLS = [
  { call: { raise: 'Kelp' }, ask: 'raise a layer', done: 'Raised a layer' },
  { call: { letDown: 'Kelp' }, ask: 'let a layer down', done: 'Let a layer down' },
  { call: { putAllBack: true }, ask: 'put all layers back', done: 'Put all layers back' },
] as const

const line = (call: object, answer: string): string | undefined => describedByAnswer(TOOL, { id: 'tidepool', ...call })?.(answer).line
/** The answer of the tool: its first sentence, then the word of the page. */
const toolSays = (word: string): string => `Asked for the layers of the tide pool, with nothing saved.\nWhat became of it: ${word}.\nThe person now sees: the 3D view.`

describe('the line of the chat for a raise that was answered', () => {
  it.each(CALLS)('says $done only where the word of the page says done', ({ call, done }) => {
    expect(line(call, toolSays('done; Kelp raised 240'))).toBe(done)
    expect(line(call, toolSays('waited then done'))).toBe(done)
  })

  it.each(CALLS)('says that it was asked and not done, with the word, for $ask', ({ call, ask }) => {
    for (const word of ['refused: The bottom layer stays where it is', 'nothing to do; Kelp is not raised', 'held back', 'dropped: the hand was busy. The person was typing', 'dropped: an earlier request was in work']) {
      expect(line(call, toolSays(word)), word).toBe(`Asked to ${ask}, which was not done (${word}.)`)
    }
  })

  it('takes the one sentence of a list that was dropped as the word', () => {
    const dropped = 'An earlier request was in work. This request is done at once or not at all: nothing was changed. Try again.'
    expect(line(CALLS[0].call, dropped)).toBe(`Asked to raise a layer, which was not done (${dropped})`)
  })

  it('says so where the answer does not say what became of it', () => {
    expect(line(CALLS[0].call, 'Asked to raise the layer Kelp one step, with nothing saved.\nNobody has it open.')).toBe('Asked to raise a layer; the page did not say what became of it')
    expect(line(CALLS[2].call, 'One sentence.\nA second.\nA third.\nWhat became of it: done.')).toBe('Asked to put all layers back; the page did not say what became of it')
  })

  it('cuts the word at 200 letters and never says the name of the layer', () => {
    const said = line({ raise: 'Kelp forest' }, toolSays(`refused: ${'w'.repeat(100_000)}`)) ?? ''
    expect(said.length).toBe('Asked to raise a layer, which was not done ('.length + 200 + 1)
    expect(said).not.toContain('Kelp')
    expect(Math.max(...CALLS.map(({ call }) => (line(call, toolSays('z'.repeat(5000))) ?? '').length))).toBe(251)
  })

  it('is made of the answer for the three alone: a focus, a hide and a show keep the line of the call', () => {
    for (const { call } of CALLS) expect(describedByAnswer(TOOL, { id: 'tidepool', ...call })).toBeDefined()
    for (const call of [{ layers: ['Sand'] }, { hide: ['Sand'] }, { show: ['Sand'] }, {}, { raise: 7 }, { putAllBack: false }]) expect(describedByAnswer(TOOL, { id: 'tidepool', ...call })).toBeUndefined()
  })
})
