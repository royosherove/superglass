import { mkdtemp, rm } from 'node:fs/promises'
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

/**
 * The points that bend a side of a loop, through the tools that the chat has: `apply_ops` lays them with the
 * operation that changes a loop, `get_diagram` says them back as the list that the operation takes, and
 * `get_catalogue` says the two fields with their bounds.
 */

let dir: string
let running: RunningServer
let backend: Backend
let server: McpServer
let chat: Client

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

async function call(name: string, args: Record<string, unknown>): Promise<{ refused: boolean; text: string }> {
  const answer = (await chat.callTool({ name, arguments: args })) as Answer
  return { refused: answer.isError === true, text: answer.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-loop-bends-'))
  running = await startServer({ dir: path.join(dir, 'ws'), port: 0, appDir: path.join(dir, 'no-app') })
  backend = new Backend({ server: running.url, env: {} })
  server = createMcpServer(backend, { launch: () => true, chat: CHAT_TOOLS, chatId: 'c27' })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  chat = new Client({ name: 'loop-bends-chat', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), chat.connect(clientSide)])
  const ops = [{ op: 'addShape', label: 'Kiln' }, { op: 'addShape', label: 'Loom' }, { op: 'addLoop', home: 'Kiln', end: 'Loom', id: 'h_mill' }]
  expect((await call('create_diagram', { name: 'Mill', ops })).refused).toBe(false)
})

afterAll(async () => {
  await chat.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

describe('the points of a loop through the tools of the chat', () => {
  it('apply_ops lays a point on a side of a loop, and get_diagram says it as the list that the operation takes', async () => {
    const bent = await call('apply_ops', { id: 'mill', ops: [{ op: 'updateLoop', loop: 'h_mill', backBends: [{ at: 0.6, by: 2 }, { at: 0.25, by: 0.5 }] }] })
    expect(bent.refused, bent.text).toBe(false)
    expect(bent.text).toContain('1. Updated the loop (h_mill): backBends [{"at":0.25,"by":0.5},{"at":0.6,"by":2}]\n')
    const outline = (await call('get_diagram', { id: 'mill' })).text
    expect(outline).toContain('loop to n2 "Loom" and back (h_mill), backBends [{"at":0.25,"by":0.5},{"at":0.6,"by":2}]')
  })

  it('apply_ops hands on the refusal of a point that cannot stand, and the diagram keeps its points', async () => {
    const refused = await call('apply_ops', { id: 'mill', ops: [{ op: 'updateLoop', loop: 'h_mill', backBends: [{ at: 0.6, by: 0 }] }] })
    expect(refused.refused).toBe(true)
    expect(refused.text).toContain('"backBends[0].by" must be above 0, not 0.')
    expect((await call('get_diagram', { id: 'mill' })).text).toContain('backBends [{"at":0.25,"by":0.5},{"at":0.6,"by":2}]')
  })

  it('get_catalogue says the two fields of updateLoop with their bounds', async () => {
    const { text } = await call('get_catalogue', { operation: 'updateLoop' })
    expect(text).toContain('outBends, backBends (the points that bend the way out and the way back')
    expect(text).toContain('by, above 0 and at most 1,000,000, is how far out the line lies there')
    expect(text).toHaveLength(1147)
  })
})
