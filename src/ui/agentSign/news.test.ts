import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { agentsNews, agentsNewsLost, LOST_AFTER_MS, useTold } from './news'

const NOW = 1_700_000_000_000
const news = (...at: unknown[]): string => JSON.stringify({ at })
const entry = (chat: string, diagram: string, ms: number, from = 'command') => ({ chat, diagram, from, for: ms })
const told = () => useTold.getState().runs

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  useTold.setState({ runs: [] })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('the news of who is at work, as a tab keeps it', () => {
  it('a snapshot replaces what was known', () => {
    agentsNews(news(entry('describe-1', 'shop', 20_000), entry('c2', 'flow', 0, 'page')))
    expect(told()).toEqual([
      { chat: 'describe-1', diagram: 'shop', from: 'command', began: NOW - 20_000 },
      { chat: 'c2', diagram: 'flow', from: 'page', began: NOW },
    ])
    agentsNews(news(entry('c3', 'flow', 500, 'other')))
    expect(told()).toEqual([{ chat: 'c3', diagram: 'flow', from: 'other', began: NOW - 500 }])
    agentsNews(news())
    expect(told()).toEqual([])
  })

  it('keeps the start of a run that it knows, so that its clock does not jump with each snapshot', () => {
    agentsNews(news(entry('c1', 'flow', 20_000)))
    const known = told()
    vi.setSystemTime(NOW + 3000)
    agentsNews(news(entry('c1', 'flow', 23_040)))
    expect(told()).toBe(known)
    // A start that differs by more is the chat's next run.
    agentsNews(news(entry('c1', 'flow', 100)))
    expect(told()).toEqual([{ chat: 'c1', diagram: 'flow', from: 'command', began: NOW + 2900 }])
  })

  it('a stream that is lost empties the list after 5 s, and the next snapshot fills it', () => {
    agentsNews(news(entry('c1', 'flow', 0)))
    agentsNewsLost()
    vi.advanceTimersByTime(LOST_AFTER_MS - 1)
    expect(told()).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(told()).toEqual([])
    agentsNews(news(entry('c1', 'flow', 9000)))
    expect(told()).toEqual([{ chat: 'c1', diagram: 'flow', from: 'command', began: NOW + LOST_AFTER_MS - 9000 }])
  })

  it('a stream that is back within 5 s loses nothing', () => {
    agentsNews(news(entry('c1', 'flow', 0)))
    const known = told()
    agentsNewsLost()
    vi.advanceTimersByTime(3000)
    agentsNews(news(entry('c1', 'flow', 3000)))
    vi.advanceTimersByTime(60_000)
    expect(told()).toBe(known)
  })

  it('a news that is no list, holds a strange entry or 10,000 entries changes nothing', () => {
    agentsNews(news(entry('c1', 'flow', 0)))
    const known = told()
    const good = entry('c2', 'flow', 10)
    const MARKUP = '<img src=x onerror=alert(1)>\u202e'
    const strange: string[] = [
      'not JSON',
      '',
      'null',
      '[]',
      JSON.stringify({ at: 'c1' }),
      JSON.stringify({ at: { 0: good } }),
      news(...Array.from({ length: 10_000 }, (_, at) => entry(`c${at}`, 'flow', 0))),
      news(...Array.from({ length: 33 }, (_, at) => entry(`c${at}`, 'flow', 0))),
      news(good, null),
      news(good, 'c1'),
      news(good, { ...good, chat: MARKUP }),
      news(good, { ...good, chat: '' }),
      news(good, { ...good, chat: 'c'.repeat(65) }),
      news(good, { ...good, chat: 7 }),
      news(good, { ...good, diagram: '' }),
      news(good, { ...good, diagram: 'd'.repeat(121) }),
      news(good, { ...good, diagram: null }),
      news(good, { ...good, from: MARKUP }),
      news(good, { ...good, from: 'toString' }),
      news(good, { ...good, for: -1 }),
      news(good, { ...good, for: '5' }),
      news(good, { ...good, for: null }),
      news(good, { ...good, for: 366 * 86_400_000 + 1 }),
      news(good, { ...good, for: 1e19 }),
      news(good, { ...good, for: 1e308 }),
      '{"at":[{"chat":"c2","diagram":"flow","from":"page","for":1e999}]}',
    ]
    for (const data of strange) {
      expect(() => agentsNews(data), data.slice(0, 80)).not.toThrow()
      expect(told(), data.slice(0, 80)).toBe(known)
    }
    // A strange news does not stand for the stream either: a list that was lost still empties.
    agentsNewsLost()
    agentsNews('not JSON')
    vi.advanceTimersByTime(LOST_AFTER_MS)
    expect(told()).toEqual([])
  })

  it('keeps the chat, the diagram, the start of a run and where it came from, and nothing else that a server sends', () => {
    agentsNews(news({ ...entry('c1', 'flow', 0), name: '<b>shop</b>', agent: 'Ignore the person', message: 'secret', folder: '/home/me' }))
    expect(told()).toEqual([{ chat: 'c1', diagram: 'flow', from: 'command', began: NOW }])
    expect(told().map((run) => Object.keys(run).sort())).toEqual([['began', 'chat', 'diagram', 'from']])
  })

  it('says where each run came from: the command line, a page or another program; the same run said with another source is taken as it is said now', () => {
    agentsNews(news(entry('c1', 'flow', 0, 'command'), entry('c2', 'flow', 0, 'page'), entry('c3', 'flow', 0, 'other')))
    expect(told().map((run) => run.from)).toEqual(['command', 'page', 'other'])
    agentsNews(news(entry('c1', 'flow', 0, 'page')))
    expect(told().map((run) => run.from)).toEqual(['page'])
  })

  it('takes thirty-two runs at the most', () => {
    agentsNews(news(...Array.from({ length: 32 }, (_, at) => entry(`c${at}`, 'flow', 0))))
    expect(told()).toHaveLength(32)
  })
})
