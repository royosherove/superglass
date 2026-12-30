import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { askHealth, folderNow, HEALTH_MOST_BYTES, forgetServer, pageFolder, pageHealth } from './health'

const answered = (status: number, body: unknown): Response => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the question a page asks the server behind it', () => {
  it('is one request, never read from a cache, and says who answered and the folder of the workspace', async () => {
    const sent = vi.fn(async (_url: string, _init: RequestInit) => answered(200, { ok: true, name: 'arch3d', workspace: '/home/me/diagrams' }))
    expect(await askHealth(sent as unknown as typeof fetch)).toEqual({ answer: 'there', folder: '/home/me/diagrams' })
    expect(sent.mock.calls.map(([url, init]) => [url, init.cache])).toEqual([['/api/health', 'no-store']])
  })

  it.each<[string, () => Promise<Response>, unknown]>([
    ['a Superglass server that names no folder', async () => answered(200, { name: 'arch3d' }), { answer: 'there', folder: null }],
    ['another program that names a folder', async () => answered(200, { workspace: '/home/me/diagrams' }), { answer: 'not-there', folder: '/home/me/diagrams' }],
    ['a folder that is no text', async () => answered(200, { name: 'arch3d', workspace: { dir: '/home/me' } }), { answer: 'there', folder: null }],
    ['a route that is not known', async () => answered(404, 'Not found'), { answer: 'not-there', folder: null }],
    ['an answer that is no JSON', async () => ({ ok: true, status: 200, json: () => Promise.reject(new SyntaxError('Unexpected token <')) }) as unknown as Response, { answer: 'not-there', folder: null }],
    ['a connection that is refused', () => Promise.reject(new TypeError('Failed to fetch')), { answer: 'not-there', folder: null }],
  ])('%s', async (_what, answer, said) => {
    expect(await askHealth(answer as unknown as typeof fetch)).toEqual(said)
  })

  it('is read up to a bound: an answer that never ends is let go of, and is no server of the app', async () => {
    let [sent, ended] = [0, false]
    const piece = new TextEncoder().encode(' '.repeat(16 * 1024))
    const endless = new ReadableStream<Uint8Array>({
      pull: (into) => {
        sent += piece.length
        into.enqueue(piece)
      },
      cancel: () => void (ended = true),
    })
    expect(await askHealth((async () => new Response(endless)) as unknown as typeof fetch)).toEqual({ answer: 'not-there', folder: null })
    expect([sent < 2 * HEALTH_MOST_BYTES, ended]).toEqual([true, true])
  })

  it('says no answer where the page stopped waiting, after four seconds', async () => {
    vi.useFakeTimers()
    let givenUp = 0
    const silent = ((_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal!.addEventListener('abort', () => {
          givenUp++
          reject(new DOMException('Aborted', 'AbortError'))
        })
      })) as unknown as typeof fetch
    let said: unknown = null
    const waiting = askHealth(silent).then((heard) => (said = heard))
    await vi.advanceTimersByTimeAsync(3999)
    expect([said, givenUp]).toEqual([null, 0])
    await vi.advanceTimersByTimeAsync(1)
    await waiting
    expect([said, givenUp]).toEqual([{ answer: 'no-answer', folder: null }, 1])
  })
})

describe('the one answer of a page', () => {
  const YES = { ok: true, name: 'arch3d' }
  /** What the server says to each question in turn; the last is said to every question after it. */
  let says: unknown[]
  let sent: number

  beforeEach(() => {
    forgetServer()
    sent = 0
    vi.stubGlobal('fetch', async () => {
      sent++
      const said = says.length > 1 ? says.shift() : says[0]
      return said === null ? answered(404, 'Not found') : answered(200, said)
    })
  })

  it('is awaited by every part that asks while the question is on its way, and a yes is read by every part that asks after it', async () => {
    says = [YES]
    const heard = await Promise.all([pageHealth(), pageHealth(), pageHealth(true), pageFolder()])
    expect(heard).toEqual([{ answer: 'there', folder: null }, { answer: 'there', folder: null }, { answer: 'there', folder: null }, null])
    expect((await pageHealth()).answer).toBe('there')
    expect(sent).toBe(1)
  })

  it('is asked for anew by a later ask, also after a yes, and the newest answer is the one of the page', async () => {
    says = [YES, null, YES]
    await pageHealth()
    expect([(await pageHealth(true)).answer, sent]).toEqual(['not-there', 2])
    // The yes went with the no that came after it: the next part that wants to know asks.
    expect([(await pageHealth()).answer, sent]).toEqual(['there', 3])
    expect([(await pageHealth()).answer, sent]).toEqual(['there', 3])
  })

  it('is kept for nobody where no server answered: the next part that wants to know asks again', async () => {
    says = [null, null, YES]
    expect([(await pageHealth()).answer, (await pageHealth()).answer, (await pageHealth()).answer, sent]).toEqual(['not-there', 'not-there', 'there', 3])
  })

  it('gives the folder to its first ask of a page without a second question, asks anew while none is named, and never again once one is', async () => {
    says = [YES, YES, { ...YES, workspace: '/home/me/diagrams' }]
    await pageHealth()
    expect([await pageFolder(), sent]).toEqual([null, 1])
    expect([await pageFolder(), sent]).toEqual([null, 2])
    expect([await pageFolder(), await pageFolder(), sent]).toEqual(['/home/me/diagrams', '/home/me/diagrams', 3])
  })

  it('names the folder that the server named last: a later ask that a server of another workspace answers moves it, and the folder itself asks nothing more', async () => {
    says = [{ ...YES, workspace: '/home/me/diagrams' }, { ...YES, workspace: '/home/me/second' }, null]
    expect([await pageFolder(), sent]).toEqual(['/home/me/diagrams', 1])
    await pageHealth(true)
    expect([await pageFolder(), sent]).toEqual(['/home/me/second', 2])
    // No server answers the next ask: the folder that was named stays.
    await pageHealth(true)
    expect([await pageFolder(), sent]).toEqual(['/home/me/second', 3])
  })

  it('says without a request which folder the page goes by now: none before a Superglass server named one, then the one that was named last', async () => {
    says = [{ ...YES, workspace: '/home/me/diagrams' }, { ...YES, workspace: '/home/me/second' }, null]
    expect([folderNow(), sent]).toEqual([null, 0])
    await pageHealth()
    expect([folderNow(), sent]).toEqual(['/home/me/diagrams', 1])
    await pageHealth(true)
    expect([folderNow(), sent]).toEqual(['/home/me/second', 2])
    // No server answers the next ask: the folder that was named stays, however often it is read.
    await pageHealth(true)
    expect([folderNow(), folderNow(), sent]).toEqual(['/home/me/second', '/home/me/second', 3])
  })

  it('takes no folder from an answer that no Superglass server gave, and asks anew the next time', async () => {
    says = [{ workspace: '/home/someone/diagrams' }, { ...YES, workspace: '/home/me/diagrams' }]
    expect([await pageFolder(), sent]).toEqual([null, 1])
    expect([await pageFolder(), await pageFolder(), sent]).toEqual(['/home/me/diagrams', '/home/me/diagrams', 2])
  })

  it('is forgotten with the page: the next ask is the first of a page, and an answer to the page before is kept by nobody', async () => {
    says = [{ ...YES, workspace: '/home/me/diagrams' }, YES]
    const before = pageHealth()
    forgetServer()
    expect((await before).folder).toBe('/home/me/diagrams')
    expect([(await pageHealth()).answer, await pageFolder(), sent]).toEqual(['there', null, 2])
  })
})

describe('the sources of the app', () => {
  /** Every source file of the app that is no row of a test and no stand-in for rows. */
  const sources = (): string[] =>
    readdirSync('src', { recursive: true, encoding: 'utf8' })
      .map((name) => join('src', name))
      .filter((path) => /\.(ts|tsx|mjs)$/.test(path) && !/\.test\.tsx?$/.test(path) && path !== join('src', 'remote', 'testkit.ts'))

  it('send the question from one file', () => {
    const quoted = /['"`]\/api\/health['"`]/
    expect(sources().filter((path) => quoted.test(readFileSync(path, 'utf8')))).toEqual([join('src', 'remote', 'health.ts')])
  })
})
