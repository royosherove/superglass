import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { CHAT_TOOLS } from '../server/agent/harnesses'
import { Backend } from './backend'
import { createMcpServer } from './server'

/** "cover" of setFactory through the tools that the chat has: `apply_ops` fills the first page of the design document and says so, and `get_catalogue` names the field. */

let dir: string
let running: RunningServer
let backend: Backend
let server: McpServer
let chat: Client

async function call(name: string, args: Record<string, unknown>): Promise<{ refused: boolean; text: string }> {
  const answer = (await chat.callTool({ name, arguments: args })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
  return { refused: answer.isError === true, text: answer.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

const COVER = { for: 'Zebrawood', by: 'Quillfeather', intro: 'Marblewick' }

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mcp-cover-'))
  running = await startServer({ dir: path.join(dir, 'ws'), port: 0, appDir: path.join(dir, 'no-app') })
  backend = new Backend({ server: running.url, env: {} })
  server = createMcpServer(backend, { launch: () => true, chat: CHAT_TOOLS, chatId: 'c43' })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  chat = new Client({ name: 'cover-chat', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), chat.connect(clientSide)])
})

afterAll(async () => {
  await chat.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

describe('the first page of the design document filled through apply_ops', () => {
  it('is written in the file, and the answer names the parts and none of their words', async () => {
    expect((await call('create_diagram', { name: 'Orchard' })).refused).toBe(false)
    const done = await call('apply_ops', { id: 'orchard', ops: [{ op: 'setFactory', cover: COVER }] })
    expect(done.refused, done.text).toBe(false)
    expect(done.text).toContain('wrote "Prepared for", "Prepared by" and "Introduction" on the first page of the design document')
    expect(done.text).not.toMatch(/Zebrawood|Quillfeather|Marblewick/)
    expect((JSON.parse(await readFile(path.join(dir, 'ws', 'orchard.superglass.json'), 'utf8')) as { cover?: unknown }).cover).toEqual(COVER)
  })

  it('get_catalogue names the field and its three parts', async () => {
    expect((await call('get_catalogue', { operation: 'setFactory' })).text).toContain('cover {for (Prepared for, 80 characters at the most)')
  })
})
