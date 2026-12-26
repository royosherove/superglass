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
import { Backend } from './backend'
import { createMcpServer } from './server'

/*
 * set_view with "moving": it sends the one view action that holds every travelling dash and pulsing glow of the
 * page of the person still or lets them move, as an agent outside and as the chat of the app. What the tool
 * refuses before anything is sent, and the room of its words.
 */

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', 'agent', 'fake-harness.mjs')
const CONFIG = { default: 'fake', harnesses: [{ id: 'fake', name: 'Fake agent', program: process.execPath, args: [FAKE, '--chat-id', '{chatId}', '--text', '{prompt}'], output: 'text' }] }
const CHAT = 'q4'
const AQUEDUCT = 'aqueduct'
const HELD = 'done; the page holds dashes and glows still now: the switch holds until the page is loaded again, and no drawing is changed.'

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
  const client = new Client({ name: 'aqueduct-rows', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  ends.push(() => client.close(), () => server.close())
  return client
}

type Answer = { isError: boolean; text: string }

/** What set_view answers, an error too. */
async function asked(args: Record<string, unknown>, client = outside): Promise<Answer> {
  const result = (await client.callTool({ name: 'set_view', arguments: { id: AQUEDUCT, ...args } })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
  return { isError: result.isError === true, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

/** One call that is sent: the list that the page was handed for it, and the answer. `did`: what the page says of the list. */
async function sent(args: Record<string, unknown>, did: (actions: unknown[]) => string[], client = outside): Promise<Answer & { actions: unknown[] }> {
  const [answer, taken] = await Promise.all([asked(args, client), page.takes(did)])
  return { actions: taken.actions, ...answer }
}

/** The next list that the page is handed is the message `word`: nothing was handed to it before that. */
async function nothingSentBefore(word: string): Promise<void> {
  const [, taken] = await Promise.all([outside.callTool({ name: 'say', arguments: { id: AQUEDUCT, message: word } }), page.takes()])
  expect(taken.actions).toEqual([{ type: 'toast', message: word }])
}

const turns = async (method: string, pathname: string, body?: unknown): Promise<{ status: number; body: any }> => {
  const response = await fetch(`${base}/api/agent/chats/${CHAT}${pathname}`, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}

/** Runs `during` while a turn of the stand-in agent is at work in the chat of the tool, then lets the turn go. */
async function inTurn(message: string, during: () => Promise<void>): Promise<void> {
  const started = await turns('POST', '/turns', { diagram: AQUEDUCT, message, harness: 'fake' })
  expect(started.status, JSON.stringify(started.body)).toBe(202)
  await during()
  expect((await turns('DELETE', '/turn')).body.stopped).toBe(true)
  for (let i = 0; i < 400 && (await turns('GET', '')).body.running !== null; i++) await new Promise((resolve) => setTimeout(resolve, 40))
}

const setView = async (client: Client) => (await client.listTools()).tools.find((tool) => tool.name === 'set_view')!

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'moving-tool-'))
  await mkdir(path.join(dir, 'workspace'), { recursive: true })
  await writeFile(path.join(dir, 'workspace', 'agent.json'), JSON.stringify(CONFIG))
  backend = new Backend({ dir: path.join(dir, 'workspace'), port: 0, env: {} })
  outside = await connected()
  chat = await connected({ chat: CHAT_TOOLS, chatId: CHAT })
  base = (await backend.connect()).client.url
  await outside.callTool({ name: 'create_diagram', arguments: { name: 'Aqueduct', ops: [{ op: 'addShape', concept: 'service', label: 'Arch' }] } })
  page = await answeringPage(base, AQUEDUCT)
})

afterAll(async () => {
  page.close()
  for (const end of ends) await end()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('set_view that holds what moves on the page of the person, or lets it move', () => {
  it('names the argument last, a boolean, in 300 letters at the most, the same for the chat', async () => {
    for (const client of [outside, chat]) {
      const properties = (await setView(client)).inputSchema.properties as Record<string, { type?: string; description?: string }>
      const said = properties.moving?.description ?? ''
      expect(Object.keys(properties).at(-1)).toBe('moving')
      expect(properties.moving.type).toBe('boolean')
      expect(said.length).toBeGreaterThan(0)
      expect(said.length).toBeLessThanOrEqual(300)
      for (const words of ['Alone in its call', 'true', 'false', 'No drawing is changed', 'no browser keeps it', '"animate"']) expect(said, words).toContain(words)
      expect(said.endsWith(' get_view says how it stands.')).toBe(true)
    }
  })

  it('names the four words in the last sentence of the description, inside 150 letters with its blank and 2,046 for the whole', async () => {
    const { description = '' } = await setView(outside)
    const sentence = description.slice(description.lastIndexOf(' For "make it dark"'))
    expect(description.endsWith(sentence)).toBe(true)
    expect(sentence).toBe(' For "make it dark" or "stop the moving lines", "theme", "waits", "spotlight" or "moving" alone turns that switch of their page.')
    expect(sentence.length).toBeLessThanOrEqual(150)
    expect(description.length).toBeLessThanOrEqual(2046)
    expect((await setView(chat)).description).toBe(description)
  })

  it.each([true, false])('sends %j as the one view action, and says first what was asked, then the word of the page', async (moving) => {
    const turned = await sent({ moving }, () => [HELD])
    expect(turned.actions).toEqual([{ type: 'view', moving }])
    expect(turned.isError).toBe(false)
    expect(turned.text.startsWith('Asked for the switch "moving" of the page of the person.\n')).toBe(true)
    expect(turned.text).toContain(`What became of it: ${HELD}`)
  })

  it.each([
    ['mode', { moving: false, mode: '3d' }, 'moving'],
    ['window', { moving: true, window: 'settings' }, 'moving'],
    ['flow', { moving: false, flow: 'burst' }, 'moving'],
    ['drawing', { moving: false, drawing: 'viaduct' }, 'moving'],
    ['phase', { moving: true, phase: 'next' }, 'moving'],
    ['moving', { theme: 'dark', moving: false }, 'theme'],
    ['moving', { spotlight: true, moving: true }, 'spotlight'],
  ])('refuses the word beside "%s" and sends nothing', async (beside, args, name) => {
    expect(await asked(args)).toEqual({ isError: true, text: `"${name}" goes alone in its call, beside "id": "${beside}" was given too, so nothing was sent.` })
    await nothingSentBefore(`after ${beside}`)
  })

  it('refuses a value that is no boolean in the form of the tool, and sends nothing', async () => {
    for (const args of [{ moving: 'off' }, { moving: 'false' }, { moving: 0 }, { moving: null }, { moving: [false] }, { moving: '__proto__' }]) expect((await asked(args)).isError, JSON.stringify(args)).toBe(true)
    await nothingSentBefore('after the six values')
  })
})

describe('set_view with the word moving, in the tools of the chat of the app', () => {
  it('is answered the sentence of the hold where no turn of the person runs, and no page is told', async () => {
    for (const moving of [true, false]) expect(await asked({ moving }, chat)).toEqual({ isError: true, text: SWITCH_NOT_TYPED })
    await nothingSentBefore('after the hold')
  })

  it('is sent in a turn that the person typed, and the answer ends with what the page said', async () => {
    await inTurn('Stop the moving lines on my page. fake:hang', async () => {
      const turned = await sent({ moving: false }, () => [HELD], chat)
      expect([turned.isError, turned.actions]).toEqual([false, [{ type: 'view', moving: false }]])
      expect(turned.text).toContain(`What became of it: ${HELD}`)
    })
  })
})
