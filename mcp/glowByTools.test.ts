import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { GLOW_IS } from '../cli/vocabulary'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * The glow of a shape and of a connector through the MCP server, driven by the SDK's own client against a real
 * Superglass server on a throwaway workspace: the typed tools lay it, `apply_ops` lays it and takes it off, and
 * `get_diagram` says it.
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

/** The drawing as the server holds it. */
async function street(): Promise<any> {
  return (await (await backend.connect()).client.get('street')).document
}

const outline = async (): Promise<string> => (await call('get_diagram', { id: 'street' })).text

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-glow-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const ops = [{ op: 'addShape', id: 'lamp', label: 'Lamp' }, { op: 'addShape', id: 'post', label: 'Post' }]
  expect((await call('create_diagram', { name: 'Street', ops })).isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('a glow through the MCP server', () => {
  it('connect_shapes describes the field as a number or null', async () => {
    const tool = (await client.listTools()).tools.find((one) => one.name === 'connect_shapes')
    const style = (tool as { inputSchema: any }).inputSchema.properties.connections.items.properties.style.properties
    expect(style.glow.description).toBe(`A number ${GLOW_IS}.`)
    expect(JSON.stringify(style.glow)).toContain('"number"')
    expect(JSON.stringify(style.glow)).toContain('"null"')
  })

  it('add_shapes lays a glow and get_diagram says it', async () => {
    const added = await call('add_shapes', { id: 'street', shapes: [{ id: 'sign', label: 'Sign', style: { glow: 0.8 } }] })
    expect(added.isError).toBeFalsy()
    expect((await street()).nodes.sign.style.glow).toBe(0.8)
    expect(await outline()).toMatch(/^\s*sign "Sign" .*, glow 0\.8$/m)
  })

  it('connect_shapes lays a glow and get_diagram says it', async () => {
    const made = await call('connect_shapes', { id: 'street', connections: [{ id: 'wire', from: 'lamp', to: 'post', style: { glow: 0.3 } }] })
    expect(made.isError).toBeFalsy()
    expect((await street()).edges.wire.style.glow).toBe(0.3)
    expect(await outline()).toContain('-> post "Post" (wire, glow 0.3)')
  })

  it('update_where lays one glow on every shape and on every connector that its rule finds', async () => {
    expect((await call('update_where', { id: 'street', shapes: {}, set: { style: { glow: 0.5 } } })).isError).toBeFalsy()
    expect((await call('update_where', { id: 'street', connectors: {}, set: { style: { glow: 0.6 } } })).isError).toBeFalsy()
    const now = await street()
    expect(Object.values(now.nodes).map((node: any) => node.style.glow)).toEqual([0.5, 0.5, 0.5])
    expect(now.edges.wire.style.glow).toBe(0.6)
  })

  it('apply_ops lays a glow, takes it off by null and by 0, and refuses a number out of bounds', async () => {
    const batch = (ops: unknown[]) => call('apply_ops', { id: 'street', ops })
    expect((await batch([{ op: 'updateShape', shape: 'lamp', style: { glow: 1 } }])).isError).toBeFalsy()
    expect((await street()).nodes.lamp.style.glow).toBe(1)
    expect((await batch([{ op: 'updateShape', shape: 'lamp', style: { glow: null } }, { op: 'updateConnector', connector: 'wire', style: { glow: 0 } }])).isError).toBeFalsy()
    const now = await street()
    expect(['glow' in now.nodes.lamp.style, 'glow' in now.edges.wire.style]).toEqual([false, false])
    expect(await outline()).not.toMatch(/lamp "Lamp".*glow|wire, glow/)
    const refused = await batch([{ op: 'updateShape', shape: 'lamp', style: { glow: 1.01 } }])
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"style.glow" must be between 0 and 1, not 1.01.')
  })
})
