import { describe, expect, it } from 'vitest'
import type { ExplanationBlock } from '../../../model/types'
import { keepsWhatIsRead, NOT_SAID, typed } from './noteDocSteps'
import type { Place } from './noteDocSteps'
import { blocksOfNote } from './noteDocStepsTexts'

/** A fence in a note that is typed as it looks: no step of the look gives a block of code. The words are a made-up tally of crates. */

const at = (block: number, offset: number, item = 0): Place => ({ block, item, offset })
const refusedAsNotSaid = { ok: false, why: NOT_SAID }

describe.each([
  ['backtick', '`'],
  ['tilde', '~'],
])('the third %s typed at the start of a line in the look', (_name, sign) => {
  const two = sign.repeat(2)

  it('changes nothing where no words stand under the line, and is answered by the sentence that stands', () => {
    expect(typed(blocksOfNote(two), at(0, 2), sign)).toEqual(refusedAsNotSaid)
    expect(typed(blocksOfNote(`plums\n\n${two}`), at(1, 2), sign)).toEqual(refusedAsNotSaid)
  })

  it('changes nothing where words stand under the line: they do not become code', () => {
    expect(typed(blocksOfNote(`${two}\n\nplums **4**\n\n- figs`), at(0, 2), sign)).toEqual(refusedAsNotSaid)
    expect(typed(blocksOfNote(`${two}\nplums`), at(0, 2), sign)).toEqual(refusedAsNotSaid)
  })

  it('changes nothing where the line is the last of a paragraph with a line above it', () => {
    expect(typed(blocksOfNote(`plums\n${two}`), at(0, 8), sign)).toEqual(refusedAsNotSaid)
  })

  it('is typed as every sign is where it does not begin its line', () => {
    expect(typed(blocksOfNote(`plums ${two}`), at(0, 8), sign).ok).toBe(true)
  })
})

describe('what is typed as it looks', () => {
  const paragraph = (text: string): ExplanationBlock[] => [{ block: 'text', runs: [{ text }] }]

  it('is not a paragraph with a line that begins as a fence: Markdown would read a block of code there', () => {
    expect(keepsWhatIsRead(paragraph('plums\n```\nfigs'))).toBe(false)
    expect(keepsWhatIsRead(paragraph('~~~ledger\nfigs'))).toBe(false)
    expect(keepsWhatIsRead(paragraph('plums ``` figs\n~~ and more'))).toBe(true)
  })
})
