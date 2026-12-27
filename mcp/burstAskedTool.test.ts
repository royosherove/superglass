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
 * set_view with "flow": "burst": it sends the one action of the data flow, as an agent outside and as the
 * chat; what the tool refuses before anything is sent; and that its standing arguments of the flow make the
 * lists that they made.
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

/** What set_view answers, an error too. */
async function asked(args: Record<string, unknown>, client = outside): Promise<{ isError: boolean; text: string }> {
  const result = (await client.callTool({ name: 'set_view', arguments: { id: HARBOUR, ...args } })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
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

const setView = async (client: Client) => (await client.listTools()).tools.find((tool) => tool.name === 'set_view')!
const BURST = { type: 'flow', do: 'burst' }
const ASKED = 'Asked for one burst of the data flow, with nothing saved.'

beforeAll(async () => {
  backend = new Backend({ dir: await mkdtemp(path.join(tmpdir(), 'burst-tool-')), port: 0, env: {} })
  outside = await connected({})
  chat = await connected({ chat: CHAT_TOOLS, chatId: 'dockers' })
  const base = (await backend.connect()).client.url
  await outside.callTool({ name: 'create_diagram', arguments: { name: 'Harbour', ops: [{ op: 'addShape', concept: 'database', label: 'Crane log' }] } })
  page = await answeringPage(base, HARBOUR)
})

afterAll(async () => {
  page.close()
  for (const one of servers.reverse()) await one.close()
  await backend.close()
})

describe('set_view that sends a burst', () => {
  it('takes the verb in the list of its argument, whose words stay short, and says that a second call does more', async () => {
    for (const client of [outside, chat]) {
      const tool = await setView(client)
      const flow = (tool.inputSchema.properties as Record<string, { enum?: string[]; description?: string }>).flow
      expect(flow.enum).toEqual(['play', 'pause', 'stop', 'burst'])
      expect(flow.description).toContain('"burst"')
      expect((flow.description ?? '').length).toBeLessThanOrEqual(300)
      expect(tool.annotations?.idempotentHint).toBe(false)
    }
  })

  it('gains 240 letters at the most in its description, the same for the chat', async () => {
    const { description = '' } = await setView(outside)
    expect(description).toContain('"burst"')
    expect(description.length).toBeLessThanOrEqual(1806 + 240)
    expect((await setView(chat)).description).toBe(description)
  })

  it('sends the one action and says first what was asked, then the word of the page', async () => {
    const burst = await sent({ flow: 'burst' }, () => [`${DID.done}; 2 packets went on their way`])
    expect(burst.actions).toEqual([BURST])
    expect(burst.isError).toBe(false)
    expect(burst.text.startsWith(`${ASKED}\n`)).toBe(true)
    expect(burst.text).toContain('What became of it: done; 2 packets went on their way.')
  })

  it('as the chat sends the same one action', async () => {
    const burst = await sent({ flow: 'burst' }, undefined, chat)
    expect([burst.isError, burst.actions]).toEqual([false, [BURST]])
  })

  it('answers the refusal of the page with its sentence alone, never as asked or done', async () => {
    const none = await sent({ flow: 'burst' }, () => [`${DID.refused}: Nothing is sending data.`])
    expect(none.text).toBe('Nothing is sending data.')
  })

  it('answers a list that the page dropped with its sentence alone, never as asked or done', async () => {
    const busy = await sent({ flow: 'burst' }, () => [`${DID.busy}. The person's hand was busy (dragging): nothing was changed. Try again.`])
    expect(busy.text).toContain("The person's hand was busy (dragging): nothing was changed. Try again.")
    expect(busy.text).not.toContain(ASKED)
  })

  it.each([
    ['flowOnly', { flowOnly: ['Crane log'] }],
    ['flowOnly', { flowOnly: [] }],
    ['mode', { mode: '3d' }],
    ['frame', { frame: 'all' }],
    ['zoom', { zoom: 'in' }],
  ])('refuses the burst beside "%s" and sends nothing', async (name, more) => {
    const refused = await asked({ flow: 'burst', ...more })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain(`"flow": "burst" goes alone in its call, beside "id" and "diagram": "${name}" was given too, so nothing was sent.`)
    await nothingSentBefore(`after ${name}`)
  })

  it('names the argument that the tool lists first, whichever the call typed first', async () => {
    const refused = await asked({ flow: 'burst', zoom: 'in', mode: '3d' })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"mode" was given too, so nothing was sent.')
    await nothingSentBefore('after the two')
  })

  it('refuses the burst beside a window, a take or another drawing by the sentences that stood, and sends nothing', async () => {
    for (const more of [{ window: 'settings' }, { record: 'start' }, { drawing: 'quay' }]) expect((await asked({ flow: 'burst', ...more })).isError).toBe(true)
    await nothingSentBefore('after the three')
  })
})

describe('the arguments of the flow that stood', () => {
  it('make the lists that they made', async () => {
    expect((await sent({ flow: 'play', flowOnly: ['Crane log'] })).actions).toEqual([{ type: 'flow', do: 'play', only: ['Crane log'] }])
    expect((await sent({ flow: 'pause' })).actions).toEqual([{ type: 'flow', do: 'pause' }])
    expect((await sent({ flow: 'stop', flowOnly: [] })).actions).toEqual([{ type: 'flow', do: 'stop', only: [] }])
    const both = await sent({ mode: '3d', flow: 'play' })
    expect(both.actions).toEqual([{ type: 'view', mode: '3d' }, { type: 'flow', do: 'play' }])
    expect(both.text).toContain('The data flow is now: playing.')
  })
})
