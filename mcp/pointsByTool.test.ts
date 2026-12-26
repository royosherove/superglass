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
 * The start point and the end point of a shape (`startPoint`, `endPoint`), by the MCP server's tools: add_shapes
 * hands both on to addShape, update_where sets and takes them off, and get_diagram says the word back. Driven by
 * the SDK's own client against a real Superglass server on a throwaway workspace.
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

const lineOf = async (label: string): Promise<string> => (await call('get_diagram', { id: 'ferry' })).text.split('\n').find((line) => line.includes(`"${label}"`)) ?? 'no line'

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-points-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const made = await call('create_diagram', { name: 'Ferry', ops: [{ op: 'addShape', label: 'Ramp' }, { op: 'addShape', kind: 'note', label: 'Timetable' }] })
  expect(made.isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('the two points of a shape, by the MCP tools', () => {
  it('are named with what null does where update_where says its change', async () => {
    const { tools } = await client.listTools()
    const set = (tools.find((tool) => tool.name === 'update_where')!.inputSchema.properties as Record<string, { description: string }>).set.description
    expect(set).toContain('accountId (the id of an account zone, as text in quotes; null takes it off), startPoint and endPoint (true: a run starts, or ends, at the shape; false: none does, whatever the drawing reads; null takes the word off; a text or a note is left), factory (')
  })

  it('add_shapes hands both words on, and get_diagram says them on the line of the shape', async () => {
    const added = await call('add_shapes', { id: 'ferry', shapes: [{ label: 'Gangway', startPoint: true, endPoint: false }] })
    expect(added.isError).toBeFalsy()
    expect(await lineOf('Gangway')).toMatch(/, start point, no end point$/)
  })

  it('update_where sets a word on every shape that takes one, counts the note that is left, and takes the word off by null', async () => {
    const set = await call('update_where', { id: 'ferry', shapes: {}, set: { endPoint: true } })
    expect(set.isError).toBeFalsy()
    expect(set.text).toContain('"set.endPoint" is not for a text or a note: "Timetable"')
    expect([await lineOf('Ramp'), await lineOf('Gangway')].map((line) => line.endsWith(', end point'))).toEqual([true, true])
    expect(await lineOf('Timetable')).not.toContain('point')
    const off = await call('update_where', { id: 'ferry', shapes: {}, set: { startPoint: null, endPoint: null } })
    expect(off.isError).toBeFalsy()
    expect(`${await lineOf('Ramp')}${await lineOf('Gangway')}`).not.toContain('point')
  })

  it('a note that add_shapes names with a word, and a value that is neither true nor false, are refused in one sentence', async () => {
    const note = await call('add_shapes', { id: 'ferry', shapes: [{ kind: 'note', label: 'Fares', startPoint: true }] })
    expect(note.isError).toBe(true)
    expect(note.text).toContain('"startPoint" is not for a text or a note, and "Fares"')
    const word = await call('apply_ops', { id: 'ferry', ops: [{ op: 'updateShape', shape: 'Ramp', endPoint: 'yes' }] })
    expect(word.isError).toBe(true)
    expect(word.text).toContain('"endPoint" must be true or false, or null to take the word off, not "yes".')
  })
})
