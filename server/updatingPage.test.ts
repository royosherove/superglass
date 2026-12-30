import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo, Server } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { runInNewContext } from 'node:vm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { serveStatic } from './static'
import { ASKS_EVERY_S, ASKS_MOST, UPDATING_PAGE, updatingWords } from './updatingPage'

/** What the app's address answers while an update puts the files of the page in place, and what that page does by itself. */

let folder: string
let server: Server
let base: string
let updating = true
beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'updating-page-'))
  await mkdir(path.join(folder, 'dist'))
  server = createServer((req, res) => void serveStatic(req, res, path.join(folder, 'dist'), new URL(req.url ?? '/', 'http://app').pathname, updating))
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(async () => {
  await new Promise((closed) => server.close(closed))
  await rm(folder, { recursive: true, force: true })
})

describe('the address of the app while its files are put in place', () => {
  it('says that the app is being updated, is kept by no browser and carries the policy of the page', async () => {
    const answer = await fetch(`${base}/?doc=orders`)
    expect([answer.status, answer.headers.get('retry-after'), answer.headers.get('cache-control'), answer.headers.get('x-frame-options')]).toEqual([503, String(ASKS_EVERY_S), 'no-store', 'SAMEORIGIN'])
    expect(await answer.text()).toBe(UPDATING_PAGE)
  })

  it('answers a question for the headers alone in the same way', async () => {
    const answer = await fetch(base, { method: 'HEAD' })
    expect([answer.status, answer.headers.get('retry-after')]).toEqual([503, String(ASKS_EVERY_S)])
  })

  it('is the app once the update is over and not as soon as its page is there; with no update under way it is what there is to say of an app without one', async () => {
    updating = false
    const none = await fetch(base)
    expect([none.status, none.headers.get('retry-after')]).toEqual([503, null])
    expect(await none.text()).toContain('has not been built yet')
    updating = true
    await writeFile(path.join(folder, 'dist', 'index.html'), '<!doctype html><title>The app</title>')
    for (const address of ['/', '/index.html', '/?doc=orders']) expect((await fetch(base + address)).headers.get('retry-after'), address).toBe(String(ASKS_EVERY_S))
    updating = false
    const app = await fetch(base)
    expect([app.status, app.headers.get('retry-after')]).toEqual([200, null])
  })
})

/** The page as a browser runs it: `answers` are what its questions get, and the last one stands for all after it. A null is no answer. */
async function opened(answers: Array<Record<string, string> | null>): Promise<{ asked: number; loads: number; waits: number[]; says: string }> {
  const [script = ''] = /(?<=<script>)[^]*(?=<\/script>)/.exec(UPDATING_PAGE) ?? []
  const page = { asked: 0, loads: 0, waits: [] as number[], says: '' }
  let next: (() => unknown) | null = null
  const fetched = vi.fn(async (href: string, how: { method: string }) => {
    expect([href, how.method]).toEqual(['http://app/?doc=orders', 'HEAD'])
    const headers = answers[Math.min((page.asked += 1), answers.length) - 1]
    if (headers === null) throw new TypeError('Failed to fetch')
    return { headers: new Headers(headers) }
  })
  runInNewContext(script, {
    fetch: fetched,
    AbortSignal,
    location: { href: 'http://app/?doc=orders', reload: () => (page.loads += 1) },
    document: { getElementById: () => ({ set textContent(text: string) { page.says = text } }) },
    setTimeout: (run: () => unknown, ms: number) => {
      page.waits.push(ms)
      next = run
    },
  })
  while (next !== null) {
    const run: () => unknown = next
    next = null
    await run()
  }
  return page
}
const WAIT = { 'Retry-After': '2' }

describe('the page that waits', () => {
  it('asks every two seconds and loads itself once another answer comes, also after a moment in which nobody answered', async () => {
    expect(await opened([WAIT, null, WAIT, {}])).toEqual({ asked: 4, loads: 1, waits: [2000, 2000, 2000, 2000], says: '' })
  })

  it('stops after its last question, and then says what a person can do', async () => {
    const page = await opened([WAIT])
    expect([page.asked, page.loads, page.says]).toEqual([ASKS_MOST, 0, updatingWords.over])
  })
})
