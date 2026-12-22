import { describe, expect, it } from 'vitest'
import { RECORD_VERBS } from '../../src/api/view'
import { describeFailure, describeToolCall } from './activity'

/*
 * The line that the chat writes for a call of set_view with a word of Record: the word, so that the person
 * reads what their agent asked of the take and not that the view was changed. A word that the page refuses
 * comes back from the tool as a call that failed, and is written as every such call is.
 */

const told = (record: unknown) => describeToolCall('mcp__superglass__set_view', { id: 'line', record })

describe('the chat names a word of Record', () => {
  it('says each of the four words in its own line, as an action of the view', () => {
    expect(RECORD_VERBS.map((verb) => told(verb))).toEqual([
      { line: 'Started a recording', kind: 'view' },
      { line: 'Stopped the recording', kind: 'view' },
      { line: 'Played the recording', kind: 'view' },
      { line: 'Discarded the recording', kind: 'view' },
    ])
  })

  it('a word that the page refused is a call that failed: the line says that it did not work, and why', () => {
    const why = 'The person began this take, so a program does not discard it.'
    expect(describeFailure(told('discard'), why)).toEqual({ line: `This did not work: discarded the recording (${why})`, kind: 'other' })
  })

  it('says of a word that is none what it says of every other call of the view', () => {
    expect(told('erase').line).toBe('Changed the view')
    expect(told(undefined).line).toBe('Changed the view')
  })
})
