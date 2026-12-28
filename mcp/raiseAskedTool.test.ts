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
 * focus_layers with "raise", "letDown" and "putAllBack": each sends the one action of the view and no focus
 * beside it, as an agent outside and as the chat; what the tool refuses before anything is sent; and that its
 * standing arguments make the lists that they made.
 */

const ORCHARD = 'orchard'
let backend: Backend
let page: AnsweringPage
let outside: Client
let chat: Client
const servers: Array<{ close: () => Promise<void> }> = []

/** A client of the tools, as an agent outside or as the chat is handed them. */
async function connected(options: object): Promise<Client> {
  const server = createMcpServer(backend, { launch: () => true, ...options })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'orchard-rows', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  servers.push(server, client)
  return client
}

/** What focus_layers answers, an error too. */
async function asked(args: Record<string, unknown>, client = outside): Promise<{ isError: boolean; text: string }> {
  const result = (await client.callTool({ name: 'focus_layers', arguments: { id: ORCHARD, ...args } })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
  return { isError: result.isError === true, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

/** One call that is sent: the list that the page was handed for it, and the answer. `did`: what the page says of the list. */
async function sent(args: Record<string, unknown>, did?: (actions: unknown[]) => string[], client = outside): Promise<{ actions: unknown[]; text: string; isError: boolean }> {
  const [answer, taken] = await Promise.all([asked(args, client), page.takes(did)])
  return { actions: taken.actions, ...answer }
}

/** The next list that the page is handed is the message `word`: nothing was handed to it before that. */
async function nothingSentBefore(word: string): Promise<void> {
  const [, taken] = await Promise.all([outside.callTool({ name: 'say', arguments: { id: ORCHARD, message: word } }), page.takes()])
  expect(taken.actions).toEqual([{ type: 'toast', message: word }])
}

const focusLayers = async (client: Client) => (await client.listTools()).tools.find((tool) => tool.name === 'focus_layers')!

beforeAll(async () => {
  backend = new Backend({ dir: await mkdtemp(path.join(tmpdir(), 'raise-tool-')), port: 0, env: {} })
  outside = await connected({})
  chat = await connected({ chat: CHAT_TOOLS, chatId: 'pickers' })
  const base = (await backend.connect()).client.url
  await outside.callTool({ name: 'create_diagram', arguments: { name: 'Orchard', layers: ['Trunks', 'Crowns'], ops: [{ op: 'addShape', concept: 'database', label: 'Apple store', layer: 'Trunks' }] } })
  page = await answeringPage(base, ORCHARD)
})

afterAll(async () => {
  page.close()
  for (const one of servers.reverse()) await one.close()
  await backend.close()
})

describe('focus_layers that raises a layer', () => {
  it('takes the three arguments and the cut beside the four that stood, and says that a second call does more', async () => {
    for (const client of [outside, chat]) {
      const tool = await focusLayers(client)
      expect(Object.keys(tool.inputSchema.properties ?? {})).toEqual(['id', 'layers', 'hide', 'show', 'raise', 'letDown', 'putAllBack', 'cut', 'diagram'])
      expect(tool.annotations?.idempotentHint).toBe(false)
    }
  })

  it('gains one sentence of 300 letters at the most in its description, which stays under the bound', async () => {
    const { description = '' } = await focusLayers(outside)
    const gained = description.slice(description.indexOf('"raise" takes ONE layer'))
    expect(gained).toMatch(/^"raise" takes ONE layer a step higher in the 3D view.*"letDown".*"putAllBack": true.*alone in its call.*NOTHING SAVED\.$/)
    expect(gained.length).toBeLessThanOrEqual(300)
    expect(description.length).toBeLessThanOrEqual(805 + 1 + 300)
    expect((await focusLayers(chat)).description).toBe(description)
  })

  it.each([
    ['raise', { raise: 'Crowns' }, { type: 'raiseLayer', do: 'raise' }, 'Asked to raise the layer Crowns one step, with nothing saved.'],
    ['letDown', { letDown: 'Crowns' }, { type: 'raiseLayer', do: 'letDown' }, 'Asked to let the layer Crowns down one step.'],
  ] as const)('%s sends the one action with its layer by id, and no focus beside it', async (_name, args, action, saidFirst) => {
    const byName = await sent(args, () => ['done; Crowns raised 240'])
    expect(byName.actions).toHaveLength(1)
    expect(byName.actions[0]).toMatchObject(action)
    const { layer } = byName.actions[0] as { layer: string }
    expect(layer).not.toBe('Crowns')
    expect(byName.text.startsWith(`${saidFirst}\n`)).toBe(true)
    expect(byName.text).toContain('done; Crowns raised 240')
    // By its id the same action.
    expect((await sent({ [action.do]: layer })).actions).toEqual(byName.actions)
  })

  it('putAllBack sends the one action that names no layer', async () => {
    const all = await sent({ putAllBack: true }, () => ['done; 1 raised layer came down'])
    expect(all.actions).toEqual([{ type: 'raiseLayer', do: 'putAllBack' }])
    expect(all.text.startsWith('Asked to put all layers back: raised layers come down, and layers hidden on the screen are back.\n')).toBe(true)
    expect(all.text).toContain('done; 1 raised layer came down')
  })

  it('as the chat sends the same one action, in a turn that nobody typed too', async () => {
    const raised = await sent({ raise: 'Trunks' }, undefined, chat)
    expect(raised.isError).toBe(false)
    expect(raised.actions).toHaveLength(1)
    expect(raised.actions[0]).toMatchObject({ type: 'raiseLayer', do: 'raise' })
  })

  it('answers a list that the page dropped with its sentence alone, never as asked or done', async () => {
    const busy = await sent({ raise: 'Crowns' }, () => [`${DID.busy}. The person's hand was busy (dragging): nothing was changed. Try again.`])
    expect(busy.text).toBe("The person's hand was busy (dragging): nothing was changed. Try again.")
    const behind = await sent({ putAllBack: true }, () => [`${DID.behind}. This request is done at once or not at all: nothing was changed. Try again.`])
    expect(behind.text).toBe('An earlier request was in work. This request is done at once or not at all: nothing was changed. Try again.')
  })

  it('says the refusal of the page as the error of the tool', async () => {
    const refused = await sent({ raise: 'Trunks' }, () => ['refused: The bottom layer stays where it is. Raise a layer above it'])
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('The bottom layer stays where it is. Raise a layer above it')
  })
})

describe('focus_layers that is refused before anything is sent', () => {
  it.each<[Record<string, unknown>, string, string]>([
    [{ raise: 'Crowns', hide: ['Trunks'] }, 'raise', 'hide'],
    [{ raise: 'Crowns', layers: [] }, 'raise', 'layers'],
    [{ letDown: 'Crowns', show: ['Trunks'] }, 'letDown', 'show'],
    [{ raise: 'Crowns', letDown: 'Crowns' }, 'raise', 'letDown'],
    [{ letDown: 'Crowns', putAllBack: true }, 'letDown', 'putAllBack'],
    [{ putAllBack: true, layers: ['Crowns'] }, 'putAllBack', 'layers'],
  ])('%j: one sentence names both', async (args, first, other) => {
    const answer = await asked(args)
    expect(answer.isError).toBe(true)
    expect(answer.text).toBe(`"${first}" goes alone in its call, beside "id" and "diagram": "${other}" was given too, so nothing was sent. Send each in a call of its own.`)
    await nothingSentBefore(`after ${first} with ${other}`)
  })

  it.each<[string, Record<string, unknown>]>([
    ['a putAllBack of false', { putAllBack: false }],
    ['a raise that is a list', { raise: ['Crowns'] }],
    ['a raise of no letter', { raise: '' }],
    ['a letDown that is a number', { letDown: 2 }],
  ])('%s is refused by the form', async (name, args) => {
    expect((await asked(args)).isError).toBe(true)
    await nothingSentBefore(`after ${name}`)
  })

  it('a layer that the diagram does not have: the sentence of the server, and nothing sent', async () => {
    const answer = await asked({ raise: 'Blossom' })
    expect(answer.isError).toBe(true)
    expect(answer.text).toContain('"layer": "Blossom" is not the id or the name of a layer')
    await nothingSentBefore('after a layer that is not there')
  })
})

describe('focus_layers with the arguments that stood', () => {
  it('makes the lists that it made', async () => {
    const crowns = ((await sent({ raise: 'Crowns' })).actions[0] as { layer: string }).layer
    const trunks = ((await sent({ raise: 'Trunks' })).actions[0] as { layer: string }).layer
    expect((await sent({})).actions).toEqual([{ type: 'focusLayers', layers: [] }])
    expect((await sent({ layers: ['Crowns'] })).actions).toEqual([{ type: 'focusLayers', layers: [crowns] }])
    expect((await sent({ layers: [] })).actions).toEqual([{ type: 'focusLayers', layers: [] }])
    expect((await sent({ hide: ['Trunks'] })).actions).toEqual([{ type: 'focusLayers', hide: [trunks] }])
    expect((await sent({ hide: [] })).actions).toEqual([{ type: 'focusLayers', hide: [] }])
    expect((await sent({ show: ['Crowns'] })).actions).toEqual([{ type: 'focusLayers', show: [crowns] }])
    expect((await sent({ layers: ['Trunks'], hide: ['Crowns'], show: ['Trunks'] })).actions).toEqual([{ type: 'focusLayers', layers: [trunks], hide: [crowns], show: [trunks] }])
  })
})
