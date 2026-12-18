import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ACCOUNT_ID_IS, OPS } from '../cli/vocabulary'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * The account id of an account zone (`accountId`), by the MCP server's tools: an agent is told which shapes take
 * it, sets it on twelve zones in one batch, reads it in the outline and takes it off. Driven by the SDK's own
 * client against a real Superglass server on a throwaway workspace.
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

const ZONES = Array.from({ length: 12 }, (_, at) => `Account ${at + 1}`)
/** The id of the account of the zone `at`: ten digits and its number. */
const idOf = (at: number): string => `1234567890${String(at).padStart(2, '0')}`

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-account-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const made = await call('create_diagram', { name: 'Accounts', ops: ZONES.map((label) => ({ op: 'addShape', kind: 'zone', label })) })
  expect(made.isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('the account id of an account zone, by the MCP tools', () => {
  it('leaves a drawing with no id as it was: its outline names none', async () => {
    expect((await call('get_diagram', { id: 'accounts' })).text).not.toContain('account id')
  })

  it('is named where add_shapes says what a shape takes, where update_where says its change and in the help of the three operations', async () => {
    const { tools } = await client.listTools()
    const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]))
    const shape = (byName.add_shapes.inputSchema.properties as any).shapes.items.properties
    expect(shape.accountId.description).toBe(`For an account zone: ${ACCOUNT_ID_IS}.`)
    expect(ACCOUNT_ID_IS).toContain('as text in quotes ("123456789012", 40 characters at the most)')
    expect(ACCOUNT_ID_IS).toContain('refused on a shape whose concept is not cloud-account or aws-account')
    expect((byName.update_where.inputSchema.properties as any).set.description).toContain('accountId (the id of an account zone, as text in quotes; null takes it off)')
    const help = Object.fromEntries(OPS.map((doc) => [doc.op, doc]))
    expect(help.addShape.signature).toContain(`accountId (for an account zone: ${ACCOUNT_ID_IS})`)
    expect(help.updateShape.signature).toContain('accountId (as in addShape; null takes it off)')
    for (const op of ['addShape', 'updateShape']) expect(help[op].fields).toContain('accountId')
    expect(help.updateWhere.signature).toMatch(/set! \(shapes: [^;]*\bstate, accountId, layer\b/)
  })

  it('twelve plain zones become account zones with their ids in one batch, and get_diagram says each id on the line of its zone', async () => {
    const set = await call('apply_ops', { id: 'accounts', ops: ZONES.map((shape, at) => ({ op: 'updateShape', shape, concept: 'aws-account', accountId: idOf(at + 1) })) })
    expect(set.isError).toBeFalsy()
    const outline = (await call('get_diagram', { id: 'accounts' })).text
    expect(outline.match(/account id "/g)).toHaveLength(12)
    for (const [at, label] of ZONES.entries()) expect(outline).toMatch(new RegExp(`"${label}" \\[aws-account[^\\n]*, account id "${idOf(at + 1)}"`))
  })

  it('is set by add_shapes, changed and taken off by update_where', async () => {
    const added = await call('add_shapes', { id: 'accounts', shapes: [{ concept: 'cloud-account', label: 'Sandbox', accountId: 'my-project-42' }] })
    expect(added.isError).toBeFalsy()
    expect((await call('get_diagram', { id: 'accounts' })).text).toContain('account id "my-project-42"')
    const changed = await call('update_where', { id: 'accounts', shapes: { label: 'Sandbox' }, set: { accountId: 'my-project-43' } })
    expect(changed.isError).toBeFalsy()
    expect((await call('get_diagram', { id: 'accounts' })).text).toContain('account id "my-project-43"')
    const off = await call('update_where', { id: 'accounts', shapes: { concept: 'aws-account' }, set: { accountId: null } })
    expect(off.isError).toBeFalsy()
    expect((await call('get_diagram', { id: 'accounts' })).text.match(/account id "/g)).toHaveLength(1)
  })

  it('is refused on a shape that is no account zone, in a sentence that says how the shape becomes one', async () => {
    const refused = await call('add_shapes', { id: 'accounts', shapes: [{ label: 'API', accountId: 'acct-prod-01' }] })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"accountId" is the id of an account zone: give "concept": "cloud-account" or "aws-account" with it, or leave "accountId" out.')
    const number = await call('apply_ops', { id: 'accounts', ops: [{ op: 'updateShape', shape: 'Sandbox', accountId: 1234 }] })
    expect(number.isError).toBe(true)
    expect(number.text).toContain('"accountId" must be text in quotes, as in "123456789012": a number loses a zero at its start.')
  })

  it('add_shapes takes null as no id, as addShape does, and tells a number what the operation tells it', async () => {
    const none = await call('add_shapes', { id: 'accounts', shapes: [{ concept: 'cloud-account', label: 'Staging', accountId: null }] })
    expect(none.isError).toBeFalsy()
    const outline = (await call('get_diagram', { id: 'accounts' })).text
    expect(outline.split('\n').filter((line) => line.includes('"Staging"'))).toHaveLength(1)
    expect(outline.split('\n').find((line) => line.includes('"Staging"'))).not.toContain('account id')
    const number = await call('add_shapes', { id: 'accounts', shapes: [{ concept: 'cloud-account', label: 'Numbered', accountId: 1234 }] })
    expect(number.isError).toBe(true)
    expect(number.text).toContain('"accountId" must be text in quotes, as in "123456789012": a number loses a zero at its start.')
    expect((await call('get_diagram', { id: 'accounts' })).text).not.toContain('"Numbered"')
  })
})
