import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { keepTake } from '../server/recordings'
import { recordingsListed } from '../server/recordingsOfDrawing'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * `export_diagram` with `what: "recording"`: the list of the recordings that a server keeps of a drawing, asked
 * by the SDK's own client of a server of these cases on a workspace of their own, in which five are kept.
 */

let root: string
let dir: string
let running: RunningServer
let backend: Backend
let server: McpServer
let client: Client

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

const call = async (name: string, args: Record<string, unknown>): Promise<Answer> => (await client.callTool({ name, arguments: args })) as Answer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'recording-list-tool-'))
  dir = path.join(root, 'ws')
  const appDir = path.join(root, 'app')
  await mkdir(dir)
  await mkdir(appDir)
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir, port: 0, appDir, agents: false })
  backend = new Backend({ server: running.url, env: {}, home: path.join(root, 'home') })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'recording-list-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  expect((await call('create_diagram', { name: 'Canal basin' })).isError).toBeFalsy()
  for (const [name, second] of [['Canal basin', 1], ['Canal basin', 2], ['Canal basin', 3], ['Tow path', 4], ['Tow path', 5]] as const) {
    keepTake(dir, new Uint8Array(2048), { name, made: `2026-05-17T09:30:0${second}.000Z`, ms: 2500 })
  }
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('export_diagram with what "recording"', () => {
  it('writes the list to its file and hands it back as the server writes it, with no word of a run', async () => {
    const list = await call('export_diagram', { id: 'canal-basin', format: 'md', what: 'recording' })
    expect(list.isError).toBeFalsy()
    expect(list.content).toHaveLength(2)
    expect(list.content[0].text).toMatch(/^Wrote .*canal-basin-recording\.md \(md, [^)]*, rendered in Node\)\.$/)
    expect(list.content[1].text).toBe(recordingsListed(dir, 'Canal basin'))
    expect(list.content[1].text?.split('\n').filter((line) => line.startsWith('- '))).toHaveLength(3)
  })

  it('refuses an option beside it by its word', async () => {
    const ofARun = await call('export_diagram', { id: 'canal-basin', format: 'md', what: 'recording', options: { scenario: 'A busy day' } })
    expect(ofARun.isError).toBe(true)
    expect(ofARun.content[0].text).toContain('The list of kept recordings is of the drawing, not of a run: leave "options.scenario" out.')
    const other = await call('export_diagram', { id: 'canal-basin', format: 'md', what: 'recording', options: { movie: 'Launch film' } })
    expect(other.isError).toBe(true)
    expect(other.content[0].text).toContain('The list of kept recordings takes no option: leave "options.movie" out.')
  })

  it('is said in the description of the tool and in the words of "what"', async () => {
    const { description, inputSchema } = (await client.listTools()).tools.find(({ name }) => name === 'export_diagram') ?? { inputSchema: {} }
    expect(description).toContain('or "recording" (md: the list of the recordings that the server keeps of the drawing, the one made last first; it needs a server on this computer, and no option goes with it)')
    expect((inputSchema.properties as Record<string, { description?: string }> | undefined)?.what?.description).toContain('"recording" (the list of the recordings that the server keeps of the drawing)')
  })
})
