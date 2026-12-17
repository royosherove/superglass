import { afterEach, describe, expect, it, vi } from 'vitest'
import { LONGEST_FOUND_ID } from '../api/fields'
import { changedLast, LONGEST_LIST_BYTES, newestDiagram } from './newest'
import { neverAnswered } from './testkit'

/** A row of the server's list, as `GET /api/diagrams` writes one. */
const row = (id: string, modified: string, more: Record<string, unknown> = {}): Record<string, unknown> => ({ id, name: id, file: `${id}.superglass.json`, revision: 1, modified, shapes: 2, ...more })

afterEach(() => vi.unstubAllGlobals())

describe('the diagram of a workspace that was changed last, read from the server’s list', () => {
  it('is the one whose file changed last, wherever it stands in the list', () => {
    const list = [row('alpha', '2026-12-02T10:00:00.000Z'), row('beta', '2026-12-03T09:00:00.000Z'), row('gamma', '2026-12-01T23:59:59.999Z')]
    expect(changedLast({ diagrams: list })).toBe('beta')
    expect(changedLast({ diagrams: [...list].reverse() })).toBe('beta')
    expect(changedLast({ diagrams: [list[0]] })).toBe('alpha')
  })

  it('of two whose files changed at the same moment is the one that the list names first', () => {
    expect(changedLast({ diagrams: [row('alpha', '2026-12-02T10:00:00.000Z'), row('beta', '2026-12-02T10:00:00.000Z')] })).toBe('alpha')
  })

  it('is never a file that cannot be read as a diagram, however new it is', () => {
    const list = [row('alpha', '2026-12-02T10:00:00.000Z'), row('broken', '2026-12-09T10:00:00.000Z', { error: 'It is not a diagram.' })]
    expect(changedLast({ diagrams: list })).toBe('alpha')
    expect(changedLast({ diagrams: [list[1]] })).toBeNull()
  })

  it('leaves out a row that names no diagram or no moment, and reads the rest', () => {
    const good = row('alpha', '2026-12-02T10:00:00.000Z')
    const others = [null, 7, 'beta', [], {}, row('', '2026-12-09T10:00:00.000Z'), { id: 9, modified: '2026-12-09T10:00:00.000Z' }, row('late', 'next week'), { id: 'timeless' }, { id: 'number', modified: 1e15 }]
    expect(changedLast({ diagrams: [...others, good, ...others] })).toBe('alpha')
    expect(changedLast({ diagrams: others })).toBeNull()
  })

  it('leaves out a row whose id is none that a workspace gives a diagram: a dot first, a slash, a backslash, a control character, more letters than an id that finds a file', () => {
    const good = row('alpha', '2026-12-02T10:00:00.000Z')
    const mark = (code: number): string => `a${String.fromCodePoint(code)}b`
    const never = ['.', '..', '.hidden', 'a/b', '../x', '/opt/x', mark(0x5c), mark(0), mark(10), mark(0x1b), 'a'.repeat(LONGEST_FOUND_ID + 1), 'a'.repeat(100_000)]
    for (const id of never) {
      expect(changedLast({ diagrams: [row(id, '2026-12-09T10:00:00.000Z')] })).toBeNull()
      expect(changedLast({ diagrams: [row(id, '2026-12-09T10:00:00.000Z'), good] })).toBe('alpha')
    }
    for (const id of ['a'.repeat(LONGEST_FOUND_ID), 'a b%2F.', 'Two words', 'a.b']) expect(changedLast({ diagrams: [row(id, '2026-12-09T10:00:00.000Z'), good] })).toBe(id)
  })

  it('leaves out a row whose id holds a half of a pair of surrogates that stands alone', () => {
    const good = row('alpha', '2026-12-02T10:00:00.000Z')
    for (const half of [0xd800, 0xdbff, 0xdc00, 0xdfff]) {
      const id = `a${String.fromCharCode(half)}b`
      expect(changedLast({ diagrams: [row(id, '2026-12-09T10:00:00.000Z'), good] })).toBe('alpha')
      expect(changedLast({ diagrams: [row(id, '2026-12-09T10:00:00.000Z')] })).toBeNull()
    }
  })

  it('is none where the workspace holds none, and where the answer is no list', () => {
    for (const answer of [{ diagrams: [] }, { diagrams: 'alpha' }, { diagrams: { alpha: row('alpha', '2026-12-02T10:00:00.000Z') } }, {}, [], null, undefined, 'alpha', 3]) {
      expect(changedLast(answer)).toBeNull()
    }
  })
})

describe('the ask for that diagram', () => {
  const giveUp = (): AbortController => new AbortController()

  it('asks the list once, past the browser’s cache, follows no redirect, and names the diagram', async () => {
    const asked: Array<[string, RequestInit | undefined]> = []
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      asked.push([String(input), init])
      return new Response(JSON.stringify({ diagrams: [row('alpha', '2026-12-02T10:00:00.000Z')] }))
    })
    const wait = giveUp()
    expect(await newestDiagram(wait.signal)).toBe('alpha')
    expect(asked).toEqual([['/api/diagrams', { signal: wait.signal, cache: 'no-store', redirect: 'error' }]])
  })

  it('names none, and throws nothing, where the server refuses, answers what is no JSON, or cannot be reached', async () => {
    const answers: Array<() => Promise<Response>> = [
      async () => new Response(JSON.stringify({ diagrams: [row('alpha', '2026-12-02T10:00:00.000Z')] }), { status: 500 }),
      async () => new Response('<html>'),
      async () => Promise.reject(new TypeError('Failed to fetch')),
    ]
    for (const answer of answers) {
      vi.stubGlobal('fetch', answer)
      expect(await newestDiagram(giveUp().signal)).toBeNull()
    }
  })

  it('names none where the list is answered by a redirect: the list of another address is never read', async () => {
    const elsewhere = { diagrams: [row('from-elsewhere', '2026-12-02T10:00:00.000Z')] }
    // What a browser does with an answer that sends it on: it goes there unless the ask says that this is an error.
    vi.stubGlobal('fetch', async (_: RequestInfo | URL, init?: RequestInit) => {
      if (init?.redirect === 'error') throw new TypeError('Failed to fetch')
      return new Response(JSON.stringify(elsewhere))
    })
    expect(await newestDiagram(giveUp().signal)).toBeNull()
  })

  /**
   * An answer of `bytes` bytes that begins with a good list and goes on in spaces, handed out a megabyte at a
   * time: with how many bytes were handed out, and whether whoever read it gave it up.
   */
  function listOf(bytes: number) {
    const head = new TextEncoder().encode(JSON.stringify({ diagrams: [row('alpha', '2026-12-02T10:00:00.000Z')] }))
    const spaces = new Uint8Array(1024 * 1024).fill(0x20)
    const seen = { handed: 0, givenUp: false }
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        const piece = seen.handed === 0 ? head : spaces.subarray(0, Math.min(spaces.length, bytes - seen.handed))
        seen.handed += piece.length
        controller.enqueue(piece)
        if (seen.handed >= bytes) controller.close()
      },
      cancel() {
        seen.givenUp = true
      },
    })
    return { seen, answer: new Response(body) }
  }

  it('reads a list of as many bytes as the bound, and names its diagram', async () => {
    const list = listOf(LONGEST_LIST_BYTES)
    vi.stubGlobal('fetch', async () => list.answer)
    expect(await newestDiagram(giveUp().signal)).toBe('alpha')
    expect(list.seen).toEqual({ handed: LONGEST_LIST_BYTES, givenUp: false })
  })

  it('gives a longer list up at the bound, unread to its end, and names none', async () => {
    const list = listOf(4 * LONGEST_LIST_BYTES)
    vi.stubGlobal('fetch', async () => list.answer)
    expect(await newestDiagram(giveUp().signal)).toBeNull()
    expect(list.seen.givenUp).toBe(true)
    expect(list.seen.handed).toBeLessThanOrEqual(LONGEST_LIST_BYTES + 2 * 1024 * 1024)
  })

  it('names none from the moment the wait is ended, and before it where the wait had ended already', async () => {
    vi.stubGlobal('fetch', (_: RequestInfo | URL, init?: RequestInit) => neverAnswered(init))
    const wait = giveUp()
    const answer = newestDiagram(wait.signal)
    wait.abort()
    expect(await answer).toBeNull()
    expect(await newestDiagram(wait.signal)).toBeNull()
  })
})
