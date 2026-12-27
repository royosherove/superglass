import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { RADIUS_IS } from '../cli/vocabulary'
import { type McpSession, mcpSession } from './testing/mcpSession'

/**
 * The corner radius of a shape through the MCP server, driven by the SDK's own client against a real Superglass
 * server on a throwaway workspace: the typed tools lay it, `apply_ops` lays it and takes it off, and
 * `get_diagram` says it.
 */

let backend: McpSession['backend']
let client: McpSession['client']
let call: McpSession['call']
let close: McpSession['close']

/** The drawing as the server holds it. */
async function orchard(): Promise<any> {
  return (await (await backend.connect()).client.get('orchard')).document
}

const outline = async (): Promise<string> => (await call('get_diagram', { id: 'orchard' })).text

const described = async (name: string): Promise<any> => (await client.listTools()).tools.find((one) => one.name === name)

beforeAll(async () => {
  ;({ backend, client, call, close } = await mcpSession('arch3d-mcp-radius-'))
  const ops = [{ op: 'addShape', id: 'press', kind: 'box', label: 'Press' }, { op: 'addShape', id: 'pond', kind: 'ellipse', label: 'Pond' }]
  expect((await call('create_diagram', { name: 'Orchard', ops })).isError).toBeFalsy()
})

afterAll(async () => {
  await close()
})

describe('a corner radius through the MCP server', () => {
  it('add_shapes says what the word is, and get_diagram which field the words of its line have', async () => {
    const style = (await described('add_shapes')).inputSchema.properties.shapes.items.properties.style
    expect(style.description).toContain(`radius: ${RADIUS_IS}`)
    expect((await described('get_diagram')).description).toContain('corner radius is radius')
  })

  it('add_shapes lays a radius and get_diagram says it', async () => {
    const added = await call('add_shapes', { id: 'orchard', shapes: [{ id: 'crate', kind: 'box', label: 'Crate', style: { radius: 12 } }] })
    expect(added.isError).toBeFalsy()
    expect((await orchard()).nodes.crate.style.radius).toBe(12)
    expect(await outline()).toMatch(/^\s*crate "Crate" .*, corner radius 12$/m)
  })

  it('update_where lays one radius on every shape that its rule finds and says which draw none', async () => {
    const laid = await call('update_where', { id: 'orchard', shapes: {}, set: { style: { radius: 8 } } })
    expect(laid.isError).toBeFalsy()
    expect(Object.values((await orchard()).nodes).map((node: any) => node.style.radius)).toEqual([8, 8, 8])
    expect(laid.text).toContain('1 other shape keeps the word and draws no corner radius.')
  })

  it('apply_ops lays a radius, takes it off by null and by 0, and refuses a number past the most', async () => {
    const batch = (ops: unknown[]) => call('apply_ops', { id: 'orchard', ops })
    expect((await batch([{ op: 'updateShape', shape: 'press', style: { radius: 50_000 } }])).isError).toBeFalsy()
    expect((await orchard()).nodes.press.style.radius).toBe(50_000)
    expect((await batch([{ op: 'updateShape', shape: 'press', style: { radius: null } }, { op: 'updateShape', shape: 'pond', style: { radius: 0 } }])).isError).toBeFalsy()
    const now = await orchard()
    expect(['radius' in now.nodes.press.style, 'radius' in now.nodes.pond.style]).toEqual([false, false])
    expect(await outline()).not.toMatch(/(press "Press"|pond "Pond").*corner radius/)
    const refused = await batch([{ op: 'updateShape', shape: 'press', style: { radius: 50_001 } }])
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"style.radius" must be between 0 and 50000, not 50001.')
  })
})
