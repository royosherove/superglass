import { afterEach, describe, expect, it, vi } from 'vitest'
import { changedLast, newestDiagram } from './newest'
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

  it('is none where the workspace holds none, and where the answer is no list', () => {
    for (const answer of [{ diagrams: [] }, { diagrams: 'alpha' }, { diagrams: { alpha: row('alpha', '2026-12-02T10:00:00.000Z') } }, {}, [], null, undefined, 'alpha', 3]) {
      expect(changedLast(answer)).toBeNull()
    }
  })
})

describe('the ask for that diagram', () => {
  const giveUp = (): AbortController => new AbortController()

  it('asks the list once, past the browser’s cache, and names the diagram', async () => {
    const asked: Array<[string, RequestInit | undefined]> = []
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      asked.push([String(input), init])
      return new Response(JSON.stringify({ diagrams: [row('alpha', '2026-12-02T10:00:00.000Z')] }))
    })
    const wait = giveUp()
    expect(await newestDiagram(wait.signal)).toBe('alpha')
    expect(asked).toEqual([['/api/diagrams', { signal: wait.signal, cache: 'no-store' }]])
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

  it('names none from the moment the wait is ended, and before it where the wait had ended already', async () => {
    vi.stubGlobal('fetch', (_: RequestInfo | URL, init?: RequestInit) => neverAnswered(init))
    const wait = giveUp()
    const answer = newestDiagram(wait.signal)
    wait.abort()
    expect(await answer).toBeNull()
    expect(await newestDiagram(wait.signal)).toBeNull()
  })
})
