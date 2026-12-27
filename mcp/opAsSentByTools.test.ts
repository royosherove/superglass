import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { MAX_OPS, OP_NAMES } from '../src/api'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * The operations of `apply_ops` and of `create_diagram` reach the server with every key that they were sent with:
 * a key that no operation has is refused by the server in its own sentence, whatever the key is called, and the
 * list of the tools states an operation as it did.
 */

let dir: string
let running: RunningServer
let backend: Backend
let server: McpServer
let client: Client

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

async function call(name: string, args: Record<string, unknown>): Promise<{ refused: boolean; text: string }> {
  const answer = (await client.callTool({ name, arguments: args })) as Answer
  return { refused: answer.isError === true, text: answer.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

/** An operation as a text on the wire gives it: a key named as the chain of a record is its own key. */
const written = (json: string): unknown => JSON.parse(json)
const workspace = (): string => path.join(dir, 'ws')
const kiln = (): Promise<Buffer> => readFile(path.join(workspace(), 'kiln.superglass.json'))
const NAMES = OP_NAMES.map((name) => `"${name}"`).join('|')
const REFUSED_BY_THE_TOOL = 'MCP error -32602: Input validation error: Invalid arguments for tool'

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mcp-op-as-sent-'))
  running = await startServer({ dir: workspace(), port: 0, appDir: path.join(dir, 'no-app') })
  backend = new Backend({ server: running.url, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'op-as-sent', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const made = await call('create_diagram', { name: 'Kiln', ops: [{ op: 'setSankey', links: [{ from: 'Clay pit', to: 'Kiln', value: 14 }] }] })
  expect(made.refused, made.text).toBe(false)
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

describe('an operation reaches the server with every key that it was sent with', () => {
  it.each([
    ['beside a bend', '{"op":"updateConnector","connector":"e1","bow":5,"__proto__":{"bow":9}}'],
    ['alone, with a bend inside it', '{"op":"updateConnector","connector":"e1","__proto__":{"bow":9}}'],
    ['with a number', '{"op":"updateConnector","connector":"e1","label":"fired","__proto__":3}'],
  ])('apply_ops: a key called __proto__ %s is refused as a field that the operation has not, and the file stays the same bytes', async (_name, json) => {
    const before = await kiln()
    const answer = await call('apply_ops', { id: 'kiln', ops: [written(json)] })
    expect(answer.refused).toBe(true)
    expect(answer.text).toContain('ops[0] (updateConnector): unknown field "__proto__". Fields here: "connector", ')
    expect((await kiln()).equals(before)).toBe(true)
  })

  it('create_diagram: the same key in an operation is refused, and no drawing is made', async () => {
    const answer = await call('create_diagram', { name: 'Second', ops: [written('{"op":"addShape","label":"Pit","__proto__":{"label":"Quarry"}}')] })
    expect(answer.refused).toBe(true)
    expect(answer.text).toContain('ops[0] (addShape): unknown field "__proto__". Fields here: ')
    expect((await readdir(workspace())).filter((name) => name.endsWith('.superglass.json'))).toEqual(['kiln.superglass.json'])
  })

  it.each(['constructor', 'prototype', 'toString'])('apply_ops: a key called %s beside a bend is refused as it was', async (key) => {
    const before = await kiln()
    const answer = await call('apply_ops', { id: 'kiln', ops: [written(`{"op":"updateConnector","connector":"e1","bow":5,"${key}":1}`)] })
    expect(answer.refused).toBe(true)
    expect(answer.text).toContain(`ops[0] (updateConnector): unknown field "${key}". Fields here: "connector", `)
    expect((await kiln()).equals(before)).toBe(true)
  })

  it('an operation made in memory whose prototype holds a bend: the bend is not read', async () => {
    const inherits = Object.assign(Object.create({ bow: 9 }) as object, { op: 'updateConnector', connector: 'e1', label: 'fired' })
    const answer = await call('apply_ops', { id: 'kiln', ops: [inherits] })
    expect(answer.refused, answer.text).toBe(false)
    expect((await kiln()).toString('utf8')).not.toContain('"bow"')
    expect(({} as Record<string, unknown>).bow).toBeUndefined()
    expect(Object.keys(Object.prototype)).toEqual([])
  })

  it('a good bend beside nothing else is laid', async () => {
    const answer = await call('apply_ops', { id: 'kiln', ops: [{ op: 'updateConnector', connector: 'e1', bow: 6 }] })
    expect(answer.refused, answer.text).toBe(false)
    expect((await kiln()).toString('utf8')).toContain('"bow": 6')
  })
})

describe('what the tools say of ops as it was', () => {
  it('the list of the tools states an operation of ops in the same letters, for both tools', async () => {
    const { tools } = await client.listTools()
    const stated = JSON.stringify({
      type: 'object',
      properties: { op: { type: 'string', enum: [...OP_NAMES], description: 'Which operation; the other fields depend on it (get_catalogue with "operation" gives them).' } },
      required: ['op'],
      additionalProperties: {},
    })
    for (const name of ['apply_ops', 'create_diagram']) {
      const fields = (tools.find((tool) => tool.name === name)?.inputSchema.properties ?? {}) as Record<string, { items?: unknown }>
      expect(JSON.stringify(fields.ops?.items), name).toBe(stated)
    }
  })

  it.each([
    ['a name that is no operation', [{ op: 'bake' }], `Invalid option: expected one of ${NAMES} at ops[0].op`],
    ['an entry that is no record', [7], 'Invalid input: expected object, received number at ops[0]'],
    ['an empty list', [], 'Too small: expected array to have >=1 items at ops'],
    ['more entries than a batch takes', Array.from({ length: MAX_OPS + 1 }, () => ({ op: 'addShape' })), 'Too big: expected array to have <=10000 items at ops'],
  ])('%s is refused by the tool in the sentence that it had', async (_name, ops, sentence) => {
    const answer = await call('apply_ops', { id: 'kiln', ops })
    expect(answer.refused).toBe(true)
    expect(answer.text).toBe(`${REFUSED_BY_THE_TOOL} apply_ops: ${sentence}`)
  })
})
