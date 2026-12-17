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
 * A bar as a connector's end, through the MCP server, driven by the SDK's
 * own client against a real Superglass server on a throwaway workspace: the typed tool `connect_shapes` lists the
 * bar among the ends and takes it, `apply_ops` takes it and describes it, and `get_diagram` says an end that is
 * a bar by its name.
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
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-bar-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const ops = [{ op: 'addShape', label: 'Alpha' }, { op: 'addShape', label: 'Beta' }, { op: 'addShape', label: 'Gamma' }]
  expect((await call('create_diagram', { name: 'Ends', ops })).isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('a bar as an end, through the MCP server', () => {
  it('connect_shapes lists the bar among the ends of its schema, and says what it is', async () => {
    const tool = (await client.listTools()).tools.find((one) => one.name === 'connect_shapes')
    const style = (tool as { inputSchema: any }).inputSchema.properties.connections.items.properties.style.properties
    // Each end is one of the four words, or null (which says nothing on a new connector).
    for (const end of [style.arrowStart, style.arrowEnd]) {
      expect(end.anyOf).toContainEqual(expect.objectContaining({ enum: ['none', 'arrow', 'dot', 'bar'] }))
      expect(end.anyOf).toContainEqual({ type: 'null' })
    }
    expect(style.arrowEnd.description).toBe('"bar": a short line across the end, against the shape.')
  })

  it('connect_shapes draws a connector that ends in a bar, and get_diagram says so', async () => {
    const made = await call('connect_shapes', { id: 'ends', connections: [{ from: 'Alpha', to: 'Beta', label: 'holds', style: { arrowEnd: 'bar' } }, { from: 'Beta', to: 'Gamma', style: { arrowStart: 'bar', arrowEnd: 'bar' } }] })
    expect(made.isError).toBeFalsy()
    expect(made.text).toContain('1. added connector e1')
    const outline = (await call('get_diagram', { id: 'ends' })).text
    expect(outline).toContain('-> n2 "Beta" (e1 "holds", bar at its end)')
    expect(outline).toContain('-> n3 "Gamma" (e2, bar at both ends)')
    expect(outline).not.toContain('arrows both ways')
  })

  it('apply_ops gives an end a bar, describes it, and refuses a word that is no end in the operation’s sentence', async () => {
    const barred = await call('apply_ops', { id: 'ends', ops: [{ op: 'updateConnector', connector: 'e1', style: { arrowStart: 'bar', arrowEnd: 'arrow' } }] })
    expect(barred.isError).toBeFalsy()
    expect((await call('get_diagram', { id: 'ends' })).text).toContain('-> n2 "Beta" (e1 "holds", bar at its start)')
    const refused = await call('apply_ops', { id: 'ends', ops: [{ op: 'updateConnector', connector: 'e1', style: { arrowEnd: 'bars' } }] })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"style.arrowEnd" must be one of "none", "arrow", "dot", "bar", not "bars". Did you mean "bar"?')
    expect((await call('get_catalogue', { operation: 'updateConnector' })).text).toContain('arrowStart, arrowEnd: none|arrow|dot|bar (a short line across the end)')
  })
})
