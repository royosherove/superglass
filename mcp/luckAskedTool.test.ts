import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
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
 * show_scenario with "luck": it sends the one playback action that shows one of the forty runs of the load, as
 * an agent outside and as the chat of the app, and answers the word of the page. What the tool refuses before
 * anything is sent, and the room of its words.
 */

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', 'agent', 'fake-harness.mjs')
const CONFIG = { default: 'fake', harnesses: [{ id: 'fake', name: 'Fake agent', program: process.execPath, args: [FAKE, '--chat-id', '{chatId}', '--text', '{prompt}'], output: 'text' }] }
const SAWMILL = 'sawmill'
const SHOWN = 'done; the stage plays the worst of the 40 runs now, and nothing was written into the drawing.'

let dir: string
let backend: Backend
let page: AnsweringPage
let outside: Client
let chat: Client
const ends: Array<() => Promise<void>> = []

async function connected(options: object): Promise<Client> {
  const server = createMcpServer(backend, { launch: () => true, ...options })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'sawmill-rows', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  ends.push(() => client.close(), () => server.close())
  return client
}

type Answer = { isError: boolean; text: string }

async function asked(args: Record<string, unknown>, client = outside): Promise<Answer> {
  const result = (await client.callTool({ name: 'show_scenario', arguments: { id: SAWMILL, ...args } })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
  return { isError: result.isError === true, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

/** One call that is sent: the list that the page was handed for it, and the answer. `did`: what the page says of the list. */
async function sent(args: Record<string, unknown>, did?: (actions: unknown[]) => string[], client = outside): Promise<Answer & { actions: unknown[] }> {
  const [answer, taken] = await Promise.all([asked(args, client), page.takes(did)])
  return { actions: taken.actions, ...answer }
}

/** The next list that the page is handed is the message `word`: nothing was handed to it before that. */
async function nothingSentBefore(word: string): Promise<void> {
  const [, taken] = await Promise.all([outside.callTool({ name: 'say', arguments: { id: SAWMILL, message: word } }), page.takes()])
  expect(taken.actions).toEqual([{ type: 'toast', message: word }])
}

const showScenario = async (client: Client) => (await client.listTools()).tools.find((tool) => tool.name === 'show_scenario')!

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'luck-tool-'))
  await mkdir(path.join(dir, 'workspace'), { recursive: true })
  await writeFile(path.join(dir, 'workspace', 'agent.json'), JSON.stringify(CONFIG))
  backend = new Backend({ dir: path.join(dir, 'workspace'), port: 0, env: {} })
  outside = await connected({})
  chat = await connected({ chat: CHAT_TOOLS, chatId: 'sawyers' })
  const base = (await backend.connect()).client.url
  await outside.callTool({ name: 'create_diagram', arguments: { name: 'Sawmill', ops: [{ op: 'addShape', concept: 'service', label: 'Saw' }] } })
  page = await answeringPage(base, SAWMILL)
})

afterAll(async () => {
  page.close()
  for (const end of ends.reverse()) await end()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('show_scenario that shows one of the forty runs', () => {
  it('takes the argument with its four words, said in 300 letters at the most with where the count comes from, the same for the chat', async () => {
    for (const client of [outside, chat]) {
      const properties = (await showScenario(client)).inputSchema.properties as Record<string, { enum?: string[]; description?: string }>
      expect(properties.luck.enum).toEqual(['worst', 'typical', 'best', 'own'])
      expect((properties.luck.description ?? '').length).toBeLessThanOrEqual(300)
      expect(properties.luck.description).toContain('The 40 runs are worked out in the Simulate view')
    }
  })

  it('keeps its description as it was: no sentence of the luck, inside the room that stands', async () => {
    const { description = '' } = await showScenario(outside)
    expect(description).not.toMatch(/luck/i)
    expect(description.length).toBe(1595)
  })

  it.each(['worst', 'typical', 'best', 'own'])('"%s" alone is the whole list, the tab taken nowhere, and the answer ends with the word of the page', async (luck) => {
    for (const client of [outside, chat]) {
      const one = await sent({ luck }, () => [SHOWN], client)
      expect(one.actions).toEqual([{ type: 'playback', do: 'luck', luck }])
      expect(one.isError).toBe(false)
      expect(one.text).toContain(`What became of it: ${SHOWN}`)
    }
  })

  it('goes to the named view first and shows the run last', async () => {
    const one = await sent({ view: 'simulate', luck: 'best' })
    expect(one.actions).toEqual([{ type: 'factory', mode: 'factory', view: 'simulate' }, { type: 'playback', do: 'luck', luck: 'best' }])
    expect(one.text).toContain('asked to show the best run')
  })

  it('answers the refusal of the page with its sentence alone, never as done', async () => {
    const none = await sent({ luck: 'worst' }, () => [`${DID.refused}: The 40 runs are worked out in Simulate: open it first`])
    expect(none.text).toBe('The 40 runs are worked out in Simulate: open it first')
  })

  it.each([
    ['a word in other letters', 'Worst'],
    ['a number', 20],
    ['a list', ['worst']],
    ['a text of 60,000 letters', 'w'.repeat(60_000)],
    ['a text with hidden marks', `worst${String.fromCodePoint(0x202e, 0x200b, 0x1b)}`],
  ])('refuses %s before anything is sent', async (_title, luck) => {
    const refused = await asked({ luck })
    expect(refused.isError).toBe(true)
    expect(refused.text.length).toBeLessThan(2000)
    await nothingSentBefore('after the refusal')
  })
})
