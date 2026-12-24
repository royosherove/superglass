import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { keepTake } from '../server/recordings'
import type { ListedTake } from '../server/recordings'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * `export_diagram` with `what: "recording"` as a film: what the tool answers when a film comes. No Chromium is
 * started: the server of these cases has an app, and its browser is a stand-in whose page hands back a film of
 * four letters for the recording that the server chose.
 */

vi.mock('playwright-core', () => {
  let laid: unknown
  const app = {
    useDoc: { getState: () => ({ setDocument: (doc: unknown) => void (laid = doc), doc: laid }) },
    bridge: { root: {}, camera: null },
    exportApi: { filmOfKeptRecording: async () => new Blob(['film']) },
  }
  const standIn = {
    on: () => undefined,
    goto: async () => undefined,
    waitForFunction: async () => undefined,
    // A page is asked twice: for its fonts, and then, with the job, for the file.
    evaluate: async (inPage: (job: unknown) => Promise<unknown>, job?: unknown) => {
      if (job === undefined) return undefined
      vi.stubGlobal('window', { __app: app })
      return inPage(job).finally(() => vi.unstubAllGlobals())
    },
  }
  const context = { newPage: async () => standIn, close: async () => undefined }
  return { chromium: { launch: async () => ({ newContext: async () => context, close: async () => undefined }) } }
})

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

let root: string
let running: RunningServer
let backend: Backend
let server: McpServer
let client: Client
/** The recordings of the drawing, the second made last. */
const kept: ListedTake[] = []

/** A film of the drawing as webm, with what stands inside options. */
const film = async (options?: Record<string, unknown>): Promise<Answer> =>
  (await client.callTool({ name: 'export_diagram', arguments: { id: 'mill-race', format: 'webm', what: 'recording', ...(options === undefined ? {} : { options }) } })) as Answer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'recording-film-answer-'))
  const [dir, appDir] = [path.join(root, 'ws'), path.join(root, 'app')]
  for (const made of [dir, appDir]) await mkdir(made)
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir, port: 0, appDir, agents: false })
  backend = new Backend({ server: running.url, env: {}, home: path.join(root, 'home') })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'recording-film-answer-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  expect(((await client.callTool({ name: 'create_diagram', arguments: { name: 'Mill race' } })) as Answer).isError).toBeFalsy()
  for (const minute of [41, 42]) {
    const listed = keepTake(dir, new Uint8Array(2048), { name: 'Mill race', made: `2026-03-14T16:${minute}:00.000Z`, ms: 3200 })
    if (typeof listed === 'string') throw new Error(`The recording was not kept: ${listed}.`)
    kept.push(listed)
  }
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('the answer of export_diagram for a film of a kept recording', () => {
  it('says which recording was filmed on a line of its own under the summary, where none was named: the one made last', async () => {
    const answer = await film()
    expect(answer.isError).toBeFalsy()
    expect(answer.content).toHaveLength(1)
    const [summary, filmed, ...more] = (answer.content[0].text ?? '').split('\n')
    expect(summary).toMatch(/^Wrote .*mill-race-recording\.webm \(webm, 4 bytes, rendered by the app in headless Chromium\)\.$/)
    expect(filmed).toBe(`The film is of the recording ${kept[1].take}, made 2026-03-14T16:42:00.000Z, 3.2 s.`)
    expect(more).toEqual([])
  })

  it('names the recording that take names', async () => {
    expect((await film({ take: kept[0].take })).content[0].text).toContain(`\nThe film is of the recording ${kept[0].take}, `)
  })

  it('refuses a take that is no text before the server is asked, by the name of the field', async () => {
    const answer = await film({ take: 70412958 })
    expect(answer.isError).toBe(true)
    expect(answer.content[0].text).toMatch(/options[\s\S]*take/)
    expect(answer.content[0].text).toContain('expected string')
  })
})
