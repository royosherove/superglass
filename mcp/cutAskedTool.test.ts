import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CHAT_TOOLS } from '../server/agent/harnesses'
import { answeringPage } from '../server/testing/answeringPage'
import type { AnsweringPage } from '../server/testing/answeringPage'
import { DID } from '../src/api/view'
import { Backend } from './backend'
import { createMcpServer } from './server'

/*
 * focus_layers with "cut": it sends the one action of the view that cuts the stack at a layer or takes the cut
 * away, as an agent outside and as the chat, and what the tool refuses before anything is sent.
 */

const HARBOUR = 'harbour'
let backend: Backend
let page: AnsweringPage
let outside: Client
let chat: Client
const servers: Array<{ close: () => Promise<void> }> = []

/** A client of the tools, as an agent outside or as the chat is handed them. */
async function connected(options: object): Promise<Client> {
  const server = createMcpServer(backend, { launch: () => true, ...options })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'harbour-rows', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  servers.push(server, client)
  return client
}

/** What focus_layers answers, an error too. */
async function asked(args: Record<string, unknown>, client = outside): Promise<{ isError: boolean; text: string }> {
  const result = (await client.callTool({ name: 'focus_layers', arguments: { id: HARBOUR, ...args } })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
  return { isError: result.isError === true, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

/** One call that is sent: the list that the page was handed for it, and the answer. `did`: what the page says of the list. */
async function sent(args: Record<string, unknown>, did?: (actions: unknown[]) => string[], client = outside): Promise<{ actions: unknown[]; text: string; isError: boolean }> {
  const [answer, taken] = await Promise.all([asked(args, client), page.takes(did)])
  return { actions: taken.actions, ...answer }
}

/** The next list that the page is handed is the message `word`: nothing was handed to it before that. */
async function nothingSentBefore(word: string): Promise<void> {
  const [, taken] = await Promise.all([outside.callTool({ name: 'say', arguments: { id: HARBOUR, message: word } }), page.takes()])
  expect(taken.actions).toEqual([{ type: 'toast', message: word }])
}

const focusLayers = async (client: Client) => (await client.listTools()).tools.find((tool) => tool.name === 'focus_layers')!

beforeAll(async () => {
  backend = new Backend({ dir: await mkdtemp(path.join(tmpdir(), 'cut-tool-')), port: 0, env: {} })
  outside = await connected({})
  chat = await connected({ chat: CHAT_TOOLS, chatId: 'pilots' })
  const base = (await backend.connect()).client.url
  await outside.callTool({ name: 'create_diagram', arguments: { name: 'Harbour', layers: ['Quay', 'None'], ops: [{ op: 'addShape', concept: 'database', label: 'Bond store', layer: 'Quay' }] } })
  page = await answeringPage(base, HARBOUR)
})

afterAll(async () => {
  page.close()
  for (const one of servers.reverse()) await one.close()
  await backend.close()
})

describe('focus_layers that cuts the stack at a layer', () => {
  it('tells the argument in 300 letters at the most, and "layers" lists it with the words beside which it may be left out', async () => {
    for (const client of [outside, chat]) {
      const said = ((await focusLayers(client)).inputSchema.properties ?? {}) as Record<string, { description?: string }>
      expect(said.cut.description).toMatch(/^ONE layer.*beneath it show.*nothing saved.*"none" takes the cut away.*Alone in its call/)
      expect(said.cut.description!.length).toBeLessThanOrEqual(300)
      expect(said.layers.description).toMatch(/Needed unless .*"cut" is given\.$/)
    }
  })

  it('sends the one action with its layer by id, by its name and by its id, and no focus beside it', async () => {
    const byName = await sent({ cut: 'Quay' }, () => ['done; Showing "Quay" alone'])
    expect(byName.actions).toEqual([{ type: 'focusLayers', cut: expect.stringMatching(/^(?!Quay$)/) }])
    expect(byName.text.startsWith('Asked to show only the layer Quay and the layers beneath it, with nothing saved.\n')).toBe(true)
    expect(byName.text).toContain('done; Showing "Quay" alone')
    const { cut } = byName.actions[0] as { cut: string }
    expect((await sent({ cut })).actions).toEqual(byName.actions)
    expect((await sent({ cut: 'Quay' }, undefined, chat)).actions).toEqual(byName.actions)
  })

  it.each(['none', ' NONE '])('%j takes the cut away, also where a layer has that name; that layer is cut at by its id', async (cut) => {
    const away = await sent({ cut }, () => ['done; the cut at "Quay" is gone'])
    expect(away.actions).toEqual([{ type: 'focusLayers', cut: null }])
    expect(away.text.startsWith('Asked to take the cut of layers away.\n')).toBe(true)
    const { id } = ((await sent({ hide: ['None'] })).actions[0] as { hide: string[] }).hide.map((id) => ({ id }))[0]
    expect((await sent({ cut: id })).actions).toEqual([{ type: 'focusLayers', cut: id }])
  })

  it('answers a list that the page dropped with its sentence alone', async () => {
    const busy = await sent({ cut: 'Quay' }, () => [`${DID.busy}. The person's hand was busy (dragging): nothing was changed. Try again.`])
    expect(busy.text).toBe("The person's hand was busy (dragging): nothing was changed. Try again.")
  })
})

describe('focus_layers with a cut that is refused before anything is sent', () => {
  it.each<[Record<string, unknown>, string, string]>([
    [{ cut: 'Quay', layers: [] }, 'cut', 'layers'],
    [{ cut: 'Quay', hide: ['None'] }, 'cut', 'hide'],
    [{ cut: 'none', show: ['None'] }, 'cut', 'show'],
    [{ cut: 'Quay', raise: 'None' }, 'raise', 'cut'],
    [{ cut: 'Quay', putAllBack: true }, 'putAllBack', 'cut'],
  ])('%j: one sentence names both', async (args, first, other) => {
    const answer = await asked(args)
    expect(answer.isError).toBe(true)
    expect(answer.text).toBe(`"${first}" goes alone in its call, beside "id" and "diagram": "${other}" was given too, so nothing was sent. Send each in a call of its own.`)
    await nothingSentBefore(`after ${first} with ${other}`)
  })

  it.each<[string, Record<string, unknown>]>([
    ['a list', { cut: ['Quay'] }],
    ['no letter', { cut: '' }],
    ['null', { cut: null }],
  ])('a cut of %s is refused by the form', async (name, args) => {
    expect((await asked(args)).isError).toBe(true)
    await nothingSentBefore(`after ${name}`)
  })

  it('a layer that the diagram does not have: the sentence of the server, and nothing sent', async () => {
    const answer = await asked({ cut: 'Beacon' })
    expect(answer.isError).toBe(true)
    expect(answer.text).toContain('"cut": "Beacon" is not the id or the name of a layer')
    await nothingSentBefore('after a layer that is not there')
  })
})
