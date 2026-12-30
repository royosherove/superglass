import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ANSWER_MOST_BYTES, ANSWER_WITHIN_MS, readAnswer } from './answer'

/** The question to the page's own server, with a server of the row's own and a clock that the row turns: no row asks a network. */

const NEWER = { check: 'on', state: 'newer', version: '0.3.0', latest: '0.4.0', line: 'a command' }

/** An answer of JSON that is exactly so many bytes long. */
function ofBytes(bytes: number, letter = 'a'): string {
  const empty = JSON.stringify({ state: 'newer', filler: '' })
  const filler = letter.repeat((bytes - empty.length) / new TextEncoder().encode(letter).length)
  return JSON.stringify({ state: 'newer', filler })
}
const bytesOf = (text: string): number => new TextEncoder().encode(text).length

type Asked = { address: string; init: RequestInit | undefined }

/** A server that answers every question with what `answer` makes; what was asked is kept. */
function serverThat(answer: (signal: AbortSignal) => Promise<Response>): Asked[] {
  const asked: Asked[] = []
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    asked.push({ address: String(input), init })
    return answer(init?.signal ?? new AbortController().signal)
  })
  return asked
}

/** What ends when the question is called off, as a browser ends it. */
const calledOff = (signal: AbortSignal): Promise<never> => new Promise((_, refuse) => signal.addEventListener('abort', () => refuse(new DOMException('The question was called off.', 'AbortError'))))

/** What the question came to, once the row has turned the clock: `{ answer }`, or nothing while it is still under way. */
function watched(): { came: { answer: unknown } | null } {
  const seen: { came: { answer: unknown } | null } = { came: null }
  void readAnswer().then((answer) => {
    seen.came = { answer }
  })
  return seen
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the question for the news of a newer version', () => {
  it('asks the page’s own server, by an address without a host, sends nothing and takes no kept answer', async () => {
    const asked = serverThat(async () => Response.json(NEWER))
    expect(await readAnswer()).toEqual(NEWER)
    expect(asked).toHaveLength(1)
    expect(asked[0].address).toBe('/api/update')
    expect(asked[0].init).toMatchObject({ cache: 'no-store' })
    expect(asked[0].init?.body).toBeUndefined()
    expect(asked[0].init?.method).toBeUndefined()
    // The clock of the bound is let go of with the answer.
    expect(vi.getTimerCount()).toBe(0)
  })

  it('an answer that never comes is waited for ten seconds and no longer: then it is no news', async () => {
    expect(ANSWER_WITHIN_MS).toBe(10_000)
    serverThat(calledOff)
    const question = watched()
    await vi.advanceTimersByTimeAsync(ANSWER_WITHIN_MS - 1)
    expect(question.came).toBeNull()
    await vi.advanceTimersByTimeAsync(1)
    expect(question.came).toEqual({ answer: null })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('an answer that begins and never ends is let go of at the same ten seconds', async () => {
    serverThat(async (signal) => {
      const body = new ReadableStream<Uint8Array>({
        start(stream) {
          stream.enqueue(new TextEncoder().encode('{"state":'))
          signal.addEventListener('abort', () => stream.error(new DOMException('The question was called off.', 'AbortError')))
        },
      })
      return new Response(body)
    })
    const question = watched()
    await vi.advanceTimersByTimeAsync(ANSWER_WITHIN_MS - 1)
    expect(question.came).toBeNull()
    await vi.advanceTimersByTimeAsync(1)
    expect(question.came).toEqual({ answer: null })
  })

  it('an answer of 32,768 bytes is read, and one of 32,769 is no news', async () => {
    expect(ANSWER_MOST_BYTES).toBe(32_768)
    const most = ofBytes(ANSWER_MOST_BYTES)
    const over = ofBytes(ANSWER_MOST_BYTES + 1)
    expect([bytesOf(most), bytesOf(over)]).toEqual([32_768, 32_769])
    serverThat(async () => new Response(most))
    expect(await readAnswer()).toEqual(JSON.parse(most))
    serverThat(async () => new Response(over))
    expect(await readAnswer()).toBeNull()
  })

  it('the bound counts bytes, not letters: 16,500 letters of two bytes each are no news', async () => {
    const wide = ofBytes(33_000, String.fromCharCode(0xe9))
    expect(wide.length).toBeLessThan(ANSWER_MOST_BYTES)
    expect(bytesOf(wide)).toBeGreaterThan(ANSWER_MOST_BYTES)
    serverThat(async () => new Response(wide))
    expect(await readAnswer()).toBeNull()
  })

  it('an answer without end is let go of as soon as it is too long: a few pieces are read, and the rest is called off', async () => {
    const sent = { pieces: 0, calledOff: 0 }
    serverThat(async () => {
      const body = new ReadableStream<Uint8Array>(
        {
          pull(stream) {
            sent.pieces++
            stream.enqueue(new Uint8Array(1024).fill(0x20))
          },
          cancel() {
            sent.calledOff++
          },
        },
        { highWaterMark: 0 },
      )
      return new Response(body)
    })
    expect(await readAnswer()).toBeNull()
    expect(sent.pieces).toBe(ANSWER_MOST_BYTES / 1024 + 1)
    expect(sent.calledOff).toBe(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([
    ['a refusal, whatever it holds', () => Response.json(NEWER, { status: 500 })],
    ['an answer with nothing in it', () => new Response(null, { status: 204 })],
    ['an answer that is no JSON', () => new Response('not an object {')],
    ['an answer that is cut off', () => new Response(JSON.stringify(NEWER).slice(0, -1))],
  ])('%s is no news', async (_, answer) => {
    serverThat(async () => answer())
    expect(await readAnswer()).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('a server that cannot be reached is no news', async () => {
    serverThat(() => Promise.reject(new TypeError('Failed to fetch')))
    expect(await readAnswer()).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })
})
