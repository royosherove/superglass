import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CHAT_TOOLS, DENIED_TOOLS } from '../server/agent/harnesses'
import { AGENT_WAYS } from '../src/api/agentWays'
import type { AgentWayTable } from '../src/api/agentWays'
import { Backend } from './backend'
import { createMcpServer } from './server'

/*
 * The tools that the table of what an agent does in place of a command names (src/api/agentWays.ts), against
 * the tools this server lists: a named tool is one of them, and the row says truly whether the chat of the app
 * has it. The tools are listed and none is called, so no server of the app is started.
 */

const TABLE = 'src/api/agentWays.ts'

const notRegistered = (id: string, tool: string): string => `The row "${id}" of ${TABLE} names the tool "${tool}", which the MCP server does not have. Name one of its tools.`
const chatUntrue = (id: string, tool: string, has: boolean): string =>
  `The row "${id}" of ${TABLE} says that the chat of the app ${has ? 'does not have' : 'has'} the tool "${tool}". It ${has ? 'has' : 'does not have'} it: write chat: ${has}.`

/** Everything that is wrong between the tools a table names and the tools there are, one sentence each. */
function toolFaults(table: AgentWayTable, registered: readonly string[], chat: readonly string[], denied: readonly string[]): string[] {
  return Object.entries(table.ways).flatMap(([id, way]) => {
    if (!('tool' in way)) return []
    if (!registered.includes(way.tool)) return [notRegistered(id, way.tool)]
    const has = chat.includes(way.tool) && !denied.includes(way.tool)
    return way.chat === has ? [] : [chatUntrue(id, way.tool, has)]
  })
}

let dir: string
let backend: Backend
let server: McpServer
let client: Client
let registered: string[]

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-ways-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  registered = (await client.listTools()).tools.map((tool) => tool.name)
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('the tools that stand as the way of a command', () => {
  it('are tools of this server, and each row says truly whether the chat of the app has its tool', () => {
    expect(toolFaults(AGENT_WAYS, registered, CHAT_TOOLS, DENIED_TOOLS)).toEqual([])
  })
})

describe('the judgment, on made-up rows', () => {
  const made = (ways: AgentWayTable['ways']): AgentWayTable => ({ ways, owed: {}, families: [], unclassed: [] })
  const HAS = ['undo_change', 'export_diagram', 'list_diagrams']

  it('finds nothing wrong with a tool that is there, said as the chat has it, and reads no other kind of row', () => {
    expect(toolFaults(made({ 'edit.example': { tool: 'undo_change', chat: true }, 'edit.other': { op: 'updateShape' } }), HAS, ['undo_change'], [])).toEqual([])
  })

  it('names a tool that the server does not have', () => {
    expect(toolFaults(made({ 'edit.example': { tool: 'redo_change', chat: true } }), HAS, ['undo_change'], [])).toEqual([notRegistered('edit.example', 'redo_change')])
  })

  it('names a row that says the chat has a tool which it is denied or not given, and one that says it lacks a tool it has', () => {
    expect(toolFaults(made({ 'file.example': { tool: 'export_diagram', chat: true } }), HAS, ['undo_change', 'export_diagram'], ['export_diagram'])).toEqual([chatUntrue('file.example', 'export_diagram', false)])
    expect(toolFaults(made({ 'file.example': { tool: 'list_diagrams', chat: true } }), HAS, ['undo_change'], [])).toEqual([chatUntrue('file.example', 'list_diagrams', false)])
    expect(toolFaults(made({ 'edit.example': { tool: 'undo_change', chat: false } }), HAS, ['undo_change'], [])).toEqual([chatUntrue('edit.example', 'undo_change', true)])
  })
})
