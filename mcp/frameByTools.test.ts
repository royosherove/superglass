import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { FRAME_IS } from '../cli/vocabulary'
import { type McpSession, mcpSession } from './testing/mcpSession'

/**
 * The corner brackets of a zone, through the MCP server, driven by the SDK's own client against a real
 * Superglass server on a throwaway workspace: the typed tools lay the word `frame`, `apply_ops` lays it and
 * takes it off, a dash laid alone takes it off, what is no value is refused without being shown, and the
 * catalogue names the word.
 */

let backend: McpSession['backend']
let client: McpSession['client']
let call: McpSession['call']
let close: McpSession['close']

/** What the style of each of these shapes says of its frame and its dash as the server holds the drawing: `no key` where it holds none. */
async function words(ids: string[]): Promise<string[]> {
  const vineyard: any = (await (await backend.connect()).client.get('vineyard')).document
  return ids.map((id) => `${vineyard.nodes[id].style.frame ?? 'no key'} / ${vineyard.nodes[id].style.dash ?? 'no key'}`)
}

const described = async (name: string): Promise<any> => (await client.listTools()).tools.find((one) => one.name === name)

/** A text that is no value, with the mark 27 (an escape) before it: neither may come back in an answer. */
const SENT = `${String.fromCodePoint(27)}[31msideways`

/** The most letters of an answer of get_catalogue about one operation. */
const ANSWER_MOST = 10_000

beforeAll(async () => {
  ;({ backend, client, call, close } = await mcpSession('arch3d-mcp-zone-frame-'))
  const ops = [{ op: 'addShape', id: 'slope', kind: 'zone', label: 'Slope' }, { op: 'addShape', id: 'cask', kind: 'cylinder', label: 'Cask' }]
  expect((await call('create_diagram', { name: 'Vineyard', ops })).isError).toBeFalsy()
})

afterAll(async () => {
  await close()
})

describe('the corner brackets of a zone through the MCP server', () => {
  it('add_shapes says what the word is, and update_where names it among the words of a style', async () => {
    const style = (await described('add_shapes')).inputSchema.properties.shapes.items.properties.style
    expect(style.description).toContain(`frame: ${FRAME_IS}`)
    expect((await described('update_where')).inputSchema.properties.set.description).toContain('dash, frame (corner brackets on a zone, as add_shapes lays them), textColor')
  })

  it('add_shapes lays the word on a new zone', async () => {
    const added = await call('add_shapes', { id: 'vineyard', shapes: [{ id: 'arbour', kind: 'zone', label: 'Arbour', style: { frame: 'brackets' } }] })
    expect(added.isError).toBeFalsy()
    expect(await words(['slope', 'cask', 'arbour'])).toEqual(['no key / no key', 'no key / no key', 'brackets / no key'])
  })

  it('update_where lays the word on every zone that its rule finds, and its answer gains no sentence about it', async () => {
    const laid = await call('update_where', { id: 'vineyard', shapes: { kind: 'zone' }, set: { style: { frame: 'brackets' } } })
    expect(laid.isError).toBeFalsy()
    expect(await words(['slope', 'cask', 'arbour'])).toEqual(['brackets / no key', 'no key / no key', 'brackets / no key'])
    expect(laid.text).not.toContain('"frame"')
  })

  it('get_diagram says corner brackets on the line of each shape that has them, and on no other', async () => {
    const lines = (await call('get_diagram', { id: 'vineyard' })).text.split('\n')
    const says = (id: string): boolean => (lines.find((line) => line.trimStart().startsWith(`${id} "`)) ?? '').includes('corner brackets')
    expect(['slope', 'cask', 'arbour'].map(says)).toEqual([true, false, true])
  })

  it('apply_ops takes the brackets off by a dash laid alone and by null, and refuses what is no value by the one sentence that shows nothing of it', async () => {
    const batch = (ops: unknown[]) => call('apply_ops', { id: 'vineyard', ops })
    expect((await batch([{ op: 'updateShape', shape: 'slope', style: { dash: 'dotted' } }, { op: 'updateShape', shape: 'arbour', style: { frame: null } }])).isError).toBeFalsy()
    expect(await words(['slope', 'cask', 'arbour'])).toEqual(['no key / dotted', 'no key / no key', 'no key / no key'])
    const refused = await batch([{ op: 'updateShape', shape: 'slope', style: { frame: SENT } }])
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"style.frame" must be "brackets", "whole" or null.')
    expect(refused.text).not.toContain('sideways')
    expect(refused.text).not.toContain(String.fromCodePoint(27))
    expect(await words(['slope'])).toEqual(['no key / dotted'])
  })

  it.each(['addShape', 'updateShape'])('get_catalogue about %s names the word with its clause in an answer of 10,000 letters at the most', async (operation) => {
    const answered = await call('get_catalogue', { operation })
    expect(answered.isError).toBeFalsy()
    expect(answered.text).toContain(`frame: ${FRAME_IS}`)
    expect(answered.text.length).toBeLessThanOrEqual(ANSWER_MOST)
  })
})
