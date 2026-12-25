import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CHAT_TOOLS } from '../server/agent/harnesses'
import { WORK_NOT_TYPED } from '../server/agent/presentHold'
import { answeringPage } from '../server/testing/answeringPage'
import type { AnsweringPage } from '../server/testing/answeringPage'
import { Backend } from './backend'
import { createMcpServer } from './server'

/*
 * show_scenario with "sendOne" as the tool of the chat of the app: the request names its chat, the server holds
 * it to a turn that the person typed, and what the server refuses is the error of the tool. A burst of the
 * data flow is not held.
 */

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', 'agent', 'fake-harness.mjs')
const CONFIG = { default: 'fake', harnesses: [{ id: 'fake', name: 'Fake agent', program: process.execPath, args: [FAKE, '--chat-id', '{chatId}', '--text', '{prompt}'], output: 'text' }] }
const CHAT = 'k4'
const SENT = 'done; one piece of work was sent, and the run is worked out again with it.'
const SEND_ONE = { type: 'playback', do: 'sendOne' }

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
  const client = new Client({ name: 'work-typed-tool-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  ends.push(() => client.close(), () => server.close())
  return client
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'work-typed-tool-'))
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

async function asked(client: Client, name: string, args: Record<string, unknown>): Promise<Answer> {
  const result = (await client.callTool({ name, arguments: { id: 'kiln', ...args } })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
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

describe('show_scenario with "sendOne", in the tools of the chat of the app', () => {
  it('sends the piece in a turn that the person typed, and the answer ends with what the page said', async () => {
    await inTurn('Send one more pot through. fake:hang', undefined, async () => {
      const [answer, taken] = await Promise.all([asked(chat, 'show_scenario', { sendOne: true }), page.takes((actions) => actions.map(() => SENT))])
      expect(taken.actions).toContainEqual(SEND_ONE)
      expect(answer.isError, answer.text).toBe(false)
      expect(answer.text).toContain(SENT)
    })
  })

  it('answers what the server holds as the error of the tool, the sentence to the letter: no turn running, and a turn whose message the app wrote', async () => {
    expect(await asked(chat, 'show_scenario', { sendOne: true })).toEqual({ isError: true, text: WORK_NOT_TYPED })
    const pressed = 'Walk me through this run. fake:hang'
    await inTurn(pressed, [pressed], async () => {
      expect(await asked(chat, 'show_scenario', { sendOne: true })).toEqual({ isError: true, text: WORK_NOT_TYPED })
    })
  })

  it('sends for an agent outside, which names no chat, with no turn at all', async () => {
    const [answer, taken] = await Promise.all([asked(outside, 'show_scenario', { sendOne: true }), page.takes((actions) => actions.map(() => SENT))])
    expect(taken.actions).toContainEqual(SEND_ONE)
    expect(answer.isError, answer.text).toBe(false)
  })

  it('does not hold a burst of the data flow of the chat with no turn', async () => {
    const [answer, taken] = await Promise.all([asked(chat, 'set_view', { flow: 'burst' }), page.takes((actions) => actions.map(() => 'done; 2 packets went on their way'))])
    expect(taken.actions).toEqual([{ type: 'flow', do: 'burst' }])
    expect(answer.isError, answer.text).toBe(false)
  })
})

describe('the page of the HTTP actions', () => {
  it('quotes what the agent of a chat is told where it may not send a piece of work', () => {
    const page = readFileSync(new URL('../docs/api.md', import.meta.url), 'utf8').replace(/\s+/g, ' ')
    expect(page).toContain(WORK_NOT_TYPED)
  })
})
