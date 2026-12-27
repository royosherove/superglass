import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CHAT_TOOLS } from '../server/agent/harnesses'
import { answeringPage } from '../server/testing/answeringPage'
import type { AnsweringPage } from '../server/testing/answeringPage'
import { refusedBecause, WINDOW_WORDS } from '../src/api/view'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * A window of the app by the tool set_view: two arguments that go alone send the one action `open` and the
 * answer ends with what the page said. The tools of the app's own chat send it under their chat, which the
 * server holds to a turn that the person typed (./windowTypedTool.test.ts).
 */

type Answer = { isError: boolean; text: string }

let dir: string
let backend: Backend
let chatBackend: Backend
let base: string
let page: AnsweringPage
const servers: McpServer[] = []
const clients: Client[] = []
let outside: Client
let chat: Client

async function connected(to: Backend, options: { chat?: readonly string[]; chatId?: string } = {}): Promise<Client> {
  const server = createMcpServer(to, { launch: () => true, ...options })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'window-by-tool-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  servers.push(server)
  clients.push(client)
  return client
}

async function asked(client: Client, args: Record<string, unknown>): Promise<Answer> {
  const result = (await client.callTool({ name: 'set_view', arguments: { id: 'bakery', ...args } })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
  return { isError: result.isError === true, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

/** One call of the tool of an agent outside, with what the page was relayed for it; the page answers `did`. */
async function through(args: Record<string, unknown>, did: string): Promise<{ actions: unknown[]; answer: Answer }> {
  const [answer, taken] = await Promise.all([asked(outside, args), page.takes(() => [did])])
  return { actions: taken.actions, answer }
}

const descriptionOf = async (client: Client): Promise<string> => (await client.listTools()).tools.find((tool) => tool.name === 'set_view')?.description ?? ''

/** An argument as the list of tools describes it: the words that it takes, the forms that it may have, or its kind. */
type Listed = { type?: string; enum?: unknown[]; anyOf?: Listed[] }

/** One value for each kind of argument that has no list of words. */
const OF_KIND: Record<string, unknown> = { string: 'bakery', boolean: true, array: ['Oven'], object: {} }

/** A value that the tool lets through for an argument: the first of its words, else one of its kind. */
const valueOf = (listed: Listed): unknown => listed.enum?.[0] ?? (listed.anyOf ? valueOf(listed.anyOf[0]) : OF_KIND[listed.type ?? ''])

const OPENED = 'done; the window “Settings” is open on the page of the person.'
const SENTENCE = ' For "show me the shortcuts" or "open the tutorials", "window" opens a window of the app on the person\'s page, and "windowAt" says where in it ("packs" in Settings).'

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'window-by-tool-'))
  backend = new Backend({ dir: path.join(dir, 'outside'), port: 0, env: {} })
  chatBackend = new Backend({ dir: path.join(dir, 'chat'), port: 0, env: {} })
  outside = await connected(backend)
  chat = await connected(chatBackend, { chat: CHAT_TOOLS, chatId: 'c7' })
  base = (await backend.connect()).client.url
  await outside.callTool({ name: 'create_diagram', arguments: { name: 'Bakery', ops: [{ op: 'addShape', concept: 'service', label: 'Oven' }] } })
  page = await answeringPage(base, 'bakery')
})

afterAll(async () => {
  page.close()
  for (const client of clients) await client.close()
  for (const server of servers) await server.close()
  await backend.close()
  await chatBackend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('set_view with "window", for an agent outside', () => {
  it('sends the one action with the place, and the answer ends with what the page said', async () => {
    const { actions, answer } = await through({ window: 'settings', windowAt: 'packs' }, OPENED)
    expect(actions).toEqual([{ type: 'open', what: 'settings', at: 'packs' }])
    expect(answer.isError).toBe(false)
    expect(answer.text.startsWith('Asked for the window "settings".\n')).toBe(true)
    expect(answer.text).toContain(`\nWhat became of it: ${OPENED}\n`)
  })

  it.each(WINDOW_WORDS)('sends "%s" as it is, with no place', async (window) => {
    const { actions, answer } = await through({ window }, 'done')
    expect(actions).toEqual([{ type: 'open', what: window }])
    expect(answer.isError).toBe(false)
  })

  it('answers what the page refused as the error of the tool, in the sentence of the page', async () => {
    const why = refusedBecause('This belongs to the AI factory interface')
    const { answer } = await through({ window: 'roadmap' }, why)
    expect(answer).toEqual({ isError: true, text: expect.stringContaining('This belongs to the AI factory interface') })
  })

  it('answers a page that does not know the action as one that did not understand, never as done', async () => {
    const { answer } = await through({ window: 'shortcuts' }, 'not understood')
    expect(answer.text).toContain('not understood')
    expect(answer.text).not.toContain('done')
  })

  it.each([
    { mode: '3d' }, { viewpoint: 'top' }, { frame: 'all' }, { layers: ['Main'] }, { keepZoom: true }, { saved: 'Overview' }, { pose: {} }, { zoom: 'in' }, { pan: 'left' }, { orbit: 'left' },
    { projection: 'perspective' }, { phase: 'next' }, { flow: 'play' }, { flowOnly: [] }, { record: 'start' }, { diagram: 'main' }, { drawing: 'bakery' },
  ])('refuses "window" beside %j and sends nothing', async (other) => {
    const answer = await asked(outside, { window: 'shortcuts', ...other })
    expect(answer).toEqual({ isError: true, text: '"window" goes alone, or with "windowAt": it opens a window of the app, and every other argument is about the view of the diagram. Send them in a call of their own.' })
  })

  it('refuses a place with no window, and a word outside the list', async () => {
    expect(await asked(outside, { windowAt: 'packs' })).toEqual({ isError: true, text: '"windowAt" says where a window opens: send "window" with it.' })
    for (const window of ['file.export', 'export', 'document', 'case']) expect((await asked(outside, { window })).isError, window).toBe(true)
    expect((await asked(outside, { window: 'settings', windowAt: 'pointer' })).text).toContain('"at" must be a place of Settings: "general", "look", "agent", "packs", "zoneWalls", "cardStay", "connections", "textSize", "hearing", "voice", not "pointer".')
    // Nothing of these reached the page: the next list is the first that it hears.
    const { actions } = await through({ window: 'shortcuts' }, 'done')
    expect(actions).toEqual([{ type: 'open', what: 'shortcuts' }])
  })

  it('still sends "record" and "drawing" alone, as they went', async () => {
    expect((await through({ record: 'start' }, 'Recording. Send "stop" to end the take.')).actions).toEqual([{ type: 'record', do: 'start' }])
    expect((await asked(outside, { record: 'start', mode: '3d' })).text).toContain('"record" goes alone')
    expect((await asked(outside, { drawing: 'bakery', mode: '3d' })).text).toContain('"drawing" goes alone')
  })

  it('refuses "record" and "drawing" beside every other argument that the tool lists, and sends nothing', async () => {
    const listed = (await outside.listTools()).tools.find((tool) => tool.name === 'set_view')?.inputSchema.properties as Record<string, Listed>
    for (const [alone, value] of [['record', 'start'], ['drawing', 'bakery']]) {
      for (const other of Object.keys(listed).filter((name) => name !== 'id' && name !== alone)) {
        const beside = valueOf(listed[other])
        expect(beside, other).toBeDefined()
        expect(await asked(outside, { [alone]: value, [other]: beside }), `"${alone}" beside "${other}"`).toEqual({ isError: true, text: expect.stringContaining('goes alone') })
      }
    }
    // Nothing of these reached the page: the next list is the first that it hears.
    const { actions } = await through({ window: 'shortcuts' }, 'done')
    expect(actions).toEqual([{ type: 'open', what: 'shortcuts' }])
  })
})

describe('set_view with "window", in the tools of the chat of the app', () => {
  // What the server holds of such a call is tried on a server that knows the chat (./windowTypedTool.test.ts).
  it('refuses a place with no window and a window beside another argument in the sentences of the tool, as for an agent outside', async () => {
    for (const sent of [{ windowAt: 'packs' }, { window: 'shortcuts', mode: '3d' }]) expect(await asked(chat, sent), JSON.stringify(sent)).toEqual(await asked(outside, sent))
  })
})

const formOf = async (client: Client): Promise<Record<string, { description?: string; enum?: string[] }>> => (await client.listTools()).tools.find((tool) => tool.name === 'set_view')?.inputSchema.properties as Record<string, { description?: string; enum?: string[] }>

describe('what set_view says of itself', () => {
  it('names the two arguments in one sentence of under 200 letters, the same for an agent outside and for the chat', async () => {
    const [toOutside, toChat] = [await descriptionOf(outside), await descriptionOf(chat)]
    expect(SENTENCE.length).toBeLessThan(200)
    expect(toOutside.split(SENTENCE)).toHaveLength(2)
    expect(toChat).toBe(toOutside)
    expect(toOutside.length).toBeLessThanOrEqual(4096)
  })

  it('says each of the two arguments in under 500 letters to an agent outside, and names every window and every place', async () => {
    const properties = await formOf(outside)
    expect(properties.window.enum).toEqual([...WINDOW_WORDS])
    for (const word of WINDOW_WORDS) expect(properties.window.description, word).toContain(`"${word}"`)
    for (const place of ['general', 'look', 'agent', 'packs', 'zoneWalls', 'cardStay', 'connections', 'textSize', 'hearing', 'voice']) expect(properties.windowAt.description, place).toContain(`"${place}"`)
    expect((properties.window.description ?? '').length).toBeLessThan(500)
    expect((properties.windowAt.description ?? '').length).toBeLessThan(500)
  })

  it('hands the chat the form that an agent outside reads, with the two arguments', async () => {
    const [toOutside, toChat] = [await formOf(outside), await formOf(chat)]
    expect(toChat).toEqual(toOutside)
    expect(Object.keys(toChat)).toEqual(expect.arrayContaining(['window', 'windowAt']))
  })
})
