import { readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { OPS, STATE_KEPT_AND_DRAWN } from '../cli/vocabulary'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * The state of a shape (`state`: a short word such as planned, built or tested), by the MCP server's tools: an
 * agent is told that the drawing tools take it and what the app does with it, sets it and picks shapes by it.
 * Driven by the SDK's own client against a real Superglass server on a throwaway workspace.
 */

/** What the app does with a state, typed once here: the tool, the help of the command and the pages end on it. */
const KEPT_AND_DRAWN =
  'kept in the file, read by rules and by show-only, said in the outline, and drawn as a small mark at the bottom left of the shape: on the stage and in a picture of it wherever the shape is not too small on the screen (zoomed far out the mark is left out), and in SVG and PDF; slides and the 3D model file do not carry it'

/** A page of docs/ as one line: where its lines break is not what it says. */
const page = (name: string): string => readFileSync(new URL(`../docs/${name}.md`, import.meta.url), 'utf8').replace(/\s+/g, ' ')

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
  it('leaves a shape with no state as it was: its line of the outline names none', async () => {
    const outline = (await call('get_diagram', { id: 'orders' })).text
    expect(outline).toContain('"Billing"')
    expect(outline).not.toContain('state "')
  })

  it('says wherever a shape is given a state that the app keeps it and where it draws its mark', async () => {
    const { tools } = await client.listTools()
    const shapes = tools.find((tool) => tool.name === 'add_shapes')!.inputSchema.properties as any
    const said: string = shapes.shapes.items.properties.state.description
    expect(said.slice(said.indexOf('or any other'))).toBe(`or any other; ${KEPT_AND_DRAWN}.`)
    expect(OPS.find((doc) => doc.op === 'addShape')!.signature).toContain(`or any other; ${KEPT_AND_DRAWN})`)
    for (const name of ['api', 'mcp']) expect(page(name), `docs/${name}.md`).toContain(KEPT_AND_DRAWN)
    expect(STATE_KEPT_AND_DRAWN).toBe(KEPT_AND_DRAWN)
  })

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

  it('counts the states in use in one line at the head of the outline, and get_diagram and docs/api.md say that line', async () => {
    expect((await call('get_diagram', { id: 'orders' })).text).toMatch(/^States: "built" 1$/m)
    const { tools } = await client.listTools()
    expect(tools.find((tool) => tool.name === 'get_diagram')!.description).toContain('where shapes have a state a line "States:" with how many shapes have each')
    expect(page('api')).toContain('`States:` on the line after that one, only where a shape has a `state`')
  })
})
