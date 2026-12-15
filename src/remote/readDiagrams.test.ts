// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { serializeDocument } from '../model/validate'
import { TECH } from '../name.mjs'
import { forgetServer } from './health'
import { readWorkspaceDiagrams } from './sync'

/**
 * Asking the workspace for diagrams the tab is not linked to (`readWorkspaceDiagrams`): what it answers for each,
 * and that it is asked no more than it must be.
 */

const plan = { ...createDocument(), name: 'Plan' }
let asked: string[]

/** A server that holds one diagram, "plan"; `health` says what it answers when it is looked for. */
function serverAnswers(health: () => Promise<Response> | Response): void {
  const answer = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status })
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const path = String(input)
    asked.push(path)
    if (path === '/api/health') return health()
    if (path === '/api/diagrams/plan') return answer({ document: JSON.parse(serializeDocument(plan)) as unknown, revision: 3 })
    if (path === '/api/diagrams/broken') return answer({ error: 'It cannot be read.' }, 500)
    if (path === '/api/diagrams/odd') return answer({ document: { not: 'a diagram' }, revision: 1 })
    return answer({ error: 'Not here.' }, 404)
  })
}

const here = (): Response => new Response(JSON.stringify({ name: 'arch3d' }))

/** The page says that the Superglass server serves it, as the server's own page does. */
function markPage(): void {
  const mark = document.createElement('meta')
  mark.name = 'superglass-server'
  document.head.append(mark)
}

beforeEach(() => {
  forgetServer()
  asked = []
  window.history.replaceState(null, '', '/')
})

afterEach(() => {
  document.head.querySelector('meta[name="superglass-server"]')?.remove()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('the workspace, asked for diagrams the tab is not linked to', () => {
  it('hands out each as it has it, says which it does not have, and gives no answer for one it cannot hand out', async () => {
    markPage()
    serverAnswers(here)
    const [held, gone, broken, odd] = await Promise.all(readWorkspaceDiagrams(['plan', 'no-such', 'broken', 'odd']))
    expect(held).toMatchObject({ id: plan.id, name: 'Plan' })
    expect(gone).toBe('gone')
    expect(broken).toBeNull()
    expect(odd).toBeNull()
  })

  it('is looked for once for them all, and each diagram is asked for once', async () => {
    markPage()
    serverAnswers(here)
    await Promise.all(readWorkspaceDiagrams(['plan', 'no-such']))
    expect(asked).toEqual(['/api/health', '/api/diagrams/plan', '/api/diagrams/no-such'])
  })

  it('is not asked at all where no server can be behind the page, nor for no diagram', async () => {
    serverAnswers(here)
    expect(await Promise.all(readWorkspaceDiagrams(['plan']))).toEqual([null])
    markPage()
    expect(readWorkspaceDiagrams([])).toEqual([])
    expect(asked).toEqual([])
  })

  it('is looked for behind a page that carries the mark of today’s word, and known by today’s word as its name', async () => {
    const mark = document.createElement('meta')
    mark.name = `${TECH.pageMark.read[0]}server`
    document.head.append(mark)
    serverAnswers(() => new Response(JSON.stringify({ name: TECH.healthName.read[0] })))
    const answers = await Promise.all(readWorkspaceDiagrams(['plan']))
    mark.remove()
    expect(answers).toMatchObject([{ name: 'Plan' }])
    expect(asked).toEqual(['/api/health', '/api/diagrams/plan'])
  })

  it('is looked for where the address names a diagram of it, though the page has no mark', async () => {
    window.history.replaceState(null, '', '/?doc=plan')
    serverAnswers(here)
    expect(await Promise.all(readWorkspaceDiagrams(['plan']))).toMatchObject([{ name: 'Plan' }])
  })

  it('gives no answer where no server answers, and asks for no diagram then', async () => {
    markPage()
    serverAnswers(() => Promise.reject(new TypeError('Failed to fetch')))
    expect(await Promise.all(readWorkspaceDiagrams(['plan', 'no-such']))).toEqual([null, null])
    expect(asked).toEqual(['/api/health'])
  })

  it('gives no answer for a diagram that takes too long, and does not wait for it beyond its bound', async () => {
    vi.useFakeTimers()
    markPage()
    const answer = (body: unknown): Response => new Response(JSON.stringify(body))
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/api/health') return Promise.resolve(answer({ name: 'arch3d' }))
      // Never answered: it ends only when the one who asked gives up.
      return new Promise<Response>((_, refuse) => init?.signal?.addEventListener('abort', () => refuse(new DOMException('Gave up.', 'AbortError'))))
    })
    const answers = Promise.all(readWorkspaceDiagrams(['plan']))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await answers).toEqual([null])
  })
})
