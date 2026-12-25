import { afterEach, describe, expect, it, vi } from 'vitest'
import { askTrial, LONGEST_HARNESS_ID, MOST_ANSWER_BYTES, readTrial, TRIAL_WAIT_SECONDS } from './trialAsked'
import type { TrialRead } from './trialAsked'

/** The agent of these rows: made up, as its name and every sentence here. */
const ID = 'tester'

/** What a made-up server writes under the key `error`: no reading hands it on. */
const SERVER_SAYS = 'Tester answers. Press Look again.'

const mark = (...numbers: number[]): string => String.fromCodePoint(...numbers)

/** The characters that no reading hands on raw, by their numbers: the escape, the bell, the carriage return, the line break, the tab, the mark that turns the direction of text, the mark that nobody sees, two separators and two fillers. */
const NEVER_RAW = [27, 7, 13, 10, 9, 8238, 8203, 8232, 8233, 12644, 4447]

/** What a reading of an answer that is not trusted holds: never that the agent answers, no such character raw, no sentence of the server. */
function expectNothingTaken(read: TrialRead): void {
  expect(read.kind).not.toBe('answers')
  for (const value of Object.values(read)) {
    if (typeof value !== 'string') continue
    for (const number of NEVER_RAW) expect(value.includes(mark(number)), `the character ${number}`).toBe(false)
    expect(value).not.toContain(SERVER_SAYS)
  }
}

interface Call {
  input: string
  init: RequestInit | undefined
}

/** A fetch that answers every call with one status and one body, and keeps what it was asked. */
function answering(status: number, body: unknown): { calls: Call[]; doFetch: typeof fetch } {
  const calls: Call[] = []
  const doFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ input: String(input), init })
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
  }) as typeof fetch
  return { calls, doFetch }
}

const never = new AbortController().signal

afterEach(() => vi.useRealTimers())

describe('the answer of a trial that was begun', () => {
  it('is read for each of the six kinds as the server sends it', () => {
    for (const kind of ['answers', 'not-installed', 'signed-out', 'timed-out'] as const) expect(readTrial(ID, 200, { harness: ID, kind, cause: 'no-key', line: 'left out' })).toEqual({ kind })
    expect(readTrial(ID, 200, { harness: ID, kind: 'refused', cause: 'key-refused', line: 'left out' })).toEqual({ kind: 'refused', cause: 'key-refused' })
    expect(readTrial(ID, 200, { harness: ID, kind: 'refused' })).toEqual({ kind: 'refused' })
    expect(readTrial(ID, 200, { harness: ID, kind: 'fault', cause: 'unknown', line: 'tester: no such file' })).toEqual({ kind: 'fault', cause: 'unknown', line: '"tester: no such file"' })
    expect(readTrial(ID, 200, { harness: ID, kind: 'fault' })).toEqual({ kind: 'fault' })
  })

  it('is not read where its kind is no word of the six', () => {
    for (const kind of ['toString', '__proto__', 'Answers', 'answers ', 1, ['answers'], undefined, null]) {
      const read = readTrial(ID, 200, { harness: ID, kind, error: SERVER_SAYS })
      expect(read).toEqual({ kind: 'not-known', why: 'unread' })
      expectNothingTaken(read)
    }
  })

  it('is not read where it is of another agent than was asked, or is no record', () => {
    for (const body of [{ harness: 'another', kind: 'answers' }, { kind: 'answers' }, { harness: [ID], kind: 'answers' }, ['answers'], 'answers', undefined, null]) {
      const read = readTrial(ID, 200, body)
      expect(read).toEqual({ kind: 'not-known', why: 'unread' })
      expectNothingTaken(read)
    }
  })

  it('quotes a cause that is no word of the table, cut to 40 letters, and a cause that is no text as it was written', () => {
    const long = readTrial(ID, 200, { harness: ID, kind: 'refused', cause: 'x'.repeat(5000) })
    expect(long).toEqual({ kind: 'refused', causeQuoted: `"${'x'.repeat(40)}"` })
    expect(readTrial(ID, 200, { harness: ID, kind: 'fault', cause: { cause: 'no-key' } })).toEqual({ kind: 'fault', causeQuoted: '"{\\"cause\\":\\"no-key\\"}"' })
    for (const cause of ['toString', '__proto__', `no-key${mark(10)}${SERVER_SAYS.slice(0, 15)}`, `x". ok ${mark(8238)}`]) {
      const read = readTrial(ID, 200, { harness: ID, kind: 'refused', cause })
      expect(read).not.toHaveProperty('cause')
      expectNothingTaken(read)
    }
  })

  it('hands on a line beside a failed program alone, and only a text', () => {
    for (const line of [7, ['a line'], { line: 'a line' }, null, true]) expect(readTrial(ID, 200, { harness: ID, kind: 'fault', line })).toEqual({ kind: 'fault' })
    expect(readTrial(ID, 200, { harness: ID, kind: 'refused', line: 'a line' })).toEqual({ kind: 'refused' })
  })

  it('cuts a line by letters to 200 before it is written out', () => {
    const read = readTrial(ID, 200, { harness: ID, kind: 'fault', line: 'y'.repeat(5000) })
    expect(read).toEqual({ kind: 'fault', line: `"${'y'.repeat(200)}"` })
    // A letter of two halves is kept or left whole: 199 plain letters, then letters of two halves.
    const pairs = readTrial(ID, 200, { harness: ID, kind: 'fault', line: 'y'.repeat(199) + mark(128512).repeat(50) })
    expect(pairs).toEqual({ kind: 'fault', line: `"${'y'.repeat(199)}${mark(128512)}"` })
  })

  it('writes every character out that a page would obey, and never cuts inside what it wrote out', () => {
    for (const number of NEVER_RAW) {
      const read = readTrial(ID, 200, { harness: ID, kind: 'fault', line: `before${mark(number)}[31mafter` })
      expectNothingTaken(read)
      expect(read.kind === 'fault' && read.line?.startsWith('"before\\')).toBe(true)
      expect(read.kind === 'fault' && read.line?.endsWith('after"')).toBe(true)
    }
    // 200 marks, each six letters written out: the 240 letters between the quotation marks are 40 whole marks.
    const marks = readTrial(ID, 200, { harness: ID, kind: 'fault', line: mark(8238).repeat(200) })
    expect(marks).toEqual({ kind: 'fault', line: `"${'\\u202e'.repeat(40)}"` })
    // 239 letters as written, then a mark: the mark does not fit whole and is left out.
    const edge = readTrial(ID, 200, { harness: ID, kind: 'fault', line: `${'z'.repeat(119)}${mark(27).repeat(20)}z${mark(27)}` })
    expect(edge).toEqual({ kind: 'fault', line: `"${'z'.repeat(119)}${'\\u001b'.repeat(20)}z"` })
  })
})

describe('an answer that began no trial', () => {
  it('is said by its code or its status, never by the sentence of the server', () => {
    const rows: [number, unknown, TrialRead][] = [
      [409, { error: SERVER_SAYS, code: 'trial-running' }, { kind: 'not-begun', why: 'running' }],
      [429, { error: SERVER_SAYS, code: 'trial-resting', seconds: 7 }, { kind: 'not-begun', why: 'resting', seconds: 7 }],
      [429, { error: SERVER_SAYS, code: 'trial-resting' }, { kind: 'not-begun', why: 'resting' }],
      [503, { error: SERVER_SAYS }, { kind: 'not-begun', why: 'closing' }],
      [400, { error: SERVER_SAYS, code: 'unknown-harness' }, { kind: 'not-begun', why: 'unknown-agent' }],
      [400, { error: SERVER_SAYS, code: 'bad-request' }, { kind: 'not-known', why: 'status', status: 400 }],
      [409, { error: SERVER_SAYS, code: 'busy' }, { kind: 'not-known', why: 'status', status: 409 }],
      [403, { error: SERVER_SAYS }, { kind: 'not-known', why: 'status', status: 403 }],
      [404, undefined, { kind: 'not-known', why: 'status', status: 404 }],
      [405, { error: SERVER_SAYS }, { kind: 'not-known', why: 'status', status: 405 }],
      [500, { harness: ID, kind: 'answers' }, { kind: 'not-known', why: 'status', status: 500 }],
      [201, { harness: ID, kind: 'answers' }, { kind: 'not-known', why: 'status', status: 201 }],
    ]
    for (const [status, body, read] of rows) {
      expect(readTrial(ID, status, body), `${status}`).toEqual(read)
      expectNothingTaken(readTrial(ID, status, body))
    }
  })

  it('names the seconds of a rest only where they are a whole number of 1 to 3600', () => {
    for (const seconds of [1, 3600]) expect(readTrial(ID, 429, { seconds })).toEqual({ kind: 'not-begun', why: 'resting', seconds })
    for (const seconds of ['7', 1_000_000, 3601, 0, -1, 1.5, `7${mark(10)}${SERVER_SAYS}`, [7], null]) {
      const read = readTrial(ID, 429, { code: 'trial-resting', seconds })
      expect(read).toEqual({ kind: 'not-begun', why: 'resting' })
      expectNothingTaken(read)
    }
  })
})

describe('what one asking for a trial sends', () => {
  it('is one POST with no body, no query and no header, the id as one part of the address', async () => {
    const ids = ['my agent', 'a/b', 'a..b', 'a?b=c', 'a#b', `a${mark(10)}b`, `caf${mark(233)}`, mark(1076, 1072), 'x'.repeat(81), 'x'.repeat(LONGEST_HARNESS_ID)]
    for (const id of ids) {
      const { calls, doFetch } = answering(200, { harness: id, kind: 'answers' })
      expect(await askTrial(id, never, doFetch)).toEqual({ kind: 'answers' })
      expect(calls).toHaveLength(1)
      const [{ input, init }] = calls
      expect(input).toBe(`/api/agent/harnesses/${encodeURIComponent(id)}/trial`)
      expect(input.split('/')).toHaveLength(6)
      expect(input).not.toMatch(/[?#\s]/)
      expect(init?.method).toBe('POST')
      expect(init?.body).toBeUndefined()
      expect(init?.headers).toBeUndefined()
      expect(init?.cache).toBe('no-store')
    }
  })

  it('is nothing for an id that cannot stand in an address', async () => {
    for (const id of ['', '.', '..', `agent${String.fromCharCode(0xd83d)}`, 'x'.repeat(LONGEST_HARNESS_ID + 1), 'x'.repeat(100_000)]) {
      const { calls, doFetch } = answering(200, { harness: id, kind: 'answers' })
      const read = await askTrial(id, never, doFetch)
      expect(read).toEqual({ kind: 'not-begun', why: 'no-part' })
      expect(calls).toHaveLength(0)
    }
  })
})

describe('what one asking for a trial reads', () => {
  it('is the answer of the server by the status that it came with', async () => {
    expect(await askTrial(ID, never, answering(200, { harness: ID, kind: 'signed-out' }).doFetch)).toEqual({ kind: 'signed-out' })
    expect(await askTrial(ID, never, answering(429, { error: SERVER_SAYS, code: 'trial-resting', seconds: 9 }).doFetch)).toEqual({ kind: 'not-begun', why: 'resting', seconds: 9 })
    expect(await askTrial(ID, never, answering(500, 'no JSON').doFetch)).toEqual({ kind: 'not-known', why: 'status', status: 500 })
  })

  it('is not known where the answer is no JSON', async () => {
    for (const body of ['', 'answers', `<b>${SERVER_SAYS}</b>`, '{"harness":"tester","kind":"answers"']) {
      const read = await askTrial(ID, never, answering(200, body).doFetch)
      expect(read).toEqual({ kind: 'not-known', why: 'unread' })
    }
  })

  it('stops at its bound of bytes: of an answer of five million letters it takes six pieces of 16,384', async () => {
    const piece = new TextEncoder().encode('a'.repeat(16_384))
    let handed = 0
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (handed >= 5_000_000) return controller.close()
        handed += piece.byteLength
        controller.enqueue(piece)
      },
    })
    const doFetch = (async () => new Response(body, { status: 200 })) as typeof fetch
    expect(await askTrial(ID, never, doFetch)).toEqual({ kind: 'not-known', why: 'unread' })
    expect(MOST_ANSWER_BYTES).toBe(65_536)
    expect(handed).toBe(6 * 16_384)
  })

  it('gives up an answer that never comes at its bound, and the request has ended then', async () => {
    vi.useFakeTimers()
    let ended = false
    const doFetch = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          ended = true
          reject(new DOMException('ended', 'AbortError'))
        })
      })) as typeof fetch
    let read: TrialRead | undefined
    void askTrial(ID, never, doFetch).then((came) => (read = came))
    await vi.advanceTimersByTimeAsync(TRIAL_WAIT_SECONDS * 1000 - 1)
    expect([read, ended]).toEqual([undefined, false])
    await vi.advanceTimersByTimeAsync(1)
    expect([read, ended]).toEqual([{ kind: 'not-known', why: 'silent' }, true])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('gives up an answer that begins and never ends at the same bound', async () => {
    vi.useFakeTimers()
    let closed = false
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => controller.enqueue(new TextEncoder().encode('{"harness":')),
      cancel: () => void (closed = true),
    })
    let read: TrialRead | undefined
    void askTrial(ID, never, (async () => new Response(body, { status: 200 })) as typeof fetch, 400).then((came) => (read = came))
    await vi.advanceTimersByTimeAsync(399)
    expect(read).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect([read, closed]).toEqual([{ kind: 'not-known', why: 'silent' }, true])
  })

  it('says that the trial was stopped where its caller ends it, and leaves no timer', async () => {
    vi.useFakeTimers()
    const caller = new AbortController()
    let ended = false
    const doFetch = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          ended = true
          reject(new DOMException('ended', 'AbortError'))
        })
      })) as typeof fetch
    const asked = askTrial(ID, caller.signal, doFetch)
    caller.abort()
    expect(await asked).toEqual({ kind: 'stopped' })
    expect(ended).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('says that the connection ended where the request fails by itself', async () => {
    const doFetch = (async () => {
      throw new TypeError('made up')
    }) as typeof fetch
    expect(await askTrial(ID, never, doFetch)).toEqual({ kind: 'not-known', why: 'gone' })
  })
})
