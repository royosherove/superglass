import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ZONE_STRENGTHS_ARE, ZONE_TITLE_SHARE_IS } from '../cli/vocabulary'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * The strengths of the floor and of the frame of a zone, through the MCP server, driven by the SDK's own client
 * against a real Superglass server on a throwaway workspace: the typed tools lay the words `fillOpacity` and
 * `strokeOpacity`, `apply_ops` lays them and takes them off, what is no number from 0 to 1 is refused without
 * being shown, `get_diagram` says them, and the catalogue names the words.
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

/** What the style of each of these shapes says under a word as the server holds the drawing: `no key` where it holds no such word. */
async function words(word: string, ids: string[]): Promise<unknown[]> {
  const orchard: any = (await (await backend.connect()).client.get('orchard')).document
  return ids.map((id) => orchard.nodes[id].style[word] ?? 'no key')
}

const described = async (name: string): Promise<any> => (await client.listTools()).tools.find((one) => one.name === name)

/** A text that is no value, with the mark 27 (an escape) before it: neither may come back in an answer. */
const SENT = `${String.fromCodePoint(27)}[31msideways`

/** The most letters of an answer of get_catalogue about one operation. */
const ANSWER_MOST = 10_000

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-zone-strengths-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const ops = [{ op: 'addShape', id: 'meadow', kind: 'zone', label: 'Meadow' }, { op: 'addShape', id: 'ladder', kind: 'cylinder', label: 'Ladder', position: { x: 0, z: 700 } }]
  expect((await call('create_diagram', { name: 'Orchard', ops })).isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('the strengths of a zone through the MCP server', () => {
  it('add_shapes says what the words are, and update_where names them among the words of a style', async () => {
    const style = (await described('add_shapes')).inputSchema.properties.shapes.items.properties.style
    expect(style.description).toContain(`fillOpacity, strokeOpacity: ${ZONE_STRENGTHS_ARE}`)
    expect(style.description).toContain(`labelOpacity: ${ZONE_TITLE_SHARE_IS}`)
    expect((await described('update_where')).inputSchema.properties.set.description).toContain('fillOpacity, strokeOpacity, labelOpacity (how strong the floor, the frame and the title of a zone are drawn, as add_shapes lays them: name zones alone)')
  })

  it('add_shapes lays the words on a new zone', async () => {
    const added = await call('add_shapes', { id: 'orchard', shapes: [{ id: 'grove', kind: 'zone', label: 'Grove', position: { x: 900, z: 0 }, style: { fillOpacity: 0.6, strokeOpacity: 0.3 } }] })
    expect(added.isError).toBeFalsy()
    expect(await words('fillOpacity', ['meadow', 'ladder', 'grove'])).toEqual(['no key', 'no key', 0.6])
    expect(await words('strokeOpacity', ['meadow', 'ladder', 'grove'])).toEqual(['no key', 'no key', 0.3])
  })

  it('update_where lays a word on every zone that its rule finds, and is refused whole where its rule finds another shape', async () => {
    const laid = await call('update_where', { id: 'orchard', shapes: { kind: 'zone' }, set: { style: { strokeOpacity: 0 } } })
    expect(laid.isError).toBeFalsy()
    expect(await words('strokeOpacity', ['meadow', 'ladder', 'grove'])).toEqual([0, 'no key', 0])
    const refused = await call('update_where', { id: 'orchard', shapes: {}, set: { style: { strokeOpacity: 0.5 } } })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"set.style.strokeOpacity" is for a zone (a shape of kind "zone"): it says how strong the frame of a zone is drawn, and would draw nothing on another shape.')
    expect(await words('strokeOpacity', ['meadow', 'ladder', 'grove'])).toEqual([0, 'no key', 0])
  })

  it('get_diagram says the strengths on the line of each zone that has them, and on no other', async () => {
    const lines = (await call('get_diagram', { id: 'orchard' })).text.split('\n')
    const line = (id: string): string => lines.find((one) => one.trimStart().startsWith(`${id} "`)) ?? ''
    expect(line('grove')).toContain('floor opacity 0.6, frame opacity 0')
    expect(line('meadow')).toContain('frame opacity 0')
    expect(line('meadow')).not.toContain('floor opacity')
    expect(line('ladder')).not.toMatch(/floor opacity|frame opacity/)
  })

  it('apply_ops takes the words off by null, and refuses what is no number by a sentence that shows nothing of what was sent', async () => {
    const batch = (ops: unknown[]) => call('apply_ops', { id: 'orchard', ops })
    expect((await batch([{ op: 'updateShape', shape: 'grove', style: { fillOpacity: null, strokeOpacity: null } }])).isError).toBeFalsy()
    expect(await words('fillOpacity', ['grove'])).toEqual(['no key'])
    expect(await words('strokeOpacity', ['meadow', 'grove'])).toEqual([0, 'no key'])
    const refused = await batch([{ op: 'updateShape', shape: 'meadow', style: { fillOpacity: SENT } }])
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"style.fillOpacity" must be a number from 0 to 1, or null to take it off.')
    expect(refused.text).not.toContain('sideways')
    expect(refused.text).not.toContain(String.fromCodePoint(27))
    expect(await words('fillOpacity', ['meadow'])).toEqual(['no key'])
  })

  it('the share of the title is laid by add_shapes, update_where and apply_ops, get_diagram says it, and null takes it off', async () => {
    const batch = (ops: unknown[]) => call('apply_ops', { id: 'orchard', ops })
    expect((await call('add_shapes', { id: 'orchard', shapes: [{ id: 'hedge', kind: 'zone', label: 'Hedge', position: { x: 1800, z: 0 }, style: { labelOpacity: 0 } }] })).isError).toBeFalsy()
    expect((await call('update_where', { id: 'orchard', shapes: { labelMatches: '^Grove$' }, set: { style: { labelOpacity: 1 } } })).isError).toBeFalsy()
    expect((await batch([{ op: 'updateShape', shape: 'meadow', style: { labelOpacity: 0.4 } }])).isError).toBeFalsy()
    expect(await words('labelOpacity', ['hedge', 'grove', 'meadow', 'ladder'])).toEqual([0, 1, 0.4, 'no key'])
    const lines = (await call('get_diagram', { id: 'orchard' })).text.split('\n')
    expect(lines.find((one) => one.trimStart().startsWith('meadow "'))).toContain('title opacity 0.4')
    const refused = await batch([{ op: 'updateShape', shape: 'ladder', style: { labelOpacity: 0.4 } }, { op: 'updateShape', shape: 'meadow', style: { labelOpacity: SENT } }])
    expect(refused.isError).toBe(true)
    expect(refused.text).not.toContain('sideways')
    expect(await words('labelOpacity', ['meadow', 'ladder'])).toEqual([0.4, 'no key'])
    expect((await batch([{ op: 'updateWhere', shapes: {}, set: { style: { labelOpacity: null } } }])).isError).toBeFalsy()
    expect(await words('labelOpacity', ['hedge', 'grove', 'meadow'])).toEqual(['no key', 'no key', 'no key'])
  })

  it.each(['addShape', 'updateShape'])('get_catalogue about %s names the words with their clause in an answer of 10,000 letters at the most', async (operation) => {
    const answered = await call('get_catalogue', { operation })
    expect(answered.isError).toBeFalsy()
    expect(answered.text).toContain(`fillOpacity, strokeOpacity: ${ZONE_STRENGTHS_ARE}`)
    expect(answered.text).toContain(`labelOpacity: ${ZONE_TITLE_SHARE_IS}`)
    expect(answered.text.length).toBeLessThanOrEqual(ANSWER_MOST)
  })
})
