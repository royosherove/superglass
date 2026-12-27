import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { BAND_TAKES_NO_FONT, FONT_NONE_IS, LABEL_FONT_MONO_IS } from '../cli/vocabulary'
import { BAND_IN_MONO, bandRefusal, CABLE_AS_USUAL, CABLE_IN_MONO, cabled, cableRefusal, FERRY } from '../src/api/testing/labelFontAtTheDoors'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * The font of the label of a connector through the MCP server, driven by the SDK's own client against a real
 * Superglass server on a throwaway workspace: the typed tools and `apply_ops` set the word and take it back,
 * `get_diagram` says it, and a wrong word and a band of a Sankey are refused in the sentence of the operation.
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

/** The drawing as the server holds it. */
async function ferry(): Promise<any> {
  return (await (await backend.connect()).client.get('ferry')).document
}

const outline = async (): Promise<string> => (await call('get_diagram', { id: 'ferry' })).text
const tool = async (name: string): Promise<any> => (await client.listTools()).tools.find((one) => one.name === name)

/** What update_where says of the word, among the words of the style of a connector. */
const FONT_BY_A_RULE = 'font (mono, or none or null for the usual font; a band of a Sankey keeps the font it had, but one that bears a font loses it at none or null)'
/** The most letters of one description of a tool. */
const DESCRIPTION_MOST = 4096

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-label-font-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  expect((await call('create_diagram', { name: 'Ferry', ops: FERRY })).isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('the font of the label of a connector, through the MCP server', () => {
  it('connect_shapes describes the field in 300 letters at the most and leaves its value to the operation', async () => {
    const style = (await tool('connect_shapes')).inputSchema.properties.connections.items.properties.style.properties
    expect(style.font.description).toBe(`"mono": ${LABEL_FONT_MONO_IS}. "none": ${FONT_NONE_IS}. A connector that says a value is a band: ${BAND_TAKES_NO_FONT}.`)
    expect(style.font.description.length).toBeLessThanOrEqual(300)
    expect(Object.keys(style.font)).toEqual(['description'])
  })

  it('update_where names the word among those of the style of a connector, in 160 letters at the most', async () => {
    const said: string = (await tool('update_where')).inputSchema.properties.set.description
    expect(said).toContain(`textPlate, ${FONT_BY_A_RULE}}, routing`)
    expect(FONT_BY_A_RULE.length).toBeLessThanOrEqual(160)
    expect(said.length).toBeLessThanOrEqual(DESCRIPTION_MOST)
  })

  it('apply_ops sets mono, and get_diagram reads the line back', async () => {
    expect((await call('apply_ops', { id: 'ferry', ops: [cabled('mono')] })).isError).toBeFalsy()
    expect((await ferry()).edges.cable.style.font).toBe('mono')
    expect(await outline()).toContain(CABLE_IN_MONO)
  })

  it('update_where takes the word back from every connector that its rule finds, and says how many bands it left', async () => {
    const back = await call('update_where', { id: 'ferry', connectors: {}, set: { style: { font: 'none' } } })
    expect(back.isError).toBeFalsy()
    expect(back.text).toContain('the font of 1 band was left as it was.')
    expect('font' in (await ferry()).edges.cable.style).toBe(false)
    expect(await outline()).toMatch(new RegExp(`${CABLE_AS_USUAL.replace(/[()]/g, '\\$&')}$`, 'm'))
  })

  it('connect_shapes lays mono on a new connector and get_diagram says it', async () => {
    const made = await call('connect_shapes', { id: 'ferry', connections: [{ id: 'horn', from: 'south', to: 'north', label: 'Horn', style: { font: 'mono' } }] })
    expect(made.isError).toBeFalsy()
    expect(await outline()).toContain('(horn "Horn", font mono)')
  })

  it('apply_ops, connect_shapes and update_where refuse the word in capitals in the sentence of the operation, and nothing changes', async () => {
    const before = JSON.stringify(await ferry())
    const sentence = cableRefusal('MONO')
    const refused = [
      await call('apply_ops', { id: 'ferry', ops: [cabled('MONO')] }),
      await call('connect_shapes', { id: 'ferry', connections: [{ from: 'north', to: 'south', style: { font: 'MONO' } }] }),
      await call('update_where', { id: 'ferry', connectors: {}, set: { style: { font: 'MONO' } } }),
    ]
    expect(refused.map((answer) => answer.isError)).toEqual([true, true, true])
    expect(refused[0].text).toContain(sentence)
    expect(refused[1].text).toContain(sentence)
    expect(refused[2].text).toContain(sentence.replace('"style.font"', '"set.style.font"'))
    expect(JSON.stringify(await ferry())).toBe(before)
  })

  it('apply_ops and connect_shapes refuse the word on a band of a Sankey in the sentence of the operation, and nothing changes', async () => {
    const before = JSON.stringify(await ferry())
    const refused = [
      await call('apply_ops', { id: 'ferry', ops: [BAND_IN_MONO] }),
      await call('connect_shapes', { id: 'ferry', connections: [{ from: 'Fares', to: 'Upkeep', value: 2, style: { font: 'mono' } }] }),
    ]
    expect(refused.map((answer) => answer.isError)).toEqual([true, true])
    for (const answer of refused) expect(answer.text).toContain(bandRefusal())
    expect(JSON.stringify(await ferry())).toBe(before)
  })
})
