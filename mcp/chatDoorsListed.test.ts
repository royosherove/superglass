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
 * What the standing instructions of the chat name for a thing done only on an ask is an argument of the tool
 * that they name for it, as the server started for the chat lists that tool. Only the list is read: no tool
 * is called.
 */

type Tools = Awaited<ReturnType<Client['listTools']>>['tools']

let dir: string
let backend: Backend
let server: McpServer
let client: Client
let chat: Tools

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'chat-doors-listed-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true, chat: CHAT_TOOLS, chatId: 'c4' })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'chat-doors-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  chat = (await client.listTools()).tools
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

/** The one point of the standing instructions that begins so. */
const point = (begins: string): string => {
  const found = systemPrompt().split('\n').filter((line) => line.startsWith(begins))
  expect(found, begins).toHaveLength(1)
  return found[0]
}
/** The words that a text gives in double quotes: the names of arguments, of fields and of what one of them takes. */
const quoted = (text: string): string[] => [...text.matchAll(/"([A-Za-z]+)"/g)].map((found) => found[1])
/** What the chat's list says of one argument of a tool: nothing where the tool does not take it. */
const argumentOf = (tool: string, argument: string): Record<string, unknown> | undefined =>
  chat.find((one) => one.name === tool)?.inputSchema.properties?.[argument] as Record<string, unknown> | undefined

describe('what the standing instructions of the chat name for dark or light of the app', () => {
  it('is the argument theme of set_view, which the chat lists with the words dark and light', () => {
    expect(point('- setSettings changes the background of a drawing ').endsWith(' asked for it, set_view turns it ("theme").')).toBe(true)
    expect(CHAT_TOOLS).toContain('set_view')
    expect(argumentOf('set_view', 'theme')).toMatchObject({ enum: ['dark', 'light'] })
  })
})

describe('what the standing instructions of the chat name for a thing done only when asked', () => {
  const ASKED = '- Only when asked: '

  it('for set_view are window, flow and spotlight, each an argument of the tool as the chat lists it, and burst a word that flow takes', () => {
    expect(point(ASKED)).toContain('set_view opens a window of the app ("window"), sends a burst ("flow": "burst") and turns the spotlight ("spotlight")')
    expect(CHAT_TOOLS).toContain('set_view')
    for (const argument of ['window', 'flow', 'spotlight']) expect(argumentOf('set_view', argument), argument).toBeDefined()
    expect(argumentOf('set_view', 'flow')).toMatchObject({ enum: expect.arrayContaining(['burst']) })
  })

  it('for show_scenario is speed, an argument of the tool as the chat lists it', () => {
    expect(point(ASKED)).toContain('show_scenario sets the speed of a run ("speed")')
    expect(CHAT_TOOLS).toContain('show_scenario')
    expect(argumentOf('show_scenario', 'speed')).toBeDefined()
  })

  it('gives in double quotes those names, the field of the operation layout and the word of a style, and nothing else', () => {
    expect(quoted(point(ASKED))).toEqual(['window', 'flow', 'burst', 'spotlight', 'speed', 'connectorsOnly', 'picture'])
  })
})
