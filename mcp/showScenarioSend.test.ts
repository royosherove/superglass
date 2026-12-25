import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CHAT_TOOLS } from '../server/agent/harnesses'
import { WORK_NOT_TYPED } from '../server/agent/presentHold'
import { answeringPage } from '../server/testing/answeringPage'
import type { AnsweringPage } from '../server/testing/answeringPage'
import { DID } from '../src/api/view'
import { Backend } from './backend'
import { createMcpServer } from './server'

/*
 * show_scenario with "sendOne" and "route": each alone sends the one action of the playback and takes the tab
 * nowhere, as an agent outside and as the chat; what the tool refuses before anything is sent; and that its
 * standing arguments make the lists that they made.
 */

const FOUNDRY = 'foundry'
let backend: Backend
let page: AnsweringPage
let outside: Client
let chat: Client
const servers: Array<{ close: () => Promise<void> }> = []

/** A client of the tools, as an agent outside or as the chat is handed them. */
async function connected(options: object): Promise<Client> {
  const server = createMcpServer(backend, { launch: () => true, ...options })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'foundry-rows', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  servers.push(server, client)
  return client
}

/** What show_scenario answers, an error too. */
async function asked(args: Record<string, unknown>, client = outside): Promise<{ isError: boolean; text: string }> {
  const result = (await client.callTool({ name: 'show_scenario', arguments: { id: FOUNDRY, ...args } })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
  return { isError: result.isError === true, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

/** One call that is sent: the list that the page was handed for it, and the answer. `did`: what the page says of the list. */
async function sent(args: Record<string, unknown>, did?: (actions: unknown[]) => string[], client = outside): Promise<{ actions: unknown[]; text: string; isError: boolean }> {
  const [answer, taken] = await Promise.all([asked(args, client), page.takes(did)])
  return { actions: taken.actions, ...answer }
}

/** The next list that the page is handed is the message `word`: nothing was handed to it before that. */
async function nothingSentBefore(word: string): Promise<void> {
  const [, taken] = await Promise.all([outside.callTool({ name: 'say', arguments: { id: FOUNDRY, message: word } }), page.takes()])
  expect(taken.actions).toEqual([{ type: 'toast', message: word }])
}

const showScenario = async (client: Client) => (await client.listTools()).tools.find((tool) => tool.name === 'show_scenario')!

beforeAll(async () => {
  backend = new Backend({ dir: await mkdtemp(path.join(tmpdir(), 'send-tool-')), port: 0, env: {} })
  outside = await connected({})
  chat = await connected({ chat: CHAT_TOOLS, chatId: 'smelters' })
  const base = (await backend.connect()).client.url
  await outside.callTool({ name: 'create_diagram', arguments: { name: 'Foundry', ops: [{ op: 'addShape', concept: 'database', label: 'Ladle' }] } })
  page = await answeringPage(base, FOUNDRY)
})

afterAll(async () => {
  page.close()
  for (const one of servers.reverse()) await one.close()
  await backend.close()
})

describe('show_scenario that sends one piece of work or lights the route', () => {
  it('takes the two arguments, whose words stay short', async () => {
    for (const client of [outside, chat]) {
      const tool = await showScenario(client)
      const properties = tool.inputSchema.properties as Record<string, { description?: string }>
      expect(Object.keys(properties)).toEqual(expect.arrayContaining(['sendOne', 'route']))
      expect((properties.sendOne.description ?? '').length).toBeLessThanOrEqual(300)
      expect((properties.route.description ?? '').length).toBeLessThanOrEqual(300)
    }
  })

  it('gains one sentence of 200 letters at the most in its description, the same for the chat', async () => {
    const { description = '' } = await showScenario(outside)
    const gained = /"sendOne": true sends one piece of work[^.]*\./.exec(description)?.[0] ?? ''
    expect(gained).toMatch(/"route"/)
    expect(gained.length).toBeGreaterThan(40)
    expect(gained.length).toBeLessThanOrEqual(200)
    expect(description.length).toBeLessThanOrEqual(1412 + 1 + 200)
    expect((await showScenario(chat)).description).toBe(description)
  })

  it.each([
    ['sendOne', { sendOne: true }, { type: 'playback', do: 'sendOne' }, 'done; one piece of work was sent, and the run is worked out again with it.'],
    ['route true', { route: true }, { type: 'playback', do: 'route' }, 'done; everything that the story told so far is lit.'],
    ['route false', { route: false }, { type: 'playback', do: 'stepOnly' }, 'done; only the step of the story is lit.'],
  ] as const)('%s alone is the whole list, the tab taken nowhere, and the answer ends with the word of the page', async (name, args, action, word) => {
    // The chat sends a piece of work only in a turn that the person typed (./workTypedTool.test.ts), and none runs here.
    for (const client of name === 'sendOne' ? [outside] : [outside, chat]) {
      const one = await sent(args, () => [word], client)
      expect(one.actions).toEqual([action])
      expect(one.isError).toBe(false)
      expect(one.text).toContain(`What became of it: ${word}`)
    }
  })

  it('answers the chat with no turn the sentence of the server for sendOne, and sends nothing', async () => {
    expect(await asked({ sendOne: true }, chat)).toEqual({ isError: true, text: WORK_NOT_TYPED })
    await nothingSentBefore('after the chat')
  })

  it('answers the refusal of the page with its sentence alone, never as done', async () => {
    const none = await sent({ sendOne: true }, () => [`${DID.refused}: There is nowhere to send work from.`])
    expect(none.text).toBe('There is nowhere to send work from.')
  })

  it('answers a list that the page dropped with its sentence alone', async () => {
    const busy = await sent({ route: true }, () => [`${DID.busy}. The person's hand was busy (typing): nothing was changed. Try again.`])
    expect(busy.text).toContain("The person's hand was busy (typing): nothing was changed. Try again.")
    expect(busy.text).not.toMatch(/Done in the tab/)
  })

  it.each([
    ['sendOne false', { sendOne: false }],
    ['sendOne as a word', { sendOne: 'true' }],
    ['route as a word', { route: 'on' }],
    ['route as a number', { route: 1 }],
  ])('refuses %s by the form of the argument and sends nothing', async (name, args) => {
    expect((await asked(args)).isError).toBe(true)
    await nothingSentBefore(`after ${name}`)
  })

  it('does them behind a speed and a piece of work let go and before a breakpoint, after the tab is where the rest takes it', async () => {
    const all = await sent({ view: 'story', speed: 2, work: 'none', sendOne: true, route: true, breakpoint: { do: 'clearAll' } })
    expect(all.actions).toEqual([
      { type: 'factory', mode: 'factory', view: 'story' },
      { type: 'playback', do: 'speed', speed: 2 },
      { type: 'playback', do: 'allWork' },
      { type: 'playback', do: 'sendOne' },
      { type: 'playback', do: 'route' },
      { type: 'breakpoint', do: 'clearAll' },
    ])
    expect(all.text).toContain('asked to send one piece of work')
    expect(all.text).toContain('asked to light the route so far')
  })
})

describe('the arguments of show_scenario that stood', () => {
  it('make the lists that they made', async () => {
    const table: Array<[Record<string, unknown>, object[]]> = [
      [{ view: 'simulate' }, [{ type: 'factory', mode: 'factory', view: 'simulate' }]],
      [{ play: true }, [{ type: 'factory', mode: 'factory' }, { type: 'playback', do: 'play' }]],
      [{ view: 'story', lens: 'memory' }, [{ type: 'factory', mode: 'factory', view: 'story', lens: 'memory' }]],
      [{ speed: 4 }, [{ type: 'playback', do: 'speed', speed: 4 }]],
      [{ speed: 'slower' }, [{ type: 'playback', do: 'speed', speed: 'slower' }]],
      [{ work: 'none' }, [{ type: 'playback', do: 'allWork' }]],
      [{ breakpoint: { do: 'putBack' } }, [{ type: 'breakpoint', do: 'putBack' }]],
      [{ present: true }, [{ type: 'factory', present: true }]],
      [{ interface: 'basic' }, [{ type: 'factory', mode: 'basic' }]],
    ]
    for (const [args, actions] of table) expect((await sent(args)).actions, JSON.stringify(args)).toEqual(actions)
  })
})
