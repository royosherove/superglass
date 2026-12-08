import { describe, expect, it } from 'vitest'
import { runsOfMarks } from '../../model/explanationMarks'
import { parseSpans } from '../agent/textBlocks'

/**
 * The explanation's marks are the chat's, and two more (emphasis and the link). For a line with neither, the
 * model's reader answers what the chat's answers, and a run with neither is the chat's span: held here, in a
 * window folder, since the model may not import the chat. The day the chat reads its marks through
 * src/model/explanationMarks.ts, this file goes.
 */

/** The chat's own cases for its spans (src/ui/agent/textBlocks.test.ts). */
const THE_CHATS = ['Use `layout` on **every layer** now', 'a ` b', '2 ** 3 ** 4', '`**kept**`']

const MINE = ['plain words', '**strong** first', 'ends in `code`', 'a ** b', '**not closed', '`` empty', '<b>tag</b> **x**', '**a** and **b**', '`a` `b`', '** spaced **', '5 * 3 = 15', 'path/**/file']

describe('the marks of an explanation and of the chat', () => {
  it.each([...THE_CHATS, ...MINE])('read "%s" alike', (line) => {
    expect(runsOfMarks(line)).toEqual(parseSpans(line))
  })

  it('differ in one thing, by design: marks inside strong words are read, since a run may be strong and code', () => {
    const line = '**a `b` c**'
    expect(parseSpans(line)).toEqual([{ text: 'a `b` c', strong: true }])
    expect(runsOfMarks(line)).toEqual([{ text: 'a ', strong: true }, { text: 'b', code: true, strong: true }, { text: ' c', strong: true }])
  })
})
