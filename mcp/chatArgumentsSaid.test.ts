import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { systemPrompt } from '../server/agent/context'
import { CHAT_TOOLS } from '../server/agent/harnesses'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * The arguments that the standing instructions of the chat name for a tool are arguments that the tool takes,
 * as the server started for the chat lists it; and what undo_change says of the way forward, as an agent outside
 * and the chat each list it. Only lists are read: no tool is called.
 */

type Tools = Awaited<ReturnType<Client['listTools']>>['tools']

let dir: string
let backend: Backend
const servers: McpServer[] = []
const clients: Client[] = []
let outside: Tools
let chat: Tools

async function listed(options: { chat?: readonly string[]; chatId?: string } = {}): Promise<Tools> {
  const server = createMcpServer(backend, { launch: () => true, ...options })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'chat-arguments-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  servers.push(server)
  clients.push(client)
  return (await client.listTools()).tools
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'chat-arguments-said-'))
  backend = new Backend({ dir, port: 0, env: {} })
  outside = await listed()
  chat = await listed({ chat: CHAT_TOOLS, chatId: 'c7' })
})

afterAll(async () => {
  for (const client of clients) await client.close()
  for (const server of servers) await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

/** The one point of the standing instructions that begins so. */
const point = (begins: string): string => {
  const found = systemPrompt().split('\n').filter((line) => line.startsWith(begins))
  expect(found, begins).toHaveLength(1)
  return found[0]
}
/** The words that a text gives in double quotes before a mark that is no colon's value: the names of arguments. */
const quoted = (text: string): string[] => [...text.matchAll(/"([A-Za-z]+)"/g)].map((found) => found[1])
const argumentsOf = (tool: string): string[] => Object.keys(chat.find((one) => one.name === tool)?.inputSchema.properties ?? {})

describe('the arguments that the standing instructions of the chat name', () => {
  it('for set_view are six, each an argument of the tool as the chat lists it', () => {
    const named = quoted(point('- set_view does more, '))
    expect(named).toEqual(['orbit', 'projection', 'pose', 'phase', 'drawing', 'record'])
    expect(CHAT_TOOLS).toContain('set_view')
    expect(argumentsOf('set_view')).toEqual(expect.arrayContaining(named))
  })

  it('for create_diagram are two, each an argument of the tool as the chat lists it', () => {
    const named = quoted(point('- Only when the message asks, create_diagram '))
    expect(named).toEqual(['example', 'copyOf'])
    expect(CHAT_TOOLS).toContain('create_diagram')
    expect(argumentsOf('create_diagram')).toEqual(expect.arrayContaining(named))
  })

  it('for get_catalogue list the icon sets and give the fields of an operation', () => {
    expect(point('- updateLayer moves a layer ')).toContain('get_catalogue with "packs" lists the sets')
    expect(CHAT_TOOLS).toContain('get_catalogue')
    expect(argumentsOf('get_catalogue')).toEqual(expect.arrayContaining(['packs', 'operation']))
    expect(chat.find((one) => one.name === 'get_catalogue')!.inputSchema.properties!.packs).toMatchObject({ description: expect.stringContaining('its icon sets') })
  })

  it('the take and the other diagram each go alone, as the tool says of them', () => {
    const says = (argument: string): string => (chat.find((one) => one.name === 'set_view')!.inputSchema.properties![argument] as { description: string }).description
    expect(says('drawing')).toContain('Alone: give no other argument with it.')
    expect(says('record')).toContain('is refused for a take that the person began: that one is theirs to discard.')
  })
})

describe('undo_change', () => {
  const NO_WAY_FORWARD = 'There is no redo: nothing brings an undone change forward again.'
  const says = (tools: Tools): string => tools.find((tool) => tool.name === 'undo_change')?.description ?? ''

  it('says once that nothing brings an undone change forward again, to an agent outside and to the chat', () => {
    for (const tools of [outside, chat]) {
      expect(says(tools).split(NO_WAY_FORWARD)).toHaveLength(2)
      expect(says(tools).endsWith(`Use it when a layout or a batch made the picture worse. ${NO_WAY_FORWARD}`)).toBe(true)
    }
  })
})
