import { describe, expect, it } from 'vitest'
import { describedByAnswer, describeToolCall } from './activity'

/*
 * The line that the chat writes for a call of focus_layers that cuts the stack at a layer or takes the cut away:
 * what was asked, and once the tool has answered what became of it, in fixed words and never the name of a layer.
 */

const TOOL = 'mcp__superglass__focus_layers'
const CUT = 'show one layer and those beneath it'
const END = 'take the cut of layers away'

const asked = (cut: unknown): string => describeToolCall(TOOL, { id: 'pier', cut }).line
const answered = (cut: unknown, word: string): string | undefined =>
  describedByAnswer(TOOL, { id: 'pier', cut })?.(`Asked for a cut of the pier.\nWhat became of it: ${word}.\nThe person now sees: the 3D view.`).line

describe('the line of the chat for a cut of the layers', () => {
  it('says what was asked until the tool has answered', () => {
    expect(asked('Piles')).toBe(`Asked to ${CUT}`)
    for (const none of ['none', ' None ']) expect(asked(none)).toBe(`Asked to ${END}`)
  })

  it('says it as done only where the word of the page says done', () => {
    expect(answered('Piles', 'done; Showing "Piles" alone')).toBe('Showed one layer and those beneath it')
    expect(answered('none', 'waited then done')).toBe('Took the cut of layers away')
  })

  it('else says that it was not done, with the word', () => {
    for (const word of ['nothing to do; no cut stands', 'held back', 'dropped: the hand was busy. The person was typing']) {
      expect(answered('none', word)).toBe(`Asked to ${END}, which was not done (${word}.)`)
      expect(answered('Piles', word)).toBe(`Asked to ${CUT}, which was not done (${word}.)`)
    }
  })

  it('never says the name of the layer, whatever it holds', () => {
    for (const name of [String.fromCodePoint(0x1b, 0x5b, 0x33, 0x31, 0x6d, 0x202e, 0x200b, 0), 'k'.repeat(10_000), '__proto__']) expect(asked(name)).toBe(`Asked to ${CUT}`)
  })

  it('says a form that the tool refuses as the call without it', () => {
    for (const cut of [['Piles'], 7, null]) {
      expect(asked(cut)).toBe(asked(undefined))
      expect(answered(cut, 'done')).toBeUndefined()
    }
  })
})
