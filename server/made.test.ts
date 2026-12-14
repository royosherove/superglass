import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { serializeDocument } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import { startServer } from './app'
import type { RunningServer } from './app'
import { follow } from './testing/follow'
import type { Follower, StreamEvent } from './testing/follow'

/**
 * The news `made`: every open stream is told of a diagram that an agent made in the workspace, and of nothing
 * else. A server of its own on a workspace of its own, with one diagram, "watched", whose stream is followed.
 */

let root: string
let dir: string
let running: RunningServer
let base: string
let ofDiagram: Follower
let ofWorkspace: Follower

const CLIENT = `${TECH.header.read[0]}client`

async function call(method: string, pathname: string, body?: unknown, by?: string): Promise<{ status: number; body: any }> {
  const response = await fetch(base + pathname, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(by === undefined ? {} : { [CLIENT]: by }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() }
}

/** Makes the diagram `id` as `by` (no label where undefined). */
const make = (id: string, by?: string) => call('POST', '/api/diagrams', { id, name: id }, by)

/** Every event of the stream up to the first that `ends` the reading. */
async function until(stream: Follower, ends: (event: StreamEvent) => boolean): Promise<StreamEvent[]> {
  const heard: StreamEvent[] = []
  for (;;) {
    const event = await stream.next()
    heard.push(event)
    if (ends(event)) return heard
  }
}

/** Every event of the stream up to the news of the diagram `last`, which the row makes to end its reading. */
const upTo = (stream: Follower, last: string): Promise<StreamEvent[]> => until(stream, ({ event, data }) => event === 'made' && data.id === last)

const newsIn = (heard: readonly StreamEvent[]): unknown[] => heard.filter(({ event }) => event === 'made').map(({ data }) => data)

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'made-'))
  dir = path.join(root, 'diagrams')
  await mkdir(dir, { recursive: true })
  running = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app') })
  base = running.url
  await make('watched', 'browser')
  ofDiagram = await follow(base, 'watched')
  ofWorkspace = await follow(base, null)
})

afterAll(async () => {
  ofDiagram.close()
  ofWorkspace.close()
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('the news of a diagram that an agent made', () => {
  it('comes once on the stream of another diagram and once on the stream of the workspace, with the id and who made it and nothing else: under mcp, under cli and with no label', async () => {
    await make('by-tools', 'mcp')
    await make('by-command', 'cli')
    await make('by-request')
    const news = [
      { id: 'by-tools', by: 'mcp' },
      { id: 'by-command', by: 'cli' },
      { id: 'by-request', by: 'api' },
    ]
    expect(await upTo(ofDiagram, 'by-request')).toEqual(news.map((data) => ({ event: 'made', data })))
    expect(newsIn(await upTo(ofWorkspace, 'by-request'))).toEqual(news)
  })

  it('stands after the change of the same making on a stream that hears both, and the change is what it was', async () => {
    await make('in-order', 'mcp')
    const heard = await upTo(ofWorkspace, 'in-order')
    expect(heard.map(({ event }) => event)).toEqual(['change', 'made'])
    expect(heard[0].data).toMatchObject({ id: 'in-order', kind: 'created', revision: 1, by: 'mcp' })
    expect(Object.keys(heard[0].data).sort()).toEqual(['by', 'id', 'kind', 'modified', 'revision'])
    await upTo(ofDiagram, 'in-order')
  })

  it('comes for a diagram that is put at an id which the workspace did not hold', async () => {
    await call('PUT', '/api/diagrams/put-there', JSON.parse(serializeDocument(createDocument('Put there'))), 'cli')
    expect(await upTo(ofDiagram, 'put-there')).toEqual([{ event: 'made', data: { id: 'put-there', by: 'cli' } }])
    await upTo(ofWorkspace, 'put-there')
  })

  it('does not come for a diagram that a tab of the app saved, nor for a file that appeared in the folder', async () => {
    await make('of-a-tab', 'browser')
    await make('of-another-tab', 'browser-abc123.1')
    await writeFile(path.join(dir, 'dropped-in.superglass.json'), serializeDocument(createDocument('Dropped in')))
    // The workspace has noticed the file before the row makes the diagram that ends its reading.
    const noticed = await until(ofWorkspace, ({ event, data }) => event === 'change' && data.id === 'dropped-in')
    await make('after-those', 'mcp')
    expect(await upTo(ofDiagram, 'after-those')).toEqual([{ event: 'made', data: { id: 'after-those', by: 'mcp' } }])
    const all = [...noticed, ...(await upTo(ofWorkspace, 'after-those'))]
    expect(newsIn(all)).toEqual([{ id: 'after-those', by: 'mcp' }])
    expect(all.filter(({ event }) => event === 'change').map(({ data }) => `${data.id} ${data.kind} ${data.by}`)).toEqual([
      'of-a-tab created browser',
      'of-another-tab created browser-abc123.1',
      'dropped-in created file',
      'after-those created mcp',
    ])
  })

  it('does not come for a diagram that is changed, taken back by Undo or deleted', async () => {
    await make('lives-on', 'mcp')
    await upTo(ofDiagram, 'lives-on')
    await upTo(ofWorkspace, 'lives-on')
    await call('POST', '/api/diagrams/lives-on/ops', { ops: [{ op: 'addShape', label: 'A' }] }, 'mcp')
    await call('POST', '/api/diagrams/lives-on/undo', {}, 'mcp')
    await call('DELETE', '/api/diagrams/lives-on', undefined, 'mcp')
    await make('the-last', 'mcp')
    expect(await upTo(ofDiagram, 'the-last')).toEqual([{ event: 'made', data: { id: 'the-last', by: 'mcp' } }])
    const all = await upTo(ofWorkspace, 'the-last')
    expect(newsIn(all)).toEqual([{ id: 'the-last', by: 'mcp' }])
    expect(all.filter(({ event }) => event === 'change').map(({ data }) => `${data.id} ${data.kind}`)).toEqual(['lives-on updated', 'lives-on updated', 'lives-on deleted', 'the-last created'])
  })
})
