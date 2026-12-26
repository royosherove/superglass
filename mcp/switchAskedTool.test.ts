import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CHAT_TOOLS } from '../server/agent/harnesses'
import { SWITCH_NOT_TYPED } from '../server/agent/presentHold'
import { answeringPage } from '../server/testing/answeringPage'
import type { AnsweringPage } from '../server/testing/answeringPage'
import { DID } from '../src/api/view'
import { Backend } from './backend'
import { createMcpServer } from './server'

/*
 * set_view with "theme", "waits" or "spotlight": each sends the one view action that turns a switch of the page
 * of the person, as an agent outside and as the chat of the app, which names its chat so that the server holds
 * it to a turn that the person typed. What the tool refuses before anything is sent, and the room of its words.
 */

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', 'agent', 'fake-harness.mjs')
const CONFIG = { default: 'fake', harnesses: [{ id: 'fake', name: 'Fake agent', program: process.execPath, args: [FAKE, '--chat-id', '{chatId}', '--text', '{prompt}'], output: 'text' }] }
const CHAT = 'p9'
const SALTWORKS = 'saltworks'

let dir: string
let backend: Backend
let base: string
let page: AnsweringPage
let outside: Client
let chat: Client
const ends: Array<() => Promise<void>> = []

async function connected(options: { chat?: readonly string[]; chatId?: string } = {}): Promise<Client> {
  const server = createMcpServer(backend, { launch: () => true, ...options })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'saltworks-rows', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  ends.push(() => client.close(), () => server.close())
  return client
}

type Answer = { isError: boolean; text: string }

/** What set_view answers, an error too. */
async function asked(args: Record<string, unknown>, client = outside): Promise<Answer> {
  const result = (await client.callTool({ name: 'set_view', arguments: { id: SALTWORKS, ...args } })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
  return { isError: result.isError === true, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

/** One call that is sent: the list that the page was handed for it, and the answer. `did`: what the page says of the list. */
async function sent(args: Record<string, unknown>, did?: (actions: unknown[]) => string[], client = outside): Promise<Answer & { actions: unknown[] }> {
  const [answer, taken] = await Promise.all([asked(args, client), page.takes(did)])
  return { actions: taken.actions, ...answer }
}

/** The next list that the page is handed is the message `word`: nothing was handed to it before that. */
async function nothingSentBefore(word: string): Promise<void> {
  const [, taken] = await Promise.all([outside.callTool({ name: 'say', arguments: { id: SALTWORKS, message: word } }), page.takes()])
  expect(taken.actions).toEqual([{ type: 'toast', message: word }])
}

const turns = async (method: string, pathname: string, body?: unknown): Promise<{ status: number; body: any }> => {
  const response = await fetch(`${base}/api/agent/chats/${CHAT}${pathname}`, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}

/** Runs `during` while a turn of the stand-in agent is at work in the chat of the tool, then lets the turn go. */
async function inTurn(message: string, suggested: string[] | undefined, during: () => Promise<void>): Promise<void> {
  const started = await turns('POST', '/turns', { diagram: SALTWORKS, message, harness: 'fake', ...(suggested ? { suggested } : {}) })
  expect(started.status, JSON.stringify(started.body)).toBe(202)
  await during()
  expect((await turns('DELETE', '/turn')).body.stopped).toBe(true)
  for (let i = 0; i < 400 && (await turns('GET', '')).body.running !== null; i++) await new Promise((resolve) => setTimeout(resolve, 40))
}

const setView = async (client: Client) => (await client.listTools()).tools.find((tool) => tool.name === 'set_view')!
const SWITCHES: Array<[string, Record<string, unknown>]> = [['theme', { theme: 'light' }], ['waits', { waits: false }], ['spotlight', { spotlight: true }]]
const LIGHT = 'done; the page is light now, and the browser of the person keeps it as after their own press.'

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'switch-tool-'))
  await mkdir(path.join(dir, 'workspace'), { recursive: true })
  await writeFile(path.join(dir, 'workspace', 'agent.json'), JSON.stringify(CONFIG))
  backend = new Backend({ dir: path.join(dir, 'workspace'), port: 0, env: {} })
  outside = await connected()
  chat = await connected({ chat: CHAT_TOOLS, chatId: CHAT })
  base = (await backend.connect()).client.url
  await outside.callTool({ name: 'create_diagram', arguments: { name: 'Saltworks', ops: [{ op: 'addShape', concept: 'service', label: 'Pan' }] } })
  page = await answeringPage(base, SALTWORKS)
})

afterAll(async () => {
  page.close()
  for (const end of ends) await end()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('set_view that turns a switch of the page of the person', () => {
  it('names the three arguments last, each in 300 letters at the most, the same for the chat', async () => {
    for (const client of [outside, chat]) {
      const properties = (await setView(client)).inputSchema.properties as Record<string, { enum?: string[]; type?: string; description?: string }>
      expect(Object.keys(properties).slice(-4, -1)).toEqual(['theme', 'waits', 'spotlight'])
      expect(properties.theme.enum).toEqual(['dark', 'light'])
      expect([properties.waits.type, properties.spotlight.type]).toEqual(['boolean', 'boolean'])
      for (const [name] of SWITCHES) {
        expect((properties[name].description ?? '').length, name).toBeLessThanOrEqual(300)
        expect(properties[name].description, name).toContain('Alone in its call')
      }
    }
  })

  it('says them in one sentence of 150 letters at the most with its blank, and the whole description in 2,046 at the most', async () => {
    const { description = '' } = await setView(outside)
    const sentence = description.slice(description.lastIndexOf(' For "make it dark"'))
    expect(description.endsWith(sentence)).toBe(true)
    expect(sentence).toContain('"theme", "waits", "spotlight" or "moving"')
    expect(sentence.length).toBeLessThanOrEqual(150)
    expect(description.length).toBeLessThanOrEqual(2046)
    expect((await setView(chat)).description).toBe(description)
  })

  it.each(SWITCHES)('sends "%s" as the one view action, and says first what was asked, then the word of the page', async (name, args) => {
    const turned = await sent(args, () => [LIGHT])
    expect(turned.actions).toEqual([{ type: 'view', ...args }])
    expect(turned.isError).toBe(false)
    expect(turned.text.startsWith(`Asked for the switch "${name}" of the page of the person.\n`)).toBe(true)
    expect(turned.text).toContain(`What became of it: ${LIGHT}`)
  })

  it('answers the refusal of the page with the sentence alone, never as asked or done, and what a talk held with the word of the page', async () => {
    const most = '8 turns by a program are the most for one page. Tell the person: their command "Switch between dark and light" turns it. Do nothing else: no reload, no change to what they made.'
    expect((await sent({ theme: 'dark' }, () => [`${DID.refused}: ${most}`])).text).toBe(most)
    const held = await sent({ spotlight: false }, () => [`${DID.held}: The person is presenting, and the spotlight is part of their talk: nothing was changed. Ask before a talk begins.`])
    expect(held.text).toContain('What became of it: held back: The person is presenting, and the spotlight is part of their talk: nothing was changed. Ask before a talk begins.')
  })

  it.each([
    ['mode', { theme: 'dark', mode: '3d' }, 'theme'],
    ['diagram', { waits: true, diagram: 'root' }, 'waits'],
    ['window', { spotlight: true, window: 'settings' }, 'spotlight'],
    ['flow', { theme: 'light', flow: 'burst' }, 'theme'],
    ['drawing', { waits: false, drawing: 'quarry' }, 'waits'],
    ['waits', { theme: 'dark', waits: true }, 'theme'],
    ['spotlight', { waits: true, spotlight: true }, 'waits'],
  ])('refuses a switch beside "%s" and sends nothing', async (beside, args, name) => {
    const refused = await asked(args)
    expect(refused).toEqual({ isError: true, text: `"${name}" goes alone in its call, beside "id": "${beside}" was given too, so nothing was sent.` })
    await nothingSentBefore(`after ${beside}`)
  })

  it('refuses a value that is none in the form of the tool, and sends nothing', async () => {
    for (const args of [{ theme: 'Dark' }, { theme: true }, { waits: 'off' }, { spotlight: 1 }]) expect((await asked(args)).isError, JSON.stringify(args)).toBe(true)
    await nothingSentBefore('after the four values')
  })
})

describe('set_view that turns a switch, in the tools of the chat of the app', () => {
  it('is answered the sentence of the hold as the error of the tool where no turn runs and where the app wrote the whole message, and no page is told', async () => {
    for (const [, args] of SWITCHES) expect(await asked(args, chat)).toEqual({ isError: true, text: SWITCH_NOT_TYPED })
    const pressed = 'Explain this drawing. fake:hang'
    await inTurn(pressed, [pressed], async () => {
      expect(await asked({ theme: 'light' }, chat)).toEqual({ isError: true, text: SWITCH_NOT_TYPED })
    })
    await nothingSentBefore('after the hold')
  })

  it('is sent in a turn that the person typed, and the answer ends with what the page said', async () => {
    await inTurn('Make my page light. fake:hang', undefined, async () => {
      const turned = await sent({ theme: 'light' }, () => [LIGHT], chat)
      expect([turned.isError, turned.actions]).toEqual([false, [{ type: 'view', theme: 'light' }]])
      expect(turned.text).toContain(`What became of it: ${LIGHT}`)
    })
  })
})
