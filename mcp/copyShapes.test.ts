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
 * copyShapes through the MCP server, driven by the SDK's own client against a real server of the app on a
 * throwaway workspace: `apply_ops` takes the operation as it takes every other, a dry run changes nothing, and
 * one `undo_change` takes a whole copy back.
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

const LINE = [
  { op: 'addShape', label: 'Ticket', concept: 'trigger' },
  { op: 'addShape', label: 'Build', concept: 'step' },
  { op: 'addShape', label: 'Lint', concept: 'step' },
  { op: 'connect', from: 'Ticket', to: 'Build' },
  { op: 'connect', from: 'Build', to: 'Lint' },
]

/** The outline of the drawing, without the number of its revision. */
const outline = async (): Promise<string> => (await call('get_diagram', { id: 'copies' })).text.replace(/revision \d+/, 'revision')
const revision = async (): Promise<string | undefined> => /revision \d+/.exec((await call('get_diagram', { id: 'copies' })).text)?.[0]

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mcp-copies-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'test-client', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  expect((await call('create_diagram', { name: 'Copies', ops: LINE })).isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('copyShapes through the MCP server', () => {
  it('a dry run answers the ids it would make and changes nothing, the revision neither', async () => {
    const before = await outline()
    const was = await revision()
    const tried = await call('apply_ops', { id: 'copies', ops: [{ op: 'copyShapes', shapes: ['Build', 'Lint'] }], dryRun: true })
    expect(tried.isError).toBeFalsy()
    expect(tried.text).toContain('Copied 2 shapes and 1 connector beside their originals in the diagram: the new shapes are n4, n5 and the new connector is e3')
    expect(await outline()).toBe(before)
    expect(await revision()).toBe(was)
  })

  it('the copy is made, its ids serve the same batch, and one undo_change takes the whole of it back with the layer the batch added', async () => {
    const before = await outline()
    const made = await call('apply_ops', {
      id: 'copies',
      ops: [
        { op: 'addLayer', name: 'Second line' },
        { op: 'copyShapes', shapes: ['Build', 'Lint'], layer: 'Second line' },
        { op: 'updateShape', shape: 'n4', label: 'Build again' },
      ],
    })
    expect(made.isError).toBeFalsy()
    expect(made.text).toContain('Copied 2 shapes and 1 connector onto layer "Second line" (l2), at the places of their originals: the new shapes are n4, n5 and the new connector is e3')
    const after = await outline()
    expect(after).toContain('"Build again"')
    expect(after).toContain('Second line')
    expect((await call('undo_change', { id: 'copies' })).isError).toBeFalsy()
    expect(await outline()).toBe(before)
  })

  it('get_catalogue says the fields of the operation', async () => {
    const said = (await call('get_catalogue', { operation: 'copyShapes' })).text
    expect(said).toContain('copyShapes: copy shapes with the connectors between them')
    for (const field of ['shapes!', 'into', 'layer', 'position {x, z}']) expect(said).toContain(field)
  })
})
