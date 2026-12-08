import { describe, expect, it } from 'vitest'
import { LIVE_MOST_EVENTS, LIVE_ONLY_FIRST, parseFeedMessage, passedOn } from './liveMessage'

describe('parseFeedMessage', () => {
  it('reads one event as a list of one, and a list as it is', () => {
    expect(parseFeedMessage('{"from":"a","to":"b"}')).toEqual([{ from: 'a', to: 'b' }])
    expect(parseFeedMessage('[{"node":"a"},{"node":"b"}]')).toEqual([{ node: 'a' }, { node: 'b' }])
    expect(parseFeedMessage('[]')).toEqual([])
  })

  it('reads nothing of an event: a value that is no event is still passed on for the reader to refuse', () => {
    expect(parseFeedMessage('7')).toEqual([7])
    expect(parseFeedMessage('null')).toEqual([null])
  })

  it('answers null for text that is not JSON', () => {
    expect(parseFeedMessage('hello')).toBeNull()
    expect(parseFeedMessage('')).toBeNull()
    expect(parseFeedMessage('{"from":')).toBeNull()
  })
})

describe('the sentences of a message', () => {
  it('names the bound of events it speaks of', () => {
    expect(LIVE_ONLY_FIRST).toBe(`Only the first ${LIVE_MOST_EVENTS} events of a message are shown.`)
    expect(LIVE_ONLY_FIRST).toContain('500')
  })

  it('tells a sender how many events went on to how many tabs, in the singular and the plural', () => {
    expect(passedOn({ events: 1, tabs: 1 })).toBe('Passed 1 event on to 1 tab.')
    expect(passedOn({ events: 500, tabs: 2 })).toBe('Passed 500 events on to 2 tabs.')
    expect(passedOn({ events: 1200, tabs: 0 })).toBe('Passed 1200 events on to 0 tabs.')
  })
})
