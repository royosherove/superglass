import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TITLE_AS_IS } from '../cli/vocabulary'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * The title of a zone on a tab, through the MCP server, driven by the SDK's own client against a real
 * Superglass server on a throwaway workspace: the typed tools lay the word `titleAs`, `apply_ops` lays it and
 * takes it off, what is no value is refused without being shown, and the catalogue names the word.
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

/** What the style of each of these shapes says of its title as the server holds the drawing: `no key` where it holds no such word. */
async function words(ids: string[]): Promise<string[]> {
  const orchard: any = (await (await backend.connect()).client.get('orchard')).document
  return ids.map((id) => orchard.nodes[id].style.titleAs ?? 'no key')
}

const described = async (name: string): Promise<any> => (await client.listTools()).tools.find((one) => one.name === name)

/** A text that is no value, with the mark 27 (an escape) before it: neither may come back in an answer. */
const SENT = `${String.fromCodePoint(27)}[31msideways`

/** The most letters of an answer of get_catalogue about one operation. */
const ANSWER_MOST = 10_000

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-zone-title-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const ops = [{ op: 'addShape', id: 'meadow', kind: 'zone', label: 'Meadow' }, { op: 'addShape', id: 'ladder', kind: 'cylinder', label: 'Ladder' }]
  expect((await call('create_diagram', { name: 'Orchard', ops })).isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('the title of a zone on a tab through the MCP server', () => {
  it('add_shapes says what the word is, and update_where names it among the words of a style', async () => {
    const style = (await described('add_shapes')).inputSchema.properties.shapes.items.properties.style
    expect(style.description).toContain(`titleAs: ${TITLE_AS_IS}`)
    expect((await described('update_where')).inputSchema.properties.set.description).toContain('titleAs (the title of a zone on a tab, as add_shapes lays it)')
  })

  it('add_shapes lays the word on a new zone', async () => {
    const added = await call('add_shapes', { id: 'orchard', shapes: [{ id: 'grove', kind: 'zone', label: 'Grove', style: { titleAs: 'tab' } }] })
    expect(added.isError).toBeFalsy()
    expect(await words(['meadow', 'ladder', 'grove'])).toEqual(['no key', 'no key', 'tab'])
  })

  it('update_where lays the word on every zone that its rule finds, and its answer gains no sentence about it', async () => {
    const laid = await call('update_where', { id: 'orchard', shapes: { kind: 'zone' }, set: { style: { titleAs: 'tab' } } })
    expect(laid.isError).toBeFalsy()
    expect(await words(['meadow', 'ladder', 'grove'])).toEqual(['tab', 'no key', 'tab'])
    expect(laid.text).not.toContain('"titleAs"')
  })

  it('get_diagram says title on a tab on the line of each shape that has the word, and on no other', async () => {
    const lines = (await call('get_diagram', { id: 'orchard' })).text.split('\n')
    const says = (id: string): boolean => (lines.find((line) => line.trimStart().startsWith(`${id} "`)) ?? '').includes('title on a tab')
    expect(['meadow', 'ladder', 'grove'].map(says)).toEqual([true, false, true])
  })

  it('apply_ops takes the tab off by corner and by null, and refuses what is no value by the one sentence that shows nothing of it', async () => {
    const batch = (ops: unknown[]) => call('apply_ops', { id: 'orchard', ops })
    expect((await batch([{ op: 'updateShape', shape: 'meadow', style: { titleAs: 'corner' } }, { op: 'updateShape', shape: 'grove', style: { titleAs: null } }])).isError).toBeFalsy()
    expect(await words(['meadow', 'ladder', 'grove'])).toEqual(['no key', 'no key', 'no key'])
    const refused = await batch([{ op: 'updateShape', shape: 'meadow', style: { titleAs: SENT } }])
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"style.titleAs" must be "tab", "corner" or null.')
    expect(refused.text).not.toContain('sideways')
    expect(refused.text).not.toContain(String.fromCodePoint(27))
    expect(await words(['meadow'])).toEqual(['no key'])
  })

  it.each(['addShape', 'updateShape'])('get_catalogue about %s names the word with its clause in an answer of 10,000 letters at the most', async (operation) => {
    const answered = await call('get_catalogue', { operation })
    expect(answered.isError).toBeFalsy()
    expect(answered.text).toContain(`titleAs: ${TITLE_AS_IS}`)
    expect(answered.text.length).toBeLessThanOrEqual(ANSWER_MOST)
  })
})
