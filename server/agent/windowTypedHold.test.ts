import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TECH } from '../../src/name.mjs'
import { OPEN_STANDS_ALONE, WINDOW_WORDS } from '../../src/api/view'
import { startServer } from '../app'
import type { RunningServer } from '../app'
import { answeringPage } from '../testing/answeringPage'
import type { AnsweringPage } from '../testing/answeringPage'
import { NO_PAGE_FOR_WINDOW } from '../viewReach'
import { noAgents } from './none'
import { WINDOW_NOT_IN_THIS_DRAWING, WINDOW_NOT_TYPED, windowRefused } from './presentHold'

/**
 * The agent of a chat opens a window of the app only while it answers a message that the person typed
 * themselves, and only in the drawing that its chat is about (./presentHold.ts): the rule by its words, then
 * the view route of a real server with the stand-in agent and stand-in pages.
 */

describe('the rule of a window: the message of the running turn says something that the person typed', () => {
  it('opens for words of the person in three scripts', () => {
    for (const typed of ['Where do I find the keys', 'Покажи настройки', '設定を見せて']) expect(windowRefused(typed), typed).toBeNull()
  })

  it('says the sentence of a turn that nobody typed: no running turn, marks alone, an address alone, the words of the app alone', () => {
    const pressed = 'Show me the keyboard shortcuts'
    const none: Array<[string | null, string[]]> = [[null, []], ['…!?', []], ['https://example.com/settings', []], [pressed, [pressed]]]
    for (const [message, suggested] of none) expect(windowRefused(message, suggested), String(message)).toBe(WINDOW_NOT_TYPED)
    expect(windowRefused(`${pressed}, the ones of the stage`, [pressed])).toBeNull()
  })

  it('says both sentences in under 200 letters, so that the line of the chat holds each whole', () => {
    expect(WINDOW_NOT_TYPED).toBe('Not opened: the agent opens a window only while it answers a message that the person typed themselves. Do not try again in this turn. Tell the person to ask for it in a message of their own.')
    expect(WINDOW_NOT_IN_THIS_DRAWING).toBe('Not opened: the agent opens a window of the app only in the drawing that its chat is about. Do not try again in this turn. Tell the person to open that drawing and ask there.')
    expect([WINDOW_NOT_TYPED.length, WINDOW_NOT_IN_THIS_DRAWING.length]).toEqual([190, 174])
  })

  it('is refused by a server that was started with no agents, as for a chat that nobody knows', () => {
    const service = noAgents(() => undefined as never)
    expect(service.windowRefused('anyone', 'mill')).toBe(WINDOW_NOT_TYPED)
  })
})

/* ------------------------------------------------------------------ over HTTP */

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-harness.mjs')
const CONFIG = { default: 'fake', harnesses: [{ id: 'fake', name: 'Fake agent', program: process.execPath, args: [FAKE, '--chat-id', '{chatId}', '--text', '{prompt}'], output: 'text' }] }

let root: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), `${TECH.temporary.written}-window-typed-`))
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

const PACKS = { type: 'open', what: 'settings', at: 'packs' }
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
  // The turn is taken, not yet at work: a row that let it go before it runs would find none to stop, and the turn
  // would then stay at work behind the row.
  for (let i = 0; i < 400; i++) {
    const said = await call('GET', `/api/agent/chats/${chat}`)
    if (said.status === 200 && said.body.running !== null) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error(`the turn of ${chat} did not begin`)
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

describe('the view route, asked for a window by the agent of a chat', () => {
  it('answers a typed turn with no page that said its view as every caller is answered: the hold stands before the page is looked for', async () => {
    await turnBegins('early', 'Take me to the packs. fake:hang')
    const none = await asked('early', [PACKS])
    expect([none.status, none.body.error]).toEqual([409, NO_PAGE_FOR_WINDOW])
    await turnEnds('early')
    const late = await asked('early', [PACKS])
    expect([late.status, late.body.error]).toEqual([403, WINDOW_NOT_TYPED])
  })

  it('relays the open of a turn that the person typed to the one page whose view is held, and refuses it once that turn is over', async () => {
    const first = await answeringPage(running.url, 'mill', { client: 'browser-typed01' })
    const second = await answeringPage(running.url, 'mill', { client: 'browser-typed02' })
    await turnBegins('typed', 'Take me to the packs. fake:hang')
    const during = await asked('typed', [PACKS])
    expect([during.status, during.body.actions], JSON.stringify(during.body)).toEqual([200, [PACKS]])
    expect(await toldSince(first, second)).toEqual([[], [[PACKS]]])
    await turnEnds('typed')
    const late = await asked('typed', [PACKS])
    expect([late.status, late.body.error]).toEqual([403, WINDOW_NOT_TYPED])
    expect(await toldSince(first, second)).toEqual([[], []])
    await closed(first, second)
  })

  it('refuses it in a turn whose whole message the app wrote, for a chat that nobody knows, for a chat about a tutorial and, in a sentence of its own, in another drawing', async () => {
    const page = await answeringPage(running.url, 'mill', { client: 'browser-typed03' })
    const pressed = 'Show me the tutorials. fake:hang'
    await turnBegins('pressed', pressed, [pressed])
    await turnBegins('lesson', 'Open the shortcuts. fake:hang', undefined, { tutorial: { lines: ['The tutorial "First steps".'] } })
    await turnBegins('elsewhere', 'Open the roadmap. fake:hang', undefined, { diagram: 'quay' })
    for (const chat of ['pressed', 'nobody', 'lesson', '']) {
      const refused = await asked(chat, [PACKS])
      expect([refused.status, refused.body.error], chat).toEqual([403, WINDOW_NOT_TYPED])
    }
    const other = await asked('elsewhere', [PACKS])
    expect([other.status, other.body.error]).toEqual([403, WINDOW_NOT_IN_THIS_DRAWING])
    expect(await toldSince(page)).toEqual([[]])
    for (const chat of ['pressed', 'lesson', 'elsewhere']) await turnEnds(chat)
    await closed(page)
  })

  it('takes the id of a chat as a text alone', async () => {
    for (const chat of [7, ['typed'], { id: 'typed' }, null]) {
      const odd = await asked(chat, [PACKS])
      expect([odd.status, odd.body.error], JSON.stringify(chat)).toEqual([400, '"chat" must be the id of the chat whose agent asks.'])
    }
  })

  it('refuses whole a list of a typed turn that holds anything beside its open, as it refuses the same list of a program, and no page is told', async () => {
    const page = await answeringPage(running.url, 'mill', { client: 'browser-typed04' })
    await turnBegins('beside', 'Open Settings and say so. fake:hang')
    const lists = [
      [{ type: 'toast', message: 'Settings are open' }, PACKS],
      [{ type: 'view', fit: 'all' }, PACKS],
      [{ type: 'factory', present: false }, PACKS],
    ]
    for (const actions of lists) {
      for (const chat of ['beside', undefined]) {
        const refused = await asked(chat, actions)
        expect([refused.status, refused.body.error], JSON.stringify([chat, actions])).toEqual([400, `actions[1] (open): ${OPEN_STANDS_ALONE}`])
      }
    }
    expect(await toldSince(page)).toEqual([[]])
    await turnEnds('beside')
    await closed(page)
  })

  it('holds no program that names no chat: each of the six windows is relayed as before, and a chat changes the view with no window as before', async () => {
    const page = await answeringPage(running.url, 'mill', { client: 'browser-typed05' })
    const opens = WINDOW_WORDS.map((what) => [{ type: 'open', what }])
    for (const actions of opens) expect((await asked(undefined, actions)).status, JSON.stringify(actions)).toBe(200)
    const flat = [{ type: 'view', mode: '2d' }]
    expect((await asked('nobody', flat)).status).toBe(200)
    expect(await toldSince(page)).toEqual([[...opens, flat]])
    await closed(page)
  })
})
