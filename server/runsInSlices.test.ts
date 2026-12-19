import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { LINE_FULL, LINE_HOLDS } from '../src/api/inTurn'
import { ENGINE_LIMITS } from '../src/factory/engine'
import { DAY, factoryDoc, scenario } from '../src/factory/engine/testkit'
import { serializeDocument } from '../src/model/validate'
import { startServer } from './app'
import type { RunningServer } from './app'

/**
 * `POST …/runs` and the server's one thread: a run is worked out a slice at a time, so a request that is asked
 * while heavy runs are worked out is answered before them; and a run whose work piles up is answered as too big.
 */

let root: string
let running: RunningServer

const ask = (method: string, pathname: string, body?: unknown): Promise<Response> =>
  fetch(running.url + pathname, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'server-runs-in-slices-'))
  const dir = path.join(root, 'ws')
  await mkdir(dir, { recursive: true })
  // A source that sends far more often than its line can take, over a whole day.
  const doc = factoryDoc(
    [{ id: 'in', role: 'source', every: 0.0864 }, { id: 'a', takes: 30, workers: 4 }, { id: 'b', takes: 10, workers: 4 }, { id: 'end' }],
    [{ id: 'e1', from: 'in', to: 'a' }, { id: 'e2', from: 'a', to: 'b' }, { id: 'e3', from: 'b', to: 'end' }],
  )
  doc.factory = { ...doc.factory!, scenarios: [scenario({ id: 'day', name: 'A day', load: 'stream', clock: { lasts: DAY } })] }
  await writeFile(path.join(dir, 'piles-up.superglass.json'), serializeDocument(doc))
  running = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app') })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('POST /api/diagrams/:id/runs, a slice at a time', () => {
  it('answers a run whose work piles up as too big, at the count of work under way at once', async () => {
    const answer = await ask('POST', '/api/diagrams/piles-up/runs', {})
    const body = (await answer.json()) as { stopped: string; text: string }
    expect([answer.status, body.stopped]).toEqual([200, 'tooBig'])
    expect(body.text).toContain(`Stopped at its limit of ${ENGINE_LIMITS.alive.toLocaleString('en-US')} pieces of work and calls under way at once, on day 1: most of them waiting at a (`)
  })

  it('answers a small request that is asked beside two such runs before either of them', async () => {
    const order: string[] = []
    const noted = (name: string) => (answer: Response) => answer.text().then(() => order.push(name))
    const runs = Array.from({ length: 2 }, (_, index) => ask('POST', '/api/diagrams/piles-up/runs', {}).then(noted(`run ${index + 1}`)))
    const small = ask('GET', '/api/diagrams').then(noted('list'))
    await Promise.all([...runs, small])
    expect(order[0]).toBe('list')
    expect(order).toHaveLength(3)
  })

  it('works the run of an export out a slice at a time too: a small request asked beside two such exports is answered before either', async () => {
    const order: string[] = []
    const noted = (name: string) => (answer: Response) => answer.text().then((text) => (order.push(name), text))
    const exports = Array.from({ length: 2 }, (_, index) => ask('POST', '/api/diagrams/piles-up/export', { format: 'md', options: { what: 'results' } }).then(noted(`export ${index + 1}`)))
    const small = ask('GET', '/api/diagrams').then(noted('list'))
    const texts = await Promise.all([...exports, small])
    expect(order[0]).toBe('list')
    expect(texts[0]).toContain(`Stopped at its limit of ${ENGINE_LIMITS.alive.toLocaleString('en-US')} pieces of work and calls under way at once`)
    expect(texts[1]).toBe(texts[0])
  })

  it('tells an asker that finds the line full at once to ask again, and takes the next once those in the line have hung up', async () => {
    const hung = new AbortController()
    type Told = { status: number; again: string | null; error?: string }
    const asked = Array.from({ length: LINE_HOLDS + 8 }, () =>
      fetch(`${running.url}/api/diagrams/piles-up/runs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: hung.signal }).then(
        async (answer): Promise<Told> => ({ status: answer.status, again: answer.headers.get('retry-after'), ...((await answer.json()) as { error?: string }) }),
        () => null,
      ),
    )
    const busy = await Promise.any(asked.map(async (one) => {
      const told = await one
      if (told?.status !== 503) throw new Error('This one was answered or hung up.')
      return told
    }))
    expect(busy).toEqual({ status: 503, again: '5', error: LINE_FULL })
    // An export that works a run out waits in the same line, and is told the same while it is full.
    const exported = await ask('POST', '/api/diagrams/piles-up/export', { format: 'md', options: { what: 'results' } })
    expect([exported.status, exported.headers.get('retry-after'), ((await exported.json()) as { error: string }).error]).toEqual([503, '5', LINE_FULL])
    hung.abort()
    await Promise.all(asked)
    // The places of those that hung up are given to whoever asks next, as soon as the server has seen them go.
    let next = await ask('POST', '/api/diagrams/piles-up/runs', { part: 'lead' })
    while (next.status === 503) next = await ask('POST', '/api/diagrams/piles-up/runs', { part: 'lead' })
    expect(next.status).toBe(200)
    await next.text()
  })

  it('reads a diagram that is not there in the turn of its run, and says so as before', async () => {
    const answer = await ask('POST', '/api/diagrams/no-such-diagram/runs', {})
    expect(answer.status).toBe(404)
    await answer.text()
  })
})
