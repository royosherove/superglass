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
 * The MCP server says where a connector goes in and comes out, and unwraps a shape,
 * driven by the SDK's own client against a real Superglass server on a throwaway workspace: no tool is
 * added; `apply_ops` takes the two fields and unwrapShape and answers the operations' own sentences, and the
 * typed tool `connect_shapes` describes the two fields and takes them.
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
  { op: 'addShape', label: 'Review', concept: 'reviewer' },
  { op: 'connect', from: 'Ticket', to: 'Build' },
  { op: 'connect', from: 'Build', to: 'Lint' },
  { op: 'connect', from: 'Lint', to: 'Review' },
]

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-inside-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  expect((await call('create_diagram', { name: 'Doors', ops: LINE })).isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('where a connector goes in and comes out, through the MCP server', () => {
  it('apply_ops: the wrap, the two fields, the letting go and the unwrap answer the operations’ own sentences', async () => {
    const wrapped = await call('apply_ops', { id: 'doors', ops: [{ op: 'wrapShapes', shapes: ['Build', 'Lint'], concept: 'ci-pipeline', label: 'CI pipeline' }] })
    expect(wrapped.isError).toBeFalsy()
    expect(wrapped.text).toContain('1. Wrapped 2 shapes in "CI pipeline" (n5): they are its diagram inside, "Inside CI pipeline" (g1). 2 connectors now end at it, and each still leads to the shape it led to')

    const moved = await call('apply_ops', { id: 'doors', ops: [{ op: 'updateConnector', connector: 'e1', toInside: 'Lint' }] })
    expect(moved.text).toContain('1. Updated e1 ("Ticket" to "CI pipeline"); it now goes in at "Lint"')

    // What an agent reads: the outline names the shape inside after the end it belongs to.
    const outline = (await call('get_diagram', { id: 'doors' })).text
    expect(outline).toContain('-> n5 "CI pipeline" (goes in at "Lint") (e1)')
    expect(outline).toContain('(comes out of "Lint") -> n4 "Review" (e3)')

    const refused = await call('apply_ops', { id: 'doors', ops: [{ op: 'connect', from: 'Review', to: 'CI pipeline', toInside: 'Lnt' }] })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('No shape "Lnt" inside "CI pipeline". Inside it: "Build", "Lint".')

    const off = await call('apply_ops', { id: 'doors', ops: [{ op: 'linkSubDiagram', shape: 'CI pipeline', to: null }] })
    expect(off.text).toContain('1. unlinked n5; 2 connectors no longer say where they go in or come out')
    expect((await call('undo_change', { id: 'doors' })).isError).toBeFalsy()

    const unwrapped = await call('apply_ops', { id: 'doors', ops: [{ op: 'unwrapShape', shape: 'CI pipeline' }] })
    expect(unwrapped.isError).toBeFalsy()
    expect(unwrapped.text).toContain('1. Unwrapped “CI pipeline” (n5): 2 shapes are back on “Doors”')
    const after = JSON.parse((await call('get_diagram', { id: 'doors', format: 'json' })).content[1].text ?? '{}')
    expect(Object.keys(after.nodes).sort()).toEqual(['n1', 'n2', 'n3', 'n4'])
    expect(after.diagrams).toBeUndefined()
    expect(after.edges.e1.target.nodeId).toBe('n3')
    expect(after.edges.e1.target.inside).toBeUndefined()
  })

  it('apply_ops: moveInto puts shapes into the diagram inside a shape, and undo_change brings them back', async () => {
    const shapes = async (): Promise<string[]> => Object.keys(JSON.parse((await call('get_diagram', { id: 'doors', format: 'json' })).content[1].text ?? '{}').nodes).sort()
    const before = await shapes()
    const moved = await call('apply_ops', { id: 'doors', ops: [{ op: 'moveInto', shapes: ['Lint'], into: 'Build' }] })
    expect(moved.isError).toBeFalsy()
    expect(moved.text).toMatch(/1\. Made a diagram inside "Build" \(n2\) and moved "Lint" \(n3\) into it\. The diagram is "Inside Build" \(g\d+\)\. .*1 connector \(e2\) between them was removed/)
    expect(await shapes()).toEqual(before.filter((id) => id !== 'n3'))
    expect((await call('undo_change', { id: 'doors' })).isError).toBeFalsy()
    expect(await shapes()).toEqual(before)
    const refused = await call('apply_ops', { id: 'doors', ops: [{ op: 'moveInto', shapes: ['Lint'], into: 'Lint' }] })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"into" is "Lint" (n3), which is among "shapes" too: a shape does not go inside itself.')
    expect((await call('get_catalogue', { operation: 'moveInto' })).text).toContain('moveInto: move shapes into the diagram inside another shape')
  })

  it('connect_shapes describes the two fields and takes them', async () => {
    const { tools } = await client.listTools()
    const connect = tools.find((tool) => tool.name === 'connect_shapes')
    const connections = (connect?.inputSchema.properties ?? {}).connections as { items: { properties: Record<string, { description?: string }> } }
    const fields = connections.items.properties
    expect(fields.fromInside.description).toContain('the shape of that diagram the connector comes out of, by id or label')
    expect(fields.toInside.description).toContain('the shape of that diagram the connector goes in at, by id or label')
    // No tool was added for it: the vocabulary of apply_ops names the new operation.
    expect(tools.map((tool) => tool.name)).not.toContain('unwrap_shape')
    expect((await call('get_catalogue', { operation: 'unwrapShape' })).text).toContain('unwrapShape: unwrap a shape, the reverse of wrapShapes')

    expect((await call('apply_ops', { id: 'doors', ops: [{ op: 'wrapShapes', shapes: ['Build', 'Lint'], concept: 'ci-pipeline', label: 'Checks' }, { op: 'addShape', label: 'Hook', concept: 'trigger' }] })).isError).toBeFalsy()
    const connected = await call('connect_shapes', { id: 'doors', connections: [{ from: 'Hook', to: 'Checks', toInside: 'Lint' }] })
    expect(connected.isError).toBeFalsy()
    expect(connected.text).toMatch(/1\. Connected "Hook" to "Checks" \(e\d+\); it goes in at "Lint"/)
    const refused = await call('connect_shapes', { id: 'doors', connections: [{ from: 'Hook', to: 'Review', toInside: 'Lint' }] })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"Review" has no diagram inside, so "toInside" names nothing.')
  })
})
