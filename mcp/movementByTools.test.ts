import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MOVEMENT_IS } from '../cli/vocabulary'
import { PIER, ROPE_MARCHES, ROPE_STANDS, ropeAnswer, roped, ropeRefusal } from '../src/api/testing/movementAtTheDoors'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * How the line of a connector moves through the MCP server, driven by the SDK's own client against a real
 * Superglass server on a throwaway workspace: the typed tools and `apply_ops` lay the word and take it off,
 * `get_diagram` says it, and a word that is none of the three is refused in the sentence of the operation.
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
async function pier(): Promise<any> {
  return (await (await backend.connect()).client.get('pier')).document
}

const outline = async (): Promise<string> => (await call('get_diagram', { id: 'pier' })).text
const tool = async (name: string): Promise<any> => (await client.listTools()).tools.find((one) => one.name === name)

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-movement-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  expect((await call('create_diagram', { name: 'Pier', ops: PIER })).isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('how the line of a connector moves, through the MCP server', () => {
  it('connect_shapes describes the field in 300 letters at the most and leaves its value to the operation', async () => {
    const style = (await tool('connect_shapes')).inputSchema.properties.connections.items.properties.style.properties
    expect(style.animate.description).toBe(`One of ${MOVEMENT_IS}.`)
    expect(style.animate.description.length).toBeLessThanOrEqual(300)
    expect(Object.keys(style.animate)).toEqual(['description'])
  })

  it('update_where names the field among those of a connector, and get_diagram says which field the word movement is', async () => {
    const set = (await tool('update_where')).inputSchema.properties.set.description as string
    expect(set.slice(set.indexOf('Connectors:'))).toContain('animate (how the lines move, as connect_shapes lays it)')
    expect((await tool('get_diagram')).description).toContain('movement is animate')
  })

  it('apply_ops lays march, answers as the operation answers, and get_diagram reads the line back', async () => {
    const laid = await call('apply_ops', { id: 'pier', ops: [roped('march')] })
    expect(laid.isError).toBeFalsy()
    expect(laid.text).toContain(ropeAnswer('march')[0])
    expect((await pier()).edges.rope.style.animate).toBe('march')
    expect(await outline()).toContain(ROPE_MARCHES)
  })

  it('update_where takes the word off every connector that its rule finds by still', async () => {
    expect((await call('update_where', { id: 'pier', connectors: {}, set: { style: { animate: 'still' } } })).isError).toBeFalsy()
    expect('animate' in (await pier()).edges.rope.style).toBe(false)
    expect(await outline()).toMatch(new RegExp(`${ROPE_STANDS.replace(/[()]/g, '\\$&')}$`, 'm'))
  })

  it('connect_shapes lays march on a new connector and get_diagram says it', async () => {
    const made = await call('connect_shapes', { id: 'pier', connections: [{ id: 'chain', from: 'buoy', to: 'post', style: { dash: 'dotted', animate: 'march' } }] })
    expect(made.isError).toBeFalsy()
    expect(await outline()).toContain('(chain, dotted, movement march)')
  })

  it('apply_ops, connect_shapes and update_where refuse the word in capitals in the sentence of the operation, and nothing changes', async () => {
    const before = JSON.stringify(await pier())
    const sentence = ropeRefusal('MARCH')
    const refused = [
      await call('apply_ops', { id: 'pier', ops: [roped('MARCH')] }),
      await call('connect_shapes', { id: 'pier', connections: [{ from: 'post', to: 'buoy', style: { animate: 'MARCH' } }] }),
      await call('update_where', { id: 'pier', connectors: {}, set: { style: { animate: 'MARCH' } } }),
    ]
    expect(refused.map((answer) => answer.isError)).toEqual([true, true, true])
    expect(refused[0].text).toContain(sentence)
    expect(refused[1].text).toContain(sentence)
    expect(refused[2].text).toContain(sentence.replace('"style.animate"', '"set.style.animate"'))
    expect(JSON.stringify(await pier())).toBe(before)
  })
})
