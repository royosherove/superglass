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
 * The state of a shape (`state`: a short word such as planned, built or tested), by the MCP server's tools: an
 * agent is told that the drawing tools take it, sets it and picks shapes by it. Driven by the SDK's own client
 * against a real Superglass server on a throwaway workspace.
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

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-state-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const made = await call('create_diagram', { name: 'Orders', ops: [{ op: 'addShape', label: 'Billing' }] })
  expect(made.isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('the state of a shape, by the MCP tools', () => {
  it('is named where add_shapes says what a shape takes and where update_where says its rule and its change', async () => {
    const { tools } = await client.listTools()
    const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]))
    const shape = (byName.add_shapes.inputSchema.properties as any).shapes.items.properties
    expect(shape.state.description).toMatch(/short word of your own, 24 characters at the most: "planned", "built", "tested", "open", "closed" or any other/)
    const where = byName.update_where.inputSchema.properties as any
    expect(where.shapes.properties.state.description).toBe('Shapes whose state is this word, or one of a list (case ignored): "planned", ["open", "closed"].')
    expect(where.set.description).toContain('state (a short word on where the shape stands; null takes it off)')
  })

  it('is set by add_shapes, picked and changed by update_where, and get_diagram says it on the line of the shape', async () => {
    const added = await call('add_shapes', { id: 'orders', shapes: [{ label: 'Orders in', state: 'planned' }, { label: 'Ledger', state: 'Planned' }, { label: 'Audit' }] })
    expect(added.isError).toBeFalsy()
    expect((await call('get_diagram', { id: 'orders' })).text).toMatch(/"Orders in" \[roundedBox\] at -?\d+,-?\d+, state "planned"/)
    const changed = await call('update_where', { id: 'orders', shapes: { state: ['planned'] }, set: { state: 'built' } })
    expect(changed.isError).toBeFalsy()
    expect(changed.text).toContain('2')
    const outline = (await call('get_diagram', { id: 'orders' })).text
    expect(outline.match(/state "built"/g)).toHaveLength(2)
    expect(outline).not.toContain('state "planned"')
    const off = await call('update_where', { id: 'orders', shapes: { label: 'Ledger' }, set: { state: null } })
    expect(off.isError).toBeFalsy()
    expect((await call('get_diagram', { id: 'orders' })).text.match(/state "built"/g)).toHaveLength(1)
    const refused = await call('add_shapes', { id: 'orders', shapes: [{ label: 'Scan', state: 'x'.repeat(25) }] })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"state" is too long (25 characters; the limit is 24).')
  })
})
