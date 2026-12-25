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
import { SWITCH_NOT_IN_THIS_DRAWING, SWITCH_NOT_TYPED, switchRefused } from './presentHold'

/**
 * The agent of a chat turns a switch of the page of the person only while it answers a message that the person
 * typed themselves, and only in the drawing that its chat is about (./presentHold.ts): the rule by its words,
 * then the view route of a real server with the stand-in agent and a stand-in page. A list that names no chat
 * is a program of the person and is not held.
 */

describe('the rule of a switch of the page: the message of the running turn says something that the person typed', () => {
  it('turns for words of the person in three scripts', () => {
    for (const typed of ['Make it light please', 'Сделай светлее', '明るくして']) expect(switchRefused(typed), typed).toBeNull()
  })

  it('says the sentence of a turn that nobody typed: no running turn, marks alone, an address alone, the words of the app alone', () => {
    const pressed = 'Explain this drawing'
    const none: Array<[string | null, string[]]> = [[null, []], ['…!?', []], ['https://example.com/dark', []], [pressed, [pressed]]]
    for (const [message, suggested] of none) expect(switchRefused(message, suggested), String(message)).toBe(SWITCH_NOT_TYPED)
    expect(switchRefused(`${pressed}, and make it dark`, [pressed])).toBeNull()
  })

  it('says both sentences in under 200 letters, so that the line of the chat holds each whole', () => {
    for (const sentence of [SWITCH_NOT_TYPED, SWITCH_NOT_IN_THIS_DRAWING]) {
      expect(sentence.startsWith('Not turned: the agent turns a switch of the page only ')).toBe(true)
      expect(sentence.length).toBeLessThan(200)
    }
  })

  it('is refused by a server that was started with no agents, as for a chat that nobody knows', () => {
    const service = noAgents(() => undefined as never)
    expect(service.switchRefused('anyone', 'forge')).toBe(SWITCH_NOT_TYPED)
  })
})

/* ------------------------------------------------------------------ over HTTP */

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-harness.mjs')
// The stand-in is asked by its stream, as an agent that goes on is: its word fake:hang then stays at work until the
// row lets the turn go.
const CONFIG = {
  default: 'fake',
  harnesses: [{ id: 'fake', name: 'Fake agent', program: process.execPath, args: [FAKE, '--chat-id', '{chatId}', '--system', '{systemPrompt}', '--session-id', '{session}'], stdin: 'prompt', output: 'claude-stream-json' }],
}

let root: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), `${TECH.temporary.written}-switch-typed-`))
  const appDir = path.join(root, 'app')
  const diagrams = path.join(root, 'diagrams')
  await mkdir(appDir, { recursive: true })
  await mkdir(diagrams, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  await writeFile(path.join(diagrams, 'agent.json'), JSON.stringify(CONFIG))
  running = await startServer({ dir: diagrams, port: 0, appDir })
  await running.workspace.create({ id: 'forge', name: 'Forge', ops: [{ op: 'addShape', concept: 'service', label: 'Anvil' }] })
  await running.workspace.create({ id: 'wharf', name: 'Wharf', ops: [{ op: 'addShape', concept: 'service', label: 'Winch' }] })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

async function call(method: string, pathname: string, body?: unknown): Promise<{ status: number; body: any }> {
  const response = await fetch(running.url + pathname, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}

const SWITCHES = [{ type: 'view', theme: 'light' }, { type: 'view', waits: false }, { type: 'view', spotlight: false }]
/** The list that a row sends to every page to end a count: a page that hears it first was told nothing before it. */
const MARK = [{ type: 'showAll' }]

/** What the view route of a drawing answers a list, as the tool of a chat sends it: the list and the id of the chat. */
const asked = (chat: unknown, actions: unknown[], drawing = 'forge') => call('POST', `/api/diagrams/${drawing}/ui`, { actions, ...(chat === undefined ? {} : { chat }) })

/** The lists that the page was told since it last read: the mark is sent, and the page reads up to it. */
async function toldSince(page: AnsweringPage): Promise<unknown[][]> {
  const marked = asked(undefined, MARK)
  const lists: unknown[][] = []
  for (let { actions } = await page.takes(); JSON.stringify(actions) !== JSON.stringify(MARK); { actions } = await page.takes()) lists.push(actions)
  await marked
  return lists
}

/** Resolves once the server has seen the page of the drawing close. */
async function closed(page: AnsweringPage): Promise<void> {
  page.close()
  while ((await call('GET', '/api/diagrams/forge/ui')).body.tabs > 0) await new Promise((resolve) => setTimeout(resolve, 10))
}

/** Starts a turn of the stand-in agent that stays at work until the row lets it go. */
async function turnBegins(chat: string, message: string, suggested?: string[], about: Record<string, unknown> = { diagram: 'forge' }): Promise<void> {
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

describe('the view route, asked for a switch of the page by the agent of a chat', () => {
  it('relays each switch of a turn that the person typed, and refuses it once that turn is over: no page is told', async () => {
    const page = await answeringPage(running.url, 'forge', { client: 'browser-swt01' })
    await turnBegins('typed', 'Make my page light. fake:hang')
    for (const action of SWITCHES) {
      const during = await asked('typed', [action])
      expect([during.status, during.body.actions], JSON.stringify(during.body)).toEqual([200, [action]])
    }
    expect(await toldSince(page)).toEqual(SWITCHES.map((action) => [action]))
    await turnEnds('typed')
    for (const action of SWITCHES) {
      const late = await asked('typed', [action])
      expect([late.status, late.body.error]).toEqual([403, SWITCH_NOT_TYPED])
    }
    expect(await toldSince(page)).toEqual([])
    await closed(page)
  })

  it('refuses it in a turn whose whole message the app wrote, for a chat that nobody knows and, in a sentence of its own, in another drawing', async () => {
    const page = await answeringPage(running.url, 'forge', { client: 'browser-swt02' })
    const pressed = 'Explain this drawing. fake:hang'
    await turnBegins('pressed', pressed, [pressed])
    await turnBegins('elsewhere', 'Make it dark. fake:hang', undefined, { diagram: 'wharf' })
    for (const chat of ['pressed', 'nobody', '']) {
      for (const action of SWITCHES) {
        const refused = await asked(chat, [action])
        expect([refused.status, refused.body.error], chat).toEqual([403, SWITCH_NOT_TYPED])
      }
    }
    const other = await asked('elsewhere', [SWITCHES[0]])
    expect([other.status, other.body.error]).toEqual([403, SWITCH_NOT_IN_THIS_DRAWING])
    expect(await toldSince(page)).toEqual([])
    await turnEnds('pressed')
    await turnEnds('elsewhere')
    await closed(page)
  })

  it('does not hold a list that names no chat: it is a program of the person', async () => {
    const page = await answeringPage(running.url, 'forge', { client: 'browser-swt03' })
    for (const action of SWITCHES) expect((await asked(undefined, [action])).status).toBe(200)
    expect(await toldSince(page)).toEqual(SWITCHES.map((action) => [action]))
    await closed(page)
  })
})
