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

/** "view" of saveView through the tools that the chat has: `apply_ops` renames a saved view and says so, and `get_catalogue` names the field. */

let dir: string
let running: RunningServer
let backend: Backend
let server: McpServer
let chat: Client

async function call(name: string, args: Record<string, unknown>): Promise<{ refused: boolean; text: string }> {
  const answer = (await chat.callTool({ name, arguments: args })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
  return { refused: answer.isError === true, text: answer.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

const viewsOf = async (): Promise<Array<Record<string, unknown>>> =>
  (JSON.parse(await readFile(path.join(dir, 'ws', 'shipyard.superglass.json'), 'utf8')) as { views: Array<Record<string, unknown>> }).views

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mcp-view-renamed-'))
  running = await startServer({ dir: path.join(dir, 'ws'), port: 0, appDir: path.join(dir, 'no-app') })
  backend = new Backend({ server: running.url, env: {} })
  server = createMcpServer(backend, { launch: () => true, chat: CHAT_TOOLS, chatId: 'c42' })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  chat = new Client({ name: 'view-renamed-chat', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), chat.connect(clientSide)])
})

afterAll(async () => {
  await chat.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

describe('a saved view renamed through apply_ops', () => {
  it('keeps its id and its camera, and the answer says both names', async () => {
    const made = await call('create_diagram', { name: 'Shipyard', ops: [{ op: 'saveView', name: 'Deck', look: 'side' }] })
    expect(made.refused, made.text).toBe(false)
    const [was] = await viewsOf()
    const done = await call('apply_ops', { id: 'shipyard', ops: [{ op: 'saveView', view: 'Deck', name: 'Opening' }] })
    expect(done.refused, done.text).toBe(false)
    expect(done.text).toContain(`Renamed the saved view ${String(was.id)} from "Deck" to "Opening"`)
    expect(await viewsOf()).toEqual([{ ...was, name: 'Opening' }])
  })

  it('get_catalogue names the field and what goes with it', async () => {
    expect((await call('get_catalogue', { operation: 'saveView' })).text).toContain('view (the saved view to change, by its id or name: "name" is then its new name')
  })
})
