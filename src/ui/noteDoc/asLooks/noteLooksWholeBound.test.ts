import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExplanationBlock } from '../../../model/types'
import type { Caret } from './noteDocSteps'
import { endOf } from './noteDocStepsTestkit'
import { blocksOfNote } from './noteDocStepsTexts'
import { THREE_WORDS, listsByTurns } from './noteLooksLongTexts'
import { laid, laidByWholeSteps, LINES_BY_WHOLE_STEPS, TOO_MANY_LINES } from './noteLooksTyping'

/**
 * A text is laid by a step on the whole note for every line in two places: where the reading at the end of the
 * quick way is not the lines that were laid, and in a note that holds a picture. Each such step writes and reads
 * all of the note. These rows hold the bound of lines that stands there, by counts.
 */

/** Whether the quick way ends in nothing, and how many steps a walk took on the whole note. */
const walks = vi.hoisted(() => ({ endInNothing: false, wholeSteps: 0 }))

vi.mock('./noteDocStepsNear', async (original) => {
  const real = await original<typeof import('./noteDocStepsNear')>()
  return {
    ...real,
    ended: (...asked: Parameters<typeof real.ended>) => (walks.endInNothing ? null : real.ended(...asked)),
    walked: (...asked: Parameters<typeof real.walked>) => {
      const after = real.walked(...asked)
      if (after.walk.goes === 'whole') walks.wholeSteps += 1
      return after
    },
  }
})

const note = blocksOfNote(THREE_WORDS)
/** The same note with a picture after its words. */
const withPicture: ExplanationBlock[] = [...note, { block: 'picture', alt: 'shown' }]
const afterItsWords: Caret = { block: 0, item: 0, offset: THREE_WORDS.length }
/** So many lines that say words, after a first line with none. */
const linesOf = (lines: number): string => `\n${listsByTurns(lines)}`

describe('a text laid by a step on the whole note for every line', () => {
  beforeEach(() => {
    walks.endInNothing = false
    walks.wholeSteps = 0
  })

  it('is laid up to the bound of lines where the quick way ends in nothing', () => {
    walks.endInNothing = true
    const text = linesOf(LINES_BY_WHOLE_STEPS)
    const whole = laidByWholeSteps(note, endOf(note), text)
    expect(whole.ok).toBe(true)
    expect(laid(note, endOf(note), text)).toEqual(whole)
  })

  it.each([LINES_BY_WHOLE_STEPS + 1, 1_500])('is refused with a sentence before a step on the whole note where the quick way ends in nothing: %i lines', (lines) => {
    walks.endInNothing = true
    expect(laid(note, endOf(note), linesOf(lines))).toEqual({ ok: false, why: TOO_MANY_LINES })
    expect(walks.wholeSteps).toBe(0)
  })

  it('is laid up to the bound of lines in a note that holds a picture', () => {
    const text = linesOf(LINES_BY_WHOLE_STEPS)
    const whole = laidByWholeSteps(withPicture, afterItsWords, text)
    expect(whole.ok).toBe(true)
    expect(laid(withPicture, afterItsWords, text)).toEqual(whole)
  })

  it.each([LINES_BY_WHOLE_STEPS + 1, 2_400])('is refused with a sentence after one step on the whole note in a note that holds a picture: %i lines', (lines) => {
    expect(laid(withPicture, afterItsWords, linesOf(lines))).toEqual({ ok: false, why: TOO_MANY_LINES })
    expect(walks.wholeSteps).toBe(1)
  })

  it('says the bound in the sentence', () => {
    expect(TOO_MANY_LINES).toBe('A text of more than 200 lines cannot be laid here at once: paste it in parts, or under "Markdown".')
  })
})
