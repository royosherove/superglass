import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TECH } from '../src/name.mjs'
import { startServer } from './app'
import type { RunningServer } from './app'
import { follow } from './testing/follow'

/**
 * `tabsTold`: the answer of a making says how many tabs of the app were told of the new diagram. A server of
 * its own on a workspace of its own, with one diagram, "watched", whose stream a tab or a program follows.
 */

let root: string
let running: RunningServer
let base: string

const CLIENT = `${TECH.header.read[0]}client`

async function call(method: string, pathname: string, body?: unknown, by?: string): Promise<{ status: number; body: any }> {
  const response = await fetch(base + pathname, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(by === undefined ? {} : { [CLIENT]: by }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() }
}

/** Makes the diagram `id` as `by` (no label where undefined) and gives back how many tabs its answer says were told. */
const toldOf = async (id: string, by?: string): Promise<unknown> => (await call('POST', '/api/diagrams', { id, name: id }, by)).body.tabsTold

/** How many tabs the server counts on the diagram "watched": it stops counting a stream a moment after that stream is closed. */
const tabsWatching = async (): Promise<unknown> => (await call('GET', '/api/diagrams/watched/ui')).body.tabs

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'made-told-'))
  const dir = path.join(root, 'diagrams')
  await mkdir(dir, { recursive: true })
  running = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app') })
  base = running.url
  await toldOf('watched', 'browser')
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('how many tabs of the app were told of a diagram that an agent made', () => {
  it('is 0 while no stream is followed, and 0 while only a program follows one', async () => {
    expect(await toldOf('nobody-there', 'mcp')).toBe(0)
    const program = await follow(base, 'watched')
    const another = await follow(base, null, 'cli')
    expect(await toldOf('a-program-there', 'mcp')).toBe(0)
    program.close()
    another.close()
  })

  it('is 1 with one tab that follows another diagram, and 2 with a second tab that follows the workspace alone: under mcp, under cli and with no label', async () => {
    const tab = await follow(base, 'watched', 'browser-abc123')
    expect(await toldOf('one-tab', 'mcp')).toBe(1)
    const alone = await follow(base, null, 'browser-def456')
    expect([await toldOf('two-tabs', 'mcp'), await toldOf('by-command', 'cli'), await toldOf('by-request')]).toEqual([2, 2, 2])
    alone.close()
    tab.close()
    await expect.poll(tabsWatching).toBe(0)
  })

  it('counts a tab once, however many streams it follows, until its last stream has closed', async () => {
    const ofDiagram = await follow(base, 'watched', 'browser-abc123')
    const ofWorkspace = await follow(base, null, 'browser-abc123')
    expect(await toldOf('one-tab-two-streams', 'mcp')).toBe(1)
    ofWorkspace.close()
    await expect.poll(() => toldOf(`one-stream-left-${Date.now()}`, 'mcp')).toBe(1)
    ofDiagram.close()
    await expect.poll(tabsWatching).toBe(0)
    await expect.poll(() => toldOf(`no-stream-left-${Date.now()}`, 'mcp')).toBe(0)
  })

  it('is 0 for a diagram that a tab of the app made, however many tabs follow', async () => {
    const tab = await follow(base, 'watched', 'browser-abc123')
    expect([await toldOf('of-a-tab', 'browser'), await toldOf('of-a-link', 'browser-abc123.1')]).toEqual([0, 0])
    tab.close()
    await expect.poll(tabsWatching).toBe(0)
  })

  it('no longer counts a tab that has closed', async () => {
    const tab = await follow(base, 'watched', 'browser-abc123')
    expect(await toldOf('while-open', 'mcp')).toBe(1)
    tab.close()
    await expect.poll(tabsWatching).toBe(0)
    expect(await toldOf('after-closing', 'mcp')).toBe(0)
  })
})
