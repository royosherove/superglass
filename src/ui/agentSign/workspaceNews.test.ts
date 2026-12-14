import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clientId } from '../../remote/sync'
import { LOST_AFTER_MS, useTold } from './news'
import { hearWorkspace, TRIES, WITHIN_MS } from './workspaceNews'
import type { Stream as Heard } from './workspaceNews'

/*
 * The one listener of the workspace's stream, for a tab that is linked to no workspace diagram. The stream is a
 * stand-in that the cases speak through: no request is made.
 */

const NOW = 1_700_000_000_000

class Stream implements Heard {
  closed = false
  readyState = 1
  private readonly heard = new Map<string, ((event: Event) => void)[]>()
  addEventListener(type: string, listener: (event: Event) => void): void {
    this.heard.set(type, [...(this.heard.get(type) ?? []), listener])
  }
  close(): void {
    this.closed = true
    this.readyState = 2
  }
  says(type: string, data = ''): void {
    for (const listener of this.heard.get(type) ?? []) listener(new MessageEvent(type, { data }))
  }
}

let stream: Stream
let asked: string[]
const open = (address: string): Stream => {
  asked.push(address)
  return (stream = new Stream())
}
const news = (...at: unknown[]): string => JSON.stringify({ at })
const AT_WORK = { chat: 'describe-1', diagram: 'shop', from: 'command', for: 20_000 }
const diagrams = () => useTold.getState().runs.map((run) => run.diagram)

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  asked = []
  useTold.setState({ runs: [] })
})

afterEach(() => {
  vi.advanceTimersByTime(LOST_AFTER_MS)
  vi.useRealTimers()
})

describe('a tab on a drawing of its own', () => {
  it('hears who is at work from the workspace’s stream, and hangs up when it is linked', () => {
    const hangUp = hearWorkspace(open)
    expect(asked).toEqual([`/api/events?client=${clientId}`])
    stream.says('hello', '{"api":1}')
    stream.says('agents', news(AT_WORK))
    expect(useTold.getState().runs).toEqual([{ chat: 'describe-1', diagram: 'shop', from: 'command', began: NOW - 20_000 }])
    hangUp()
    expect([stream.closed, asked.length]).toEqual([true, 1])
    // What it knew stands for the 5 s in which the diagram's own stream brings the news, then nobody is known to be at work.
    vi.advanceTimersByTime(LOST_AFTER_MS)
    expect(diagrams()).toEqual([])
  })

  it('hears who is at work and of a diagram that an agent made, and nothing else: a change of the workspace and a strange news change nothing and throw nothing', () => {
    hearWorkspace(open)
    stream.says('agents', news(AT_WORK))
    stream.says('change', '{"id":"shop","kind":"saved"}')
    stream.says('extensions', '{"packs":[]}')
    stream.says('made', '<b>not a news</b>')
    stream.says('agents', '<b>not a list</b>')
    stream.says('agents', news({ ...AT_WORK, chat: '../x' }))
    expect(diagrams()).toEqual(['shop'])
  })

  it('an answer that is no stream is asked once: the browser has closed the source, and it is not opened again', () => {
    hearWorkspace(open)
    stream.says('error')
    vi.advanceTimersByTime(60_000)
    expect(asked.length).toBe(1)
  })

  it('a stream that drops five times within five minutes is closed for good, also where it said hello before every drop', () => {
    hearWorkspace(open)
    for (let drops = 1; drops < TRIES; drops += 1) {
      stream.says('hello', '{"api":1}')
      stream.says('agents', news(AT_WORK))
      stream.says('error')
      vi.advanceTimersByTime(2000)
    }
    expect(stream.closed).toBe(false)
    stream.says('hello', '{"api":1}')
    stream.says('error')
    expect([TRIES, WITHIN_MS, stream.closed, asked.length]).toEqual([5, 300_000, true, 1])
  })

  it('a stream that never came and is refused five times is closed for good', () => {
    hearWorkspace(open)
    for (let drops = 1; drops < TRIES; drops += 1) stream.says('error')
    expect(stream.closed).toBe(false)
    stream.says('error')
    expect(stream.closed).toBe(true)
  })

  it('drops that lie five minutes apart are not counted together: four, and a fifth five minutes after them, leave the stream open', () => {
    hearWorkspace(open)
    for (let drops = 1; drops < TRIES; drops += 1) stream.says('error')
    vi.advanceTimersByTime(WITHIN_MS)
    stream.says('error')
    for (let drops = 2; drops < TRIES; drops += 1) stream.says('error')
    expect(stream.closed).toBe(false)
    stream.says('error')
    expect(stream.closed).toBe(true)
  })

  it('a stream that is lost empties the list after 5 s, and one that is back sooner loses nothing', () => {
    hearWorkspace(open)
    stream.says('agents', news(AT_WORK))
    stream.says('error')
    vi.advanceTimersByTime(LOST_AFTER_MS - 1)
    stream.says('agents', news(AT_WORK))
    vi.advanceTimersByTime(LOST_AFTER_MS)
    expect(diagrams()).toEqual(['shop'])
    stream.says('error')
    vi.advanceTimersByTime(LOST_AFTER_MS)
    expect(diagrams()).toEqual([])
  })
})
