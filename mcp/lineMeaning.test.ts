import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * What a connector means, through the MCP server (`means`): `connect_shapes` describes the field and takes it,
 * and `update_where` describes it in the rule for connectors and in what "set" takes, and picks by it.
 */

let dir: string
let backend: Backend
let server: McpServer
let client: Client

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

async function call(name: string, args: Record<string, unknown> = {}): Promise<Answer & { text: string }> {
  const result = (await client.callTool({ name, arguments: args })) as Answer
  return { ...result, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

/** The connectors as the server holds them. */
async function edges(): Promise<Record<string, { means?: string; routing: string }>> {
  const stored = await (await backend.connect()).client.get('trust')
  return (stored.document as any).edges
}

/** What a tool says of its input. */
async function inputOf(name: string): Promise<any> {
  const tool = (await client.listTools()).tools.find((one) => one.name === name)
  return (tool as { inputSchema: any }).inputSchema.properties
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-means-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const ops = [{ op: 'addShape', label: 'Role A' }, { op: 'addShape', label: 'Account B' }, { op: 'addShape', label: 'Role C' }]
  expect((await call('create_diagram', { name: 'Trust', ops })).isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('what a connector means, through the MCP server', () => {
  it('connect_shapes describes the field, after the place of the label', async () => {
    const fields = (await inputOf('connect_shapes')).connections.items.properties
    expect(fields.means).toEqual({ type: 'string', description: 'What the connector says of its two shapes: "trusts". "from" trusts "to", so where B may assume A, draw it from A to B.' })
    expect(Object.keys(fields).slice(0, 5)).toEqual(['from', 'to', 'label', 'labelAlong', 'means'])
  })

  it('connect_shapes lays the word, and refuses another in the sentence of the operation', async () => {
    const made = await call('connect_shapes', { id: 'trust', connections: [{ from: 'Role A', to: 'Account B', label: 'may assume', means: 'trusts' }, { from: 'Role C', to: 'Account B' }] })
    expect(made.isError).toBeFalsy()
    expect((await edges()).e1.means).toBe('trusts')
    expect('means' in (await edges()).e2).toBe(false)
    const refused = await call('connect_shapes', { id: 'trust', connections: [{ from: 'Role C', to: 'Role A', means: 'Trusts' }] })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"means" must be one of "trusts", not "Trusts". Did you mean "trusts"?')
  })

  it('update_where describes the field in the rule for connectors and in what "set" takes', async () => {
    const input = await inputOf('update_where')
    const rule = input.connectors.properties
    expect(rule.means.description).toBe('What the connector says of its two shapes, such as "trusts": one word or a list, the connectors that say one of them.')
    expect(Object.keys(rule).slice(-3)).toEqual(['crossLayer', 'means', 'not'])
    expect(input.set.description).toContain('label, means (what the connector says of its two shapes, such as "trusts"; null takes it off), fromSide')
  })

  it('update_where picks the connectors that say the word, and its "set" takes the word off', async () => {
    const curved = await call('update_where', { id: 'trust', connectors: { means: 'trusts' }, set: { routing: 'curved' } })
    expect(curved.isError).toBeFalsy()
    expect(Object.values(await edges()).map((edge) => edge.routing)).toEqual(['curved', 'orthogonal'])
    expect((await call('update_where', { id: 'trust', connectors: { means: ['trusts'] }, set: { means: null } })).isError).toBeFalsy()
    expect('means' in (await edges()).e1).toBe(false)
  })
})
