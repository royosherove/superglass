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
 * Where a connector's label stands along its line, through the MCP server (`labelAlong`),
 * driven by the SDK's own client against a real Superglass server on a throwaway workspace: the typed tool
 * `connect_shapes` describes the field and takes it, `apply_ops` takes it on updateConnector, and both answer
 * with the place the operation reads back.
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

/** The connector as the server holds it. */
async function edge(id: string): Promise<{ label: string; labelAlong?: number }> {
  const stored = await (await backend.connect()).client.get('along')
  return (stored.document as any).edges[id]
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-along-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const ops = [{ op: 'addShape', label: 'Alpha' }, { op: 'addShape', label: 'Beta' }, { op: 'addShape', label: 'Gamma' }]
  expect((await call('create_diagram', { name: 'Along', ops })).isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('where a label stands along its line, through the MCP server', () => {
  it('connect_shapes describes the field', async () => {
    const tool = (await client.listTools()).tools.find((one) => one.name === 'connect_shapes')
    const fields = (tool as { inputSchema: any }).inputSchema.properties.connections.items.properties
    expect(fields.labelAlong).toEqual({ type: 'number', description: 'Where the label stands along the line: 0 is its start, 1 its end. Only to move it off something; left out, the app places it.' })
    expect(Object.keys(fields).slice(0, 4)).toEqual(['from', 'to', 'label', 'labelAlong'])
  })

  it('connect_shapes puts a label there and answers with the place; without the field it says nothing of it', async () => {
    const made = await call('connect_shapes', { id: 'along', connections: [{ from: 'Alpha', to: 'Beta', label: 'calls', labelAlong: 0.25 }, { from: 'Beta', to: 'Gamma', label: 'reads' }] })
    expect(made.isError).toBeFalsy()
    expect(made.text).toContain('1. added connector e1; its label stands 0.25 of the way along its line ("Alpha → Beta")')
    expect(made.text).toContain('2. added connector e2 ("Beta → Gamma")')
    expect((await edge('e1')).labelAlong).toBe(0.25)
    expect('labelAlong' in (await edge('e2'))).toBe(false)
  })

  it('connect_shapes refuses a place out of range, and one with no label, in the operation’s own sentences', async () => {
    const far = await call('connect_shapes', { id: 'along', connections: [{ from: 'Gamma', to: 'Alpha', label: 'asks', labelAlong: 1.4 }] })
    expect(far.isError).toBe(true)
    expect(far.text).toContain('"labelAlong" must be between 0 and 1, not 1.4.')
    const bare = await call('connect_shapes', { id: 'along', connections: [{ from: 'Gamma', to: 'Alpha', labelAlong: 0.4 }] })
    expect(bare.isError).toBe(true)
    expect(bare.text).toContain('"labelAlong" says where a connector\'s label stands along its line, and this connector has no label. Give "label" as well, or leave "labelAlong" out.')
  })

  it('apply_ops: updateConnector moves the label, a reverse says where it stands now, null gives the place back', async () => {
    const moved = await call('apply_ops', { id: 'along', ops: [{ op: 'updateConnector', connector: 'e2', labelAlong: 0.7 }] })
    expect(moved.text).toContain('1. updated connector e2; its label stands 0.7 of the way along its line')
    expect((await edge('e2')).labelAlong).toBe(0.7)
    const turned = await call('apply_ops', { id: 'along', ops: [{ op: 'updateConnector', connector: 'e2', reverse: true }] })
    expect(turned.text).toContain('1. updated connector e2; its label stands 0.3 of the way along its line')
    const back = await call('apply_ops', { id: 'along', ops: [{ op: 'updateConnector', connector: 'e2', labelAlong: null }] })
    expect(back.isError).toBeFalsy()
    expect(back.text).toContain('1. updated connector e2\n')
    expect('labelAlong' in (await edge('e2'))).toBe(false)
  })

  it('apply_ops: updateConnector refuses a place for a connector with no label, and puts none', async () => {
    expect((await call('connect_shapes', { id: 'along', connections: [{ from: 'Gamma', to: 'Alpha', id: 'bare' }] })).isError).toBeFalsy()
    const refused = await call('apply_ops', { id: 'along', ops: [{ op: 'updateConnector', connector: 'bare', labelAlong: 0.4 }] })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"labelAlong" says where a connector\'s label stands along its line, and bare has no label. Give "label" as well, or leave "labelAlong" out.')
    expect('labelAlong' in (await edge('bare'))).toBe(false)
  })

  it('apply_ops: a text of spaces is no text, and forgets the place as an emptied one does', async () => {
    expect((await call('connect_shapes', { id: 'along', connections: [{ from: 'Gamma', to: 'Beta', label: 'asks', labelAlong: 0.6, id: 'placed' }] })).isError).toBeFalsy()
    expect((await edge('placed')).labelAlong).toBe(0.6)
    const blanked = await call('apply_ops', { id: 'along', ops: [{ op: 'updateConnector', connector: 'placed', label: '   ' }] })
    expect(blanked.isError).toBeFalsy()
    expect('labelAlong' in (await edge('placed'))).toBe(false)
  })

  it('get_catalogue describes the field on connect and on updateConnector', async () => {
    expect((await call('get_catalogue', { operation: 'connect' })).text).toContain('from!, to!, label, labelAlong: 0..1 (where the label stands along the line: 0 its start, 1 its end; left out: where the router puts it)')
    expect((await call('get_catalogue', { operation: 'updateConnector' })).text).toContain('label, labelAlong: 0..1 (as in connect; null gives the label\'s place back to the router)')
  })
})
