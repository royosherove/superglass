import { describe, expect, it } from 'vitest'
import { TOO_LARGE_TO_RUN } from '../factory/words/tooLarge'
import { factoryOf } from '../model/factory'
import { LONG_NAME, LONG_NAME_SAID, tooLarge, tooLargeSentence } from '../testing/tooLarge'
import { runScenario } from './factory'
import type { RunReport } from './factory'
import { describeFactory } from './factoryText'

const times = (text: string, part: string): number => text.split(part).length - 1
/** Words of the sentence that no name of these rows holds. */
const FIXED = 'and a run takes 100,000 at the most'
const ran = (opening: number, label?: string): RunReport => runScenario(tooLarge(opening, label))

describe('what an agent reads of a drawing too large to run', () => {
  const said = tooLargeSentence()

  it('begins, as the factory in text, with the whole sentence where the lines of how it runs stood', () => {
    const text = describeFactory(tooLarge())
    expect(text.startsWith(`${said}\n\nParts\n`)).toBe(true)
    expect(text).not.toContain('This drawing runs as')
    expect(text).not.toContain('Work starts at')
  })

  it('begins the same with the key of an older file stored: the key decides nothing', () => {
    const marked = tooLarge()
    marked.factory = { ...factoryOf(marked), picture: true }
    expect(describeFactory(marked)).toBe(describeFactory(tooLarge()))
    expect(describeFactory(marked).startsWith(said)).toBe(true)
  })

  it('has, of a run it asks, the sentence first in the problems and once in the text, as its first line', () => {
    const answer = ran(300)
    expect(answer.problems).toEqual([said])
    expect(answer.text.startsWith(`${said}\n\nNo work entered\n`)).toBe(true)
    expect(times(answer.text, FIXED)).toBe(1)
    expect(times(answer.text, TOO_LARGE_TO_RUN)).toBe(1)
    expect(answer.text).not.toContain('Stopped at a limit')
    expect(answer.text).not.toContain('grew too big')
    expect(answer).toMatchObject({ stopped: 'tooBig', headline: 'No work entered', checks: [], totals: { started: 0, done: 0, open: 0 } })
  })

  it('says a name in the data as the first line of the text says it, with no mark that a terminal obeys', () => {
    const answer = ran(300, `Hold${String.fromCodePoint(0x1b)}[2J${String.fromCodePoint(0x202e)}er`)
    expect(answer.problems[0]).toBe(answer.text.split('\n')[0])
    expect(answer.problems[0]).not.toContain(String.fromCodePoint(0x1b))
    expect(answer.problems[0]).not.toContain(String.fromCodePoint(0x202e))
  })

  it('says 48 letters of a long name at the most, in the text and in the data, and its own words once', () => {
    const answer = ran(300, LONG_NAME)
    expect(answer.problems).toEqual([tooLargeSentence(LONG_NAME_SAID)])
    expect(answer.text.startsWith(`${tooLargeSentence(LONG_NAME_SAID)}\n`)).toBe(true)
    expect(times(answer.text, FIXED)).toBe(1)
    expect(answer.text).not.toContain(LONG_NAME.slice(0, 49))
    const text = describeFactory(tooLarge(300, LONG_NAME))
    expect(text.startsWith(`${tooLargeSentence(LONG_NAME_SAID)}\n`)).toBe(true)
  })

  it('answers a marked drawing as every other, whichever part is asked: the sentence first, nothing worked out and no word of a part', () => {
    const marked = tooLarge()
    marked.factory = { ...factoryOf(marked), picture: true }
    for (const part of [undefined, 'lead', 'load'] as const) {
      const answer = runScenario(marked, part === undefined ? {} : { part })
      expect(answer.problems, String(part)).toEqual([said])
      expect(answer.text.startsWith(`${said}\n\nNo work entered\n`), String(part)).toBe(true)
      expect(answer.text, String(part)).not.toContain('Nothing in this drawing says how work runs')
      expect(answer, String(part)).toMatchObject({ stopped: 'tooBig', headline: 'No work entered', totals: { started: 0 } })
    }
  })

  it('answers as it did with one shape fewer opening the diagram', () => {
    const answer = ran(299)
    expect(answer.problems).toEqual([])
    expect(answer.text.startsWith('49 of 49 done, 0 s typical\n\nScenario: ')).toBe(true)
    expect(answer.text).not.toContain('too large to run')
    expect(describeFactory(tooLarge(299)).startsWith('This drawing runs as 301 shapes that take part.\nNothing starts work yet.\n\nParts\n')).toBe(true)
  })
})
