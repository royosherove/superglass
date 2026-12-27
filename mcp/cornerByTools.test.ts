import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CORNER_IS } from '../cli/vocabulary'
import { type McpSession, mcpSession } from './testing/mcpSession'

/**
 * Cut corners through the MCP server, driven by the SDK's own client against a real Superglass server on a
 * throwaway workspace: the typed tools lay the word `corner`, `apply_ops` lays it and takes it off, and what is
 * no value is refused without being shown.
 */

let backend: McpSession['backend']
let client: McpSession['client']
let call: McpSession['call']
let close: McpSession['close']

/** The drawing as the server holds it. */
async function weavery(): Promise<any> {
  return (await (await backend.connect()).client.get('weavery')).document
}

const described = async (name: string): Promise<any> => (await client.listTools()).tools.find((one) => one.name === name)

/** A text that is no value, with a mark that colours a terminal before it: neither may come back in an answer. */
const SENT = `${String.fromCodePoint(0x1b)}[31mzigzag`

beforeAll(async () => {
  ;({ backend, client, call, close } = await mcpSession('arch3d-mcp-corner-'))
  const ops = [{ op: 'addShape', id: 'loom', kind: 'box', label: 'Loom', style: { radius: 16 } }, { op: 'addShape', id: 'spool', kind: 'ellipse', label: 'Spool' }]
  expect((await call('create_diagram', { name: 'Weavery', ops })).isError).toBeFalsy()
})

afterAll(async () => {
  await close()
})

describe('cut corners through the MCP server', () => {
  it('add_shapes says what the word is, and update_where names it among the words of a style', async () => {
    const style = (await described('add_shapes')).inputSchema.properties.shapes.items.properties.style
    expect(style.description).toContain(`corner: ${CORNER_IS}`)
    expect((await described('update_where')).inputSchema.properties.set.description).toContain('corner (cut corners, as add_shapes lays them)')
  })

  it('add_shapes lays the word beside a radius', async () => {
    const added = await call('add_shapes', { id: 'weavery', shapes: [{ id: 'bench', kind: 'box', label: 'Bench', style: { corner: 'cut', radius: 12 } }] })
    expect(added.isError).toBeFalsy()
    const bench = (await weavery()).nodes.bench.style
    expect([bench.corner, bench.radius]).toEqual(['cut', 12])
  })

  it('update_where lays the word on every shape that its rule finds and says which draw no cut corner', async () => {
    const laid = await call('update_where', { id: 'weavery', shapes: {}, set: { style: { corner: 'cut' } } })
    expect(laid.isError).toBeFalsy()
    expect(Object.values((await weavery()).nodes).map((node: any) => node.style.corner)).toEqual(['cut', 'cut', 'cut'])
    expect(laid.text).toContain('1 other shape keeps the word and draws no cut corner.')
  })

  it('apply_ops takes the word off by round and by null, and refuses what is no value by the one sentence that shows nothing of it', async () => {
    const batch = (ops: unknown[]) => call('apply_ops', { id: 'weavery', ops })
    expect((await batch([{ op: 'updateShape', shape: 'loom', style: { corner: 'round' } }, { op: 'updateShape', shape: 'spool', style: { corner: null } }])).isError).toBeFalsy()
    const now = await weavery()
    expect(['corner' in now.nodes.loom.style, 'corner' in now.nodes.spool.style, now.nodes.bench.style.corner]).toEqual([false, false, 'cut'])
    const refused = await batch([{ op: 'updateShape', shape: 'loom', style: { corner: SENT } }])
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"style.corner" must be "cut", "round" or null.')
    expect(refused.text).not.toContain('zigzag')
    expect(refused.text).not.toContain(String.fromCodePoint(0x1b))
    expect('corner' in (await weavery()).nodes.loom.style).toBe(false)
  })
})
