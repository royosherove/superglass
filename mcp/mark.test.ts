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
 * The mark of what leaves a shape (`mark`: a colour, an icon, a form), by the MCP server's tools: an agent is
 * told that the drawing tools take it, and sets it by them. Driven by the SDK's own client against a real
 * Superglass server on a throwaway workspace.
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
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-mark-'))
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

describe('the mark of what leaves a shape, by the MCP tools', () => {
  it('is named where add_shapes and update_where say what a shape takes, with its three parts', async () => {
    const { tools } = await client.listTools()
    const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]))
    const shape = (byName.add_shapes.inputSchema.properties as any).shapes.items.properties
    expect(shape.mark.description).toMatch(/color.*glyph.*form \(dot, diamond, triangle\)/)
    expect(byName.add_shapes.description).toContain('"mark"')
    expect((byName.update_where.inputSchema.properties as any).set.description).toMatch(/mark \(\{ color, glyph, form \}.*null takes the mark away\)/)
  })

  it('is set by add_shapes and changed by update_where, and get_diagram says it on the shape’s line', async () => {
    const added = await call('add_shapes', { id: 'orders', shapes: [{ label: 'Orders in', mark: { color: '#cc79a7', glyph: 'rocket', form: 'diamond' } }] })
    expect(added.isError).toBeFalsy()
    expect((await call('get_diagram', { id: 'orders' })).text).toContain('"Orders in" [roundedBox] at 220,0, marks what leaves it (#cc79a7, icon rocket, form diamond)')
    const changed = await call('update_where', { id: 'orders', shapes: { label: 'Orders in' }, set: { mark: { form: 'triangle' } } })
    expect(changed.isError).toBeFalsy()
    expect((await call('get_diagram', { id: 'orders' })).text).toContain('marks what leaves it (#cc79a7, icon rocket, form triangle)')
    const refused = await call('add_shapes', { id: 'orders', shapes: [{ label: 'Ledger', mark: { form: 'star' } }] })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"mark.form" must be one of "dot", "diamond", "triangle", not "star".')
  })
})
