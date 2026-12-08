import { describe, expect, it } from 'vitest'
import type { ArchDocument, WhatIf } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { at, expectSound, full } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * The two things a what-if says of where it came from (ai-factory-toc.md, T5.4 and T9.5; the lead's ruling R6):
 * `play`, the id of the thing to try that made it, and `by`, set when an agent made it. A file keeps both, as they
 * are written, within their limits: `play` is any usable id (also one this build does not know, so a file from a
 * build with one more thing to try loses nothing), and `by` is "agent" or is not said.
 */

/** The first what-if of the complete fixture, as a fresh copy to change. */
function whatIfOf(input: Raw): Raw {
  return at(input, 'factory', 'scenarios', 0, 'whatIfs', 0)
}

/** What became of that what-if when the document is read, and how many repairs it took. */
function read(change: (whatIf: Raw) => void): { whatIf: WhatIf; repairs: number; warnings: string[] } {
  const input = full()
  change(whatIfOf(input))
  const result = expectSound(input)
  return { whatIf: (result.doc as ArchDocument).factory!.scenarios[0].whatIfs![0], repairs: result.repairs, warnings: result.warnings }
}

describe('a what-if says which thing to try made it, and whether an agent did', () => {
  it('keeps both as they are written, with no repair', () => {
    const { whatIf, repairs } = read((raw) => {
      raw.play = 'allHours'
      raw.by = 'agent'
    })
    expect(whatIf).toMatchObject({ play: 'allHours', by: 'agent' })
    expect(repairs).toBe(0)
  })

  it('writes them after the sentence and before the changes, and reads its own file back the same', () => {
    const input = full()
    const { doc } = expectSound(input)
    const text = serializeDocument(doc)
    const written = JSON.parse(text).factory.scenarios[0].whatIfs[0]
    expect(Object.keys(written)).toEqual(['id', 'name', 'about', 'play', 'by', 'changes'])
    expect(written).toMatchObject({ play: 'oneMore', by: 'agent' })
    const again = parseDocument(text)
    expect(again.repairs).toBe(0)
    expect(again.doc).toEqual(doc)
  })

  it('leaves both out of a what-if that says neither: nothing is added to a file', () => {
    const { whatIf, repairs } = read((raw) => {
      delete raw.play
      delete raw.by
    })
    expect('play' in whatIf).toBe(false)
    expect('by' in whatIf).toBe(false)
    expect(repairs).toBe(0)
  })

  it('keeps the id of a thing to try this build does not know', () => {
    expect(read((raw) => void (raw.play = 'a.play-of_2028')).whatIf.play).toBe('a.play-of_2028')
  })

  it.each([
    ['an empty text', ''],
    ['a sentence', 'works all hours'],
    ['81 characters', 'a'.repeat(81)],
    ['a name every object has', 'constructor'],
    ['a number', 7],
    ['a list', ['allHours']],
  ])('leaves out a thing to try that is %s, says so, and keeps the what-if', (_what, value) => {
    const { whatIf, repairs, warnings } = read((raw) => void (raw.play = value))
    expect('play' in whatIf).toBe(false)
    expect(whatIf).toMatchObject({ id: 'w_reviewers', name: 'A second reviewer', by: 'agent' })
    expect(repairs).toBe(1)
    expect(warnings.join('\n')).toMatch(/"play"/)
  })

  it.each([
    ['another word', 'person'],
    ['true', true],
    ['an empty text', ''],
  ])('leaves out a maker that is %s, says so, and keeps the what-if', (_what, value) => {
    const { whatIf, repairs, warnings } = read((raw) => void (raw.by = value))
    expect('by' in whatIf).toBe(false)
    expect(whatIf).toMatchObject({ id: 'w_reviewers', play: 'oneMore' })
    expect(repairs).toBe(1)
    expect(warnings.join('\n')).toMatch(/"by"/)
  })

  it('reads null in either place as not there, with nothing said', () => {
    const { whatIf, repairs } = read((raw) => {
      raw.play = null
      raw.by = null
    })
    expect('play' in whatIf).toBe(false)
    expect('by' in whatIf).toBe(false)
    expect(repairs).toBe(0)
  })
})
