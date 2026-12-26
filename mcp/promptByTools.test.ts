import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PROMPT_WORD_IS } from '../cli/vocabulary'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * The prompt of one shape through the MCP server, driven by the SDK's own client against a real Superglass
 * server on a throwaway workspace: the typed tools lay the word `prompt` and the label follows, `apply_ops` lays
 * it and takes it off, what is no value is refused without being shown, and the catalogue names the word.
 * Every word is of a made-up orchard.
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

/** The label and the prompt of each of these shapes as the server holds the drawing; the text `no key` where its style holds no prompt. */
async function words(ids: string[]): Promise<unknown[]> {
  const orchard: any = (await (await backend.connect()).client.get('orchard')).document
  return ids.map((id) => [orchard.nodes[id].label, 'prompt' in orchard.nodes[id].style ? orchard.nodes[id].style.prompt : 'no key'])
}

const described = async (name: string): Promise<any> => (await client.listTools()).tools.find((one) => one.name === name)

/** A text that is no value, with the mark 27 (an escape) before it: neither may come back in an answer. */
const SENT = `${String.fromCodePoint(27)}[31msideways`

/** The most letters of an answer of get_catalogue about one operation. */
const ANSWER_MOST = 10_000

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-prompt-set-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const ops = [{ op: 'addShape', id: 'press', kind: 'box', label: 'Press' }, { op: 'addShape', id: 'ladder', kind: 'note', label: 'pick apples', style: { font: 'mono' } }]
  expect((await call('create_diagram', { name: 'Orchard', ops })).isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('the prompt of one shape through the MCP server', () => {
  it('add_shapes says what the word is, and update_where names it among the words of a style', async () => {
    const style = (await described('add_shapes')).inputSchema.properties.shapes.items.properties.style
    expect(style.description).toContain(`prompt (${PROMPT_WORD_IS})`)
    expect((await described('update_where')).inputSchema.properties.set.description).toContain('prompt (the sign that each first line begins with, as add_shapes lays it; null takes it off)')
  })

  it('add_shapes lays the word on a new shape and the sign before its label', async () => {
    const added = await call('add_shapes', { id: 'orchard', shapes: [{ id: 'basket', kind: 'note', label: 'count baskets', style: { font: 'mono', prompt: '>' } }] })
    expect(added.isError).toBeFalsy()
    expect(await words(['press', 'ladder', 'basket'])).toEqual([['Press', 'no key'], ['pick apples', 'no key'], ['> count baskets', '>']])
  })

  it('update_where lays the word on every shape that its rule finds, and each label follows', async () => {
    const laid = await call('update_where', { id: 'orchard', shapes: { kind: 'note' }, set: { style: { prompt: '$' } } })
    expect(laid.isError).toBeFalsy()
    expect(await words(['press', 'ladder', 'basket'])).toEqual([['Press', 'no key'], ['$ pick apples', '$'], ['$ count baskets', '$']])
  })

  it('apply_ops takes the word and its sign off by null, and refuses what is no value by the one sentence that shows nothing of it', async () => {
    const batch = (ops: unknown[]) => call('apply_ops', { id: 'orchard', ops })
    expect((await batch([{ op: 'updateShape', shape: 'ladder', style: { prompt: null } }])).isError).toBeFalsy()
    expect(await words(['ladder', 'basket'])).toEqual([['pick apples', 'no key'], ['$ count baskets', '$']])
    const refused = await batch([{ op: 'updateShape', shape: 'press', style: { prompt: SENT } }])
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"style.prompt" must be one line of 1 to 12 characters that the monospace font draws and not the word "none", "null" or "undefined" in small or capital letters, or null, which takes the prompt off.')
    expect(refused.text).not.toContain('sideways')
    expect(refused.text).not.toContain(String.fromCodePoint(27))
    expect(await words(['press'])).toEqual([['Press', 'no key']])
  })

  it('get_diagram says the word on the line of each shape that has one, and on no other', async () => {
    const lines = (await call('get_diagram', { id: 'orchard' })).text.split('\n')
    const said = (id: string): boolean => (lines.find((line) => line.trimStart().startsWith(`${id} "`)) ?? '').includes('prompt "$"')
    expect(['press', 'ladder', 'basket'].map(said)).toEqual([false, false, true])
  })

  it.each(['addShape', 'updateShape'])('get_catalogue about %s names the word with its clause in an answer of 10,000 letters at the most', async (operation) => {
    const answered = await call('get_catalogue', { operation })
    expect(answered.isError).toBeFalsy()
    expect(answered.text).toContain(`prompt (${PROMPT_WORD_IS})`)
    expect(answered.text.length).toBeLessThanOrEqual(ANSWER_MOST)
  })
})
