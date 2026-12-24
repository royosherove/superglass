import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { ArchClient } from '../cli/client'
import { CHAT_TOOLS } from '../server/agent/harnesses'
import { WINDOW_NOT_TYPED } from '../server/agent/presentHold'
import { answeringPage } from '../server/testing/answeringPage'
import type { AnsweringPage } from '../server/testing/answeringPage'
import { WINDOW_WORDS } from '../src/api/view'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * A window of the app by set_view in the tools of the app's own chat: the call names its chat, the server
 * holds it to a turn that the person typed, and what the server refuses is the error of the tool.
 */

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', 'agent', 'fake-harness.mjs')
const CONFIG = { default: 'fake', harnesses: [{ id: 'fake', name: 'Fake agent', program: process.execPath, args: [FAKE, '--chat-id', '{chatId}', '--text', '{prompt}'], output: 'text' }] }
const CHAT = 'k4'
const OPENED = 'done; the window “Settings” is open on the page of the person.'

let dir: string
let backend: Backend
let base: string
let page: AnsweringPage
let chat: Client
let outside: Client
const ends: Array<() => Promise<void>> = []

async function connected(options: { chat?: readonly string[]; chatId?: string } = {}): Promise<Client> {
  const server = createMcpServer(backend, { launch: () => true, ...options })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'window-typed-tool-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  ends.push(() => client.close(), () => server.close())
  return client
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'window-typed-tool-'))
  await mkdir(path.join(dir, 'workspace'), { recursive: true })
  await writeFile(path.join(dir, 'workspace', 'agent.json'), JSON.stringify(CONFIG))
  backend = new Backend({ dir: path.join(dir, 'workspace'), port: 0, env: {} })
  outside = await connected()
  chat = await connected({ chat: CHAT_TOOLS, chatId: CHAT })
  base = (await backend.connect()).client.url
  await outside.callTool({ name: 'create_diagram', arguments: { name: 'Kiln', ops: [{ op: 'addShape', concept: 'service', label: 'Glaze' }] } })
  page = await answeringPage(base, 'kiln')
})

afterAll(async () => {
  page.close()
  for (const end of ends) await end()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

type Answer = { isError: boolean; text: string }

async function asked(client: Client, args: Record<string, unknown>): Promise<Answer> {
  const result = (await client.callTool({ name: 'set_view', arguments: { id: 'kiln', ...args } })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
  return { isError: result.isError === true, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

const turns = async (method: string, pathname: string, body?: unknown): Promise<{ status: number; body: any }> => {
  const response = await fetch(`${base}/api/agent/chats/${CHAT}${pathname}`, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}

/** Runs `during` while a turn of the stand-in agent is at work in the chat of the tool, then lets the turn go. */
async function inTurn(message: string, suggested: string[] | undefined, during: () => Promise<void>): Promise<void> {
  const started = await turns('POST', '/turns', { diagram: 'kiln', message, harness: 'fake', ...(suggested ? { suggested } : {}) })
  expect(started.status, JSON.stringify(started.body)).toBe(202)
  await during()
  expect((await turns('DELETE', '/turn')).body.stopped).toBe(true)
  for (let i = 0; i < 400 && (await turns('GET', '')).body.running !== null; i++) await new Promise((resolve) => setTimeout(resolve, 40))
}

describe('set_view with "window", in the tools of the chat of the app', () => {
  it('sends one request that names its chat, and in a turn that the person typed the answer ends with what the page said', async () => {
    const sent = vi.spyOn(ArchClient.prototype, 'sendUi')
    await inTurn('Take me to the packs. fake:hang', undefined, async () => {
      const [answer, taken] = await Promise.all([asked(chat, { window: 'settings', windowAt: 'packs' }), page.takes(() => [OPENED])])
      expect(taken.actions).toEqual([{ type: 'open', what: 'settings', at: 'packs' }])
      expect(answer.isError, answer.text).toBe(false)
      expect(answer.text.startsWith('Asked for the window "settings".\n')).toBe(true)
      expect(answer.text).toContain(`\nWhat became of it: ${OPENED}\n`)
    })
    expect(sent.mock.calls.map((call) => call.slice(1))).toEqual([[[{ type: 'open', what: 'settings', at: 'packs' }], undefined, true, CHAT]])
    sent.mockRestore()
  })

  it('answers what the server holds as the error of the tool, the sentence to the letter: no turn running, and a turn whose message the app wrote', async () => {
    for (const window of WINDOW_WORDS) expect(await asked(chat, { window }), window).toEqual({ isError: true, text: WINDOW_NOT_TYPED })
    const pressed = 'Show me the tutorials. fake:hang'
    await inTurn(pressed, [pressed], async () => {
      expect(await asked(chat, { window: 'tutorials' })).toEqual({ isError: true, text: WINDOW_NOT_TYPED })
    })
  })

  it('changes the view with no window as before, in a call that names no chat', async () => {
    const sent = vi.spyOn(ArchClient.prototype, 'sendUi')
    const [answer, taken] = await Promise.all([asked(chat, { mode: '2d' }), page.takes()])
    expect([answer.isError, taken.actions]).toEqual([false, [{ type: 'view', mode: '2d' }]])
    expect(sent.mock.calls.map((call) => call[4])).toEqual([undefined])
    sent.mockRestore()
  })

  it('names no chat for an agent outside, whose window opens with no turn at all', async () => {
    const sent = vi.spyOn(ArchClient.prototype, 'sendUi')
    const [answer] = await Promise.all([asked(outside, { window: 'settings', windowAt: 'packs' }), page.takes(() => [OPENED])])
    expect(answer.isError, answer.text).toBe(false)
    expect(sent.mock.calls.map((call) => call[4])).toEqual([undefined])
    sent.mockRestore()
  })
})

describe('what set_view says of itself to the chat', () => {
  const toolOf = async (client: Client) => (await client.listTools()).tools.find((tool) => tool.name === 'set_view')

  it('is what it says to an agent outside: the description to the letter, and a form with "window", its six words, and "windowAt"', async () => {
    const [toOutside, toChat] = [await toolOf(outside), await toolOf(chat)]
    expect(toChat?.description).toBe(toOutside?.description)
    expect(toChat?.inputSchema).toEqual(toOutside?.inputSchema)
    const form = toChat?.inputSchema.properties as Record<string, { enum?: string[]; type?: string }>
    expect([form.window.enum, form.windowAt.type]).toEqual([[...WINDOW_WORDS], 'string'])
  })
})

describe('the page of the HTTP actions', () => {
  it('quotes what the agent of a chat is told where it may not open a window', () => {
    const page = readFileSync(new URL('../docs/api.md', import.meta.url), 'utf8').replace(/\s+/g, ' ')
    expect(page).toContain(WINDOW_NOT_TYPED)
  })
})

