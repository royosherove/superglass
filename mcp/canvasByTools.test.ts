import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CANVAS_GRADIENT_IS } from '../cli/vocabulary'
import { canvasGradientSays } from '../src/look/words'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * A gradient of the canvas through the MCP server, driven by the SDK's own client against a real Superglass
 * server on a throwaway workspace: `apply_ops` sends `setSettings` with the two colours and the direction, turns
 * the gradient and takes it off, and `get_catalogue` says the three words.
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

/** Sends one `setSettings` to the drawing through `apply_ops`. */
const settings = (fields: object): Promise<Answer & { text: string }> => call('apply_ops', { id: 'harbour', ops: [{ op: 'setSettings', ...fields }] })

/** The settings of the drawing as the server holds them. */
async function held(): Promise<any> {
  return (await (await backend.connect()).client.get('harbour')).document.settings
}

const runWords = (kept: any): unknown[] => [kept.backgroundFrom, kept.backgroundTo, kept.backgroundDirection]

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'canvas-by-tools-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'canvas-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const ops = [{ op: 'setSettings', background: '#e8eef4' }, { op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' }]
  expect((await call('create_diagram', { name: 'Harbour', ops })).isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('a gradient of the canvas through the MCP server', () => {
  it('apply_ops lays the two colours and says the canvas colour that the app wrote', async () => {
    const laid = await settings({ backgroundFrom: '#12355b', backgroundTo: '#f4a261' })
    expect(laid.isError).toBeFalsy()
    const kept = await held()
    expect(runWords(kept)).toEqual(['#12355b', '#f4a261', undefined])
    // The tool says each operation on a line of its own, without the full stop of the sentence.
    expect(laid.text).toContain(canvasGradientSays.laid(kept.background).slice(0, -1))
  })

  it('apply_ops turns it by the direction alone', async () => {
    expect((await settings({ backgroundDirection: 'up' })).isError).toBeFalsy()
    expect(runWords(await held())).toEqual(['#12355b', '#f4a261', 'up'])
  })

  it('apply_ops refuses a colour that is none in a fixed sentence, and the drawing stays', async () => {
    const before = await held()
    const refused = await settings({ backgroundFrom: '#12355b', backgroundTo: 'sunset' })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain(canvasGradientSays.noColour)
    expect(refused.text).not.toContain('sunset')
    expect(await held()).toEqual(before)
  })

  it('apply_ops takes it off by null, and the canvas has its first colour again', async () => {
    expect((await settings({ backgroundTo: null })).isError).toBeFalsy()
    const kept = await held()
    expect(runWords(kept)).toEqual([undefined, undefined, undefined])
    expect(kept.background).toBe('#12355b')
  })

  it('under the look Neon apply_ops waits in the words of the command of a person', async () => {
    expect((await settings({ palette: 'neon' })).isError).toBeFalsy()
    const before = await held()
    const refused = await settings({ backgroundFrom: '#12355b', backgroundTo: '#f4a261' })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain(canvasGradientSays.waits('neon'))
    expect(await held()).toEqual(before)
  })

  it('get_catalogue says the three words of setSettings', async () => {
    expect((await call('get_catalogue', { operation: 'setSettings' })).text).toContain(CANVAS_GRADIENT_IS)
  })
})

describe('the background of one diagram inside a shape through the MCP server', () => {
  const inside = async () => (await (await backend.connect()).client.get('harbour')).document.diagrams?.g1.background

  it('apply_ops gives it, says that a look covers it, and null takes it off', async () => {
    expect((await call('apply_ops', { id: 'harbour', ops: [{ op: 'createSubDiagram', shape: 'crane', name: 'Inside' }, { op: 'setSettings', palette: 'dark' }] })).isError).toBeFalsy()
    const given = await settings({ diagram: 'g1', background: '#14202e' })
    expect([given.isError ?? false, await inside()]).toEqual([false, '#14202e'])
    expect(given.text).toContain('The background of sub-diagram "Inside" (g1) is now #14202e. It is kept and not seen: the look Dark colours the whole drawing')
    expect([(await settings({ diagram: 'g1', background: null })).isError ?? false, await inside()]).toEqual([false, undefined])
  })

  it('get_catalogue says that setSettings takes "diagram" beside the background', async () => {
    expect((await call('get_catalogue', { operation: 'setSettings' })).text).toContain('with "diagram" and no other setting')
  })
})
