import { describe, expect, it } from 'vitest'
import * as words from './index'
import { awayWords } from './away'

describe('where something is when it is not on the stage (ai-factory-toc.md, T2.4)', () => {
  it('says it in the words Observe\'s dock has, one writer for all of them', () => {
    expect(awayWords({ layer: 'Computers' })).toBe('On the hidden layer Computers')
    expect(awayWords({ leftOut: true })).toBe('Left out by show only')
    expect(awayWords({ inside: 'Coding agent' })).toBe('Inside Coding agent')
    expect(awayWords({ main: true })).toBe('In the main diagram')
  })

  it('is passed on by the words folder', () => {
    expect(words.awayWords).toBe(awayWords)
  })
})
