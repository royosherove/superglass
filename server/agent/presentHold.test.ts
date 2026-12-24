import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { STYLE_FILE } from '../../src/api/agentStyle'
import { TECH } from '../../src/name.mjs'
import { startServer } from '../app'
import type { RunningServer } from '../app'
import { presentRefused } from './presentHold'

/**
 * The agent of a chat starts a presentation only while it answers a message that the person typed themselves,
 * and only in the drawing that its chat is about (./presentHold.ts): the rule by its words, then the view route of a real server with the stand-in agent.
 */

const NOT_STARTED = 'Not started: the agent starts a presentation only while it answers a message that the person typed themselves. Do not try again in this turn. Tell the person that they can ask you for a presentation in a message of their own.'
const NOT_IN_THIS_DRAWING = 'Not started: the agent starts a presentation only in the drawing that its chat is about. Do not try again in this turn. Tell the person to open that drawing and ask there.'

describe('the rule: the message of the running turn says something that the person typed', () => {
  it('opens for words of the person in any tongue, and asks for no word of any', () => {
    for (const typed of ['Present this as slides', 'next', 'weiter', 'la suivante', '次へ', 'дальше', '3']) expect(presentRefused(typed), typed).toBeNull()
  })

  it('no running turn is no ask', () => {
    expect(presentRefused(null)).toBe(NOT_STARTED)
  })

  it('a message that says nothing opens nothing: marks alone, an address alone', () => {
    for (const nothing of ['', '   ', '…!?', '-> ->', 'https://example.com/present', 'www.example.com/slides']) expect(presentRefused(nothing), nothing).toBe(NOT_STARTED)
  })

  it('words that the app wrote into the message box are not the person typing: a suggestion that was only sent opens nothing', () => {
    const suggestion = 'Present this drawing step by step'
    expect(presentRefused(suggestion, [suggestion])).toBe(NOT_STARTED)
    expect(presentRefused(`${suggestion} https://example.com/a`, [suggestion])).toBe(NOT_STARTED)
    // What the person typed before or after the app's words asks as it always did.
    expect(presentRefused(`${suggestion}, please`, [suggestion])).toBeNull()
  })

  it('naming words as the app’s only ever closes the rule: a stretch taken out of an address leaves no word of the person', () => {
    expect(presentRefused('https://example.com/present', ['example.com/'])).toBe(NOT_STARTED)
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
let base: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), `${TECH.temporary.written}-present-hold-`))
  const appDir = path.join(root, 'app')
  const diagrams = path.join(root, 'diagrams')
  await mkdir(appDir, { recursive: true })
  await mkdir(diagrams, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  await writeFile(path.join(diagrams, 'agent.json'), JSON.stringify(CONFIG))
  running = await startServer({ dir: diagrams, port: 0, appDir })
  await running.workspace.create({ id: 'flow', name: 'Flow', ops: [{ op: 'addShape', concept: 'service', label: 'API' }] })
  await running.workspace.create({ id: 'other', name: 'Other', ops: [{ op: 'addShape', concept: 'service', label: 'API' }] })
  base = running.url
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

async function call(method: string, pathname: string, body?: unknown): Promise<{ status: number; body: any }> {
  const response = await fetch(base + pathname, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}

/** What the view route of a drawing answers a list from the agent of a chat, as its tool sends it: the list and the chat's id. */
const asAgent = (chat: string | undefined, action: Record<string, unknown>, drawing = 'flow') => call('POST', `/api/diagrams/${drawing}/ui`, { actions: [{ type: 'factory', ...action }], ...(chat === undefined ? {} : { chat }) })

/** Starts a turn of the stand-in agent that stays at work until the test lets it go: no pause of the stand-in is the time a test has. */
async function turnBegins(chat: string, message: string, suggested?: string[]): Promise<void> {
  const started = await call('POST', `/api/agent/chats/${chat}/turns`, { diagram: 'flow', message, harness: 'fake', ...(suggested ? { suggested } : {}) })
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

describe('the view route, asked by the agent of a chat', () => {
  it('starts a presentation in a turn that the person typed, and refuses it once that turn is over', async () => {
    await turnBegins('typed', 'Walk me through it. fake:hang')
    const during = await asAgent('typed', { present: true })
    expect(during.status, JSON.stringify(during.body)).toBe(200)
    expect(during.body.actions).toEqual([{ type: 'factory', present: true }])
    await turnEnds('typed')
    const late = await asAgent('typed', { present: true })
    expect([late.status, late.body.error]).toEqual([403, NOT_STARTED])
  })

  it('refuses it in a turn whose whole message the app wrote, and for a chat that nobody knows', async () => {
    const pressed = 'Present this drawing. fake:hang'
    await turnBegins('pressed', pressed, [pressed])
    const during = await asAgent('pressed', { present: true, slide: 2 })
    expect([during.status, during.body.error]).toEqual([403, NOT_STARTED])
    await turnEnds('pressed')
    const unknown = await asAgent('nobody', { present: true })
    expect([unknown.status, unknown.body.error]).toEqual([403, NOT_STARTED])
  })

  it('starts one only in the drawing that its chat is about: another drawing is refused in a sentence of its own, and a slide and an end stay free there', async () => {
    await turnBegins('elsewhere', 'Walk me through it. fake:hang')
    const other = await asAgent('elsewhere', { present: true }, 'other')
    const own = await asAgent('elsewhere', { present: true })
    expect([other.status, other.body.error]).toEqual([403, NOT_IN_THIS_DRAWING])
    expect(own.status, JSON.stringify(own.body)).toBe(200)
    for (const free of [{ slide: 'next' }, { present: false }]) expect((await asAgent('elsewhere', free, 'other')).status, JSON.stringify(free)).toBe(200)
    await turnEnds('elsewhere')
  })

  it('a chat about a tutorial starts no presentation and changes no style guide: both are held to a chat about a drawing', async () => {
    const started = await call('POST', '/api/agent/chats/lesson/turns', { tutorial: { lines: ['The tutorial "First steps".'] }, message: 'Change the style guide, then walk me through it. fake:hang', harness: 'fake' })
    expect(started.status, JSON.stringify(started.body)).toBe(202)
    const present = await asAgent('lesson', { present: true })
    expect([present.status, present.body.error]).toEqual([403, NOT_STARTED])
    const style = await call('PUT', '/api/agent/style', { text: 'Blue for stores.', chat: 'lesson' })
    expect([style.status, style.body.code]).toEqual([403, 'style-not-asked'])
    expect(await readFile(path.join(root, 'diagrams', STYLE_FILE), 'utf8').catch(() => null)).toBeNull()
    await turnEnds('lesson')
  })

  it('never holds a slide that is turned or a presentation that is ended, nor a program that names no chat', async () => {
    for (const free of [{ slide: 'next' }, { slide: 3 }, { present: false }]) expect((await asAgent('nobody', free)).status, JSON.stringify(free)).toBe(200)
    expect((await asAgent(undefined, { present: true })).status).toBe(200)
  })

  it('takes the id of a chat as a text alone', async () => {
    const odd = await call('POST', '/api/diagrams/flow/ui', { actions: [{ type: 'factory', present: true }], chat: { id: 'typed' } })
    expect([odd.status, odd.body.error]).toEqual([400, '"chat" must be the id of the chat whose agent asks.'])
  })
})
