import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TECH } from '../../src/name.mjs'
import { startServer } from '../app'
import type { RunningServer } from '../app'
import { answeringPage } from '../testing/answeringPage'
import type { AnsweringPage } from '../testing/answeringPage'
import { noAgents } from './none'
import { WORK_NOT_IN_THIS_DRAWING, WORK_NOT_TYPED, workRefused } from './presentHold'

/**
 * The agent of a chat sends one piece of work into a run only while it answers a message that the person typed
 * themselves, and only in the drawing that its chat is about (./presentHold.ts): the rule by its words, then
 * the view route of a real server with the stand-in agent and a stand-in page. A burst of the data flow and the
 * route of a story leave nothing in a run, and are not held.
 */

describe('the rule of a piece of work: the message of the running turn says something that the person typed', () => {
  it('sends for words of the person in three scripts', () => {
    for (const typed of ['Send one more order through', 'Отправь ещё один заказ', 'もう一件送って']) expect(workRefused(typed), typed).toBeNull()
  })

  it('says the sentence of a turn that nobody typed: no running turn, marks alone, an address alone, the words of the app alone', () => {
    const pressed = 'Walk me through this run'
    const none: Array<[string | null, string[]]> = [[null, []], ['…!?', []], ['https://example.com/run', []], [pressed, [pressed]]]
    for (const [message, suggested] of none) expect(workRefused(message, suggested), String(message)).toBe(WORK_NOT_TYPED)
    expect(workRefused(`${pressed}, and send one more piece`, [pressed])).toBeNull()
  })

  it('says both sentences in under 200 letters, so that the line of the chat holds each whole', () => {
    for (const sentence of [WORK_NOT_TYPED, WORK_NOT_IN_THIS_DRAWING]) {
      expect(sentence.startsWith('Not sent: the agent sends a piece of work only ')).toBe(true)
      expect(sentence.length).toBeLessThan(200)
    }
  })

  it('is refused by a server that was started with no agents, as for a chat that nobody knows', () => {
    const service = noAgents(() => undefined as never)
    expect(service.workRefused('anyone', 'mill')).toBe(WORK_NOT_TYPED)
  })
})

/* ------------------------------------------------------------------ over HTTP */

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-harness.mjs')
// The stand-in is asked by its stream, as an agent that goes on is: its word fake:hang then stays at work until the
// row lets the turn go. Asked for plain text it would write one line and end by itself, and a row would race it.
const CONFIG = {
  default: 'fake',
  harnesses: [{ id: 'fake', name: 'Fake agent', program: process.execPath, args: [FAKE, '--chat-id', '{chatId}', '--system', '{systemPrompt}', '--session-id', '{session}'], stdin: 'prompt', output: 'claude-stream-json' }],
}

let root: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), `${TECH.temporary.written}-work-typed-`))
  const appDir = path.join(root, 'app')
  const diagrams = path.join(root, 'diagrams')
  await mkdir(appDir, { recursive: true })
  await mkdir(diagrams, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  await writeFile(path.join(diagrams, 'agent.json'), JSON.stringify(CONFIG))
  running = await startServer({ dir: diagrams, port: 0, appDir })
  await running.workspace.create({ id: 'mill', name: 'Mill', ops: [{ op: 'addShape', concept: 'service', label: 'Sieve' }] })
  await running.workspace.create({ id: 'quay', name: 'Quay', ops: [{ op: 'addShape', concept: 'service', label: 'Crane' }] })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

async function call(method: string, pathname: string, body?: unknown): Promise<{ status: number; body: any }> {
  const response = await fetch(running.url + pathname, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}

const SEND_ONE = { type: 'playback', do: 'sendOne' }
const BURST = { type: 'flow', do: 'burst' }
const ROUTE = { type: 'playback', do: 'route' }
/** The list that a row sends to every page to end a count: a page that hears it first was told nothing before it. */
const MARK = [{ type: 'showAll' }]

/** What the view route of a drawing answers a list, as the tool of a chat sends it: the list and the id of the chat. */
const asked = (chat: unknown, actions: unknown[], drawing = 'mill') => call('POST', `/api/diagrams/${drawing}/ui`, { actions, ...(chat === undefined ? {} : { chat }) })

/** The lists that each page was told since it last read: the mark is sent, and each page reads up to it. */
async function toldSince(...pages: AnsweringPage[]): Promise<unknown[][][]> {
  const marked = asked(undefined, MARK)
  const told: unknown[][][] = []
  for (const page of pages) {
    const lists: unknown[][] = []
    for (let { actions } = await page.takes(); JSON.stringify(actions) !== JSON.stringify(MARK); { actions } = await page.takes()) lists.push(actions)
    told.push(lists)
  }
  await marked
  return told
}

/** Resolves once the server has seen every page of the drawing close. */
async function closed(...pages: AnsweringPage[]): Promise<void> {
  for (const page of pages) page.close()
  while ((await call('GET', '/api/diagrams/mill/ui')).body.tabs > 0) await new Promise((resolve) => setTimeout(resolve, 10))
}

/** Starts a turn of the stand-in agent that stays at work until the row lets it go. */
async function turnBegins(chat: string, message: string, suggested?: string[], about: Record<string, unknown> = { diagram: 'mill' }): Promise<void> {
  const started = await call('POST', `/api/agent/chats/${chat}/turns`, { ...about, message, harness: 'fake', ...(suggested ? { suggested } : {}) })
  expect(started.status, JSON.stringify(started.body)).toBe(202)
}

/** Lets the turn go and waits until the chat says that none runs. */
async function turnEnds(chat: string): Promise<void> {
  expect((await call('DELETE', `/api/agent/chats/${chat}/turn`)).body.stopped, chat).toBe(true)
  for (let i = 0; i < 400; i++) {
    const said = await call('GET', `/api/agent/chats/${chat}`)
    if (said.status === 200 && said.body.running === null) return
    await new Promise((resolve) => setTimeout(resolve, 40))
  }
  throw new Error(`the turn of ${chat} did not end`)
}

describe('the view route, asked for one piece of work by the agent of a chat', () => {
  it('relays the piece of a turn that the person typed, and refuses it once that turn is over: no page is told', async () => {
    const page = await answeringPage(running.url, 'mill', { client: 'browser-work01' })
    await turnBegins('typed', 'Send one more sack through. fake:hang')
    const during = await asked('typed', [SEND_ONE])
    expect([during.status, during.body.actions], JSON.stringify(during.body)).toEqual([200, [SEND_ONE]])
    expect(await toldSince(page)).toEqual([[[SEND_ONE]]])
    await turnEnds('typed')
    const late = await asked('typed', [SEND_ONE])
    expect([late.status, late.body.error]).toEqual([403, WORK_NOT_TYPED])
    expect(await toldSince(page)).toEqual([[]])
    await closed(page)
  })

  it('refuses it in a turn whose whole message the app wrote, for a chat that nobody knows, for a chat about a tutorial and, in a sentence of its own, in another drawing', async () => {
    const page = await answeringPage(running.url, 'mill', { client: 'browser-work02' })
    const pressed = 'Walk me through this run. fake:hang'
    await turnBegins('pressed', pressed, [pressed])
    await turnBegins('lesson', 'Send a sack. fake:hang', undefined, { tutorial: { lines: ['The tutorial "First steps".'] } })
    await turnBegins('elsewhere', 'Send a crate. fake:hang', undefined, { diagram: 'quay' })
    for (const chat of ['pressed', 'nobody', 'lesson', '']) {
      const refused = await asked(chat, [{ type: 'playback', do: 'speed', speed: 2 }, SEND_ONE])
      expect([refused.status, refused.body.error], chat).toEqual([403, WORK_NOT_TYPED])
    }
    const other = await asked('elsewhere', [SEND_ONE])
    expect([other.status, other.body.error]).toEqual([403, WORK_NOT_IN_THIS_DRAWING])
    expect(await toldSince(page)).toEqual([[]])
    for (const chat of ['pressed', 'lesson', 'elsewhere']) await turnEnds(chat)
    await closed(page)
  })

  it('holds neither a burst nor the route of a chat with no turn, and no program that names no chat', async () => {
    const page = await answeringPage(running.url, 'mill', { client: 'browser-work03' })
    for (const [chat, action] of [['nobody', BURST], ['nobody', ROUTE], [undefined, SEND_ONE]] as const) {
      const taken = await asked(chat, [action])
      expect([taken.status, taken.body.actions], JSON.stringify(taken.body)).toEqual([200, [action]])
    }
    expect(await toldSince(page)).toEqual([[[BURST], [ROUTE], [SEND_ONE]]])
    await closed(page)
  })
})
