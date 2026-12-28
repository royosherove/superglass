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

/**
 * "fromPhase" of updateShape through the tools that the chat has: `apply_ops` writes the word of the phase and says
 * so, a dry run writes nothing, and `get_catalogue` names the field.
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

const START = [
  { op: 'setPhase', name: 'Spring' }, { op: 'setPhase', name: 'Summer' },
  { op: 'addShape', id: 'press', label: 'Press', kind: 'box', position: { x: 0, z: 0 } }, { op: 'addShape', id: 'field', label: 'Field', kind: 'zone', position: { x: 0, z: 900 } },
]
const FROM_SUMMER = [{ op: 'updateShape', shape: 'Press', fromPhase: 'Summer', label: 'Still', position: { x: 60 }, size: { width: 300 }, kind: 'ellipse' }]
const REFUSED = [{ op: 'updateShape', shape: 'Press', fromPhase: 'Summer', style: { fill: 'teal' }, label: 'Still' }]
const SAID = 'The kind, size, name and place of "Still" (press) count from p2 “Summer” on. Earlier phases keep the shape as it was'
const LATER = [{ from: 'p2', kind: 'ellipse', position: { x: 60, z: 0 }, label: 'Still', size: { width: 300 } }]

const fileOf = (): Promise<Buffer> => readFile(path.join(dir, 'ws', 'orchard.superglass.json'))
const press = async (): Promise<Record<string, unknown>> => (JSON.parse((await fileOf()).toString('utf8')) as { nodes: Record<string, Record<string, unknown>> }).nodes.press

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mcp-from-phase-'))
  running = await startServer({ dir: path.join(dir, 'ws'), port: 0, appDir: path.join(dir, 'no-app') })
  backend = new Backend({ server: running.url, env: {} })
  server = createMcpServer(backend, { launch: () => true, chat: CHAT_TOOLS, chatId: 'c41' })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  chat = new Client({ name: 'from-phase-chat', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), chat.connect(clientSide)])
})

afterAll(async () => {
  await chat.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

describe('a change from a phase on through apply_ops', () => {
  it('is said by a dry run, which writes nothing, and then written', async () => {
    const made = await call('create_diagram', { name: 'Orchard', ops: START })
    expect(made.refused, made.text).toBe(false)
    const [before, was] = [await fileOf(), await press()]
    const dry = await call('apply_ops', { id: 'orchard', ops: FROM_SUMMER, dryRun: true })
    expect(dry.refused, dry.text).toBe(false)
    expect(dry.text).toContain(SAID)
    expect((await fileOf()).equals(before)).toBe(true)
    expect((await call('apply_ops', { id: 'orchard', ops: FROM_SUMMER })).text).toContain(SAID)
    expect(await press()).toEqual({ ...was, later: LATER })
  })

  it('a field that counts in every phase is refused, and the file stays the same bytes', async () => {
    const before = await fileOf()
    const refused = await call('apply_ops', { id: 'orchard', ops: REFUSED })
    expect(refused.refused).toBe(true)
    expect(refused.text).toContain('"style" counts in every phase: send "style" in an operation without "fromPhase".')
    expect((await fileOf()).equals(before)).toBe(true)
  })

  it('get_catalogue names the field and what goes with it', async () => {
    expect((await call('get_catalogue', { operation: 'updateShape' })).text).toContain('fromPhase (a later phase, by id or name: the label, position, size and concept or kind sent here count from it on')
  })
})
