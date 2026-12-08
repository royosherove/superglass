import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../app'
import type { RunningServer } from '../app'

/**
 * The agent's reach to the web over HTTP, as the chat asks for it (docs/agent.md, "The web"): what the list of
 * harnesses says, what a turn's "web" may be, and the chat's line for a page the agent read. The stand-in agent
 * (fake-harness.mjs) answers in every turn: no real agent is asked and no address is fetched. Its recipe comes
 * from a config file, so it is given no web: the command of the one recipe that is, Claude Code's, is held
 * argument for argument in ./web.test.ts, and never started.
 */
const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-harness.mjs')
const CONFIG = {
  default: 'fake',
  harnesses: [{ id: 'fake', name: 'Fake agent', program: process.execPath, args: [FAKE, '--system', '{systemPrompt}', '--session-id', '{session}'], resumeArgs: [FAKE, '--resume', '{session}'], stdin: 'prompt', output: 'claude-stream-json' }],
}

let root: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-web-'))
  const appDir = path.join(root, 'app')
  const diagrams = path.join(root, 'diagrams')
  await mkdir(appDir, { recursive: true })
  await mkdir(diagrams, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  await writeFile(path.join(diagrams, 'agent.json'), JSON.stringify(CONFIG))
  running = await startServer({ dir: diagrams, port: 0, appDir })
  await running.workspace.create({ id: 'flow', name: 'Flow', ops: [{ op: 'addShape', concept: 'service', label: 'API' }] })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

interface Answer {
  status: number
  body: any
}

async function call(method: string, pathname: string, body?: unknown): Promise<Answer> {
  const response = await fetch(running.url + pathname, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}

const send = (chatId: string, body: Record<string, unknown>): Promise<Answer> => call('POST', `/api/agent/chats/${chatId}/turns`, { diagram: 'flow', ...body })

/** The chat's last turn, once it is over. */
async function ended(chatId: string): Promise<{ text: string; activity: Array<{ line: string; kind: string }> }> {
  const deadline = Date.now() + 15_000
  for (;;) {
    const chat = await call('GET', `/api/agent/chats/${chatId}`)
    if (chat.status === 200 && chat.body.running === null) return chat.body.turns.at(-1)
    if (Date.now() > deadline) throw new Error(`Timed out waiting for chat ${chatId} to finish.`)
    await new Promise((resolve) => setTimeout(resolve, 40))
  }
}

describe('GET /api/agent/harnesses and the web', () => {
  it('says which agent a turn may ask the web for: Claude Code alone, and no recipe of a config file', async () => {
    const { status, body } = await call('GET', '/api/agent/harnesses')
    expect(status).toBe(200)
    expect(body.configError).toBeUndefined()
    expect(body.default).toBe('fake')
    const given = Object.fromEntries(body.harnesses.map((harness: { id: string; web?: true }) => [harness.id, harness.web]))
    expect(given).toEqual({ fake: undefined, claude: true, kiro: undefined, codex: undefined, gemini: undefined })
  })
})

describe('the "web" of a turn', () => {
  it.each([['everything'], ['LINKS'], [''], [7], [true], [['links']], ['--dangerously-skip-permissions']])('a stand the server does not know is refused and nothing is started: %j', async (web) => {
    const chatId = `web-stranger-${String(typeof web)}-${String(web).length}`
    const { status, body } = await send(chatId, { message: 'fake:started https://example.com/', web })
    expect(status).toBe(400)
    expect(body).toEqual({ error: '"web" must be "links" (the addresses in the message), "web" (the whole web) or "none".', code: 'unknown-web', harness: 'fake' })
    expect((await call('GET', `/api/agent/chats/${chatId}`)).status).toBe(404)
  })

  it.each([['links'], ['web']])('"%s" is refused for an agent that is given no web, by its name, and nothing is started', async (web) => {
    const { status, body } = await send(`web-none-${web}`, { message: 'fake:started https://example.com/', web })
    expect(status).toBe(400)
    expect(body).toEqual({ error: 'Fake agent is given no web by this server: leave "web" out, or send "none".', code: 'unknown-web', harness: 'fake' })
    expect((await call('GET', `/api/agent/chats/web-none-${web}`)).status).toBe(404)
  })

  it('a turn about a tutorial takes no web', async () => {
    const { status, body } = await call('POST', '/api/agent/chats/web-tutorial/turns', { tutorial: { lines: ['Tutorial: Build a story.'] }, message: 'fake:tutorial', web: 'links' })
    expect(status).toBe(400)
    expect(body).toEqual({ error: 'A turn about a tutorial is answered in words, with no web: leave "web" out, or send "none".', code: 'unknown-web', harness: 'fake' })
  })

  it('"none", and a request that names no stand, are answered as they always were: the agent\'s command is its own, and it is told that it has no web', async () => {
    for (const [chatId, more] of [['web-left-out', {}], ['web-none', { web: 'none' }], ['web-null', { web: null }]] as Array<[string, Record<string, unknown>]>) {
      const started = await send(chatId, { message: 'fake:started https://example.com/', ...more })
      expect(started.status, JSON.stringify(started.body)).toBe(202)
      const { text } = await ended(chatId)
      const args = JSON.parse(/^ARGS (.*)$/m.exec(text)?.[1] ?? '[]') as string[]
      expect(args.slice(0, 2)).toEqual(['--system', '…'])
      expect(args.slice(2, 3)).toEqual(['--session-id'])
      expect(args).toHaveLength(4)
      expect(text).not.toMatch(/WebFetch|WebSearch|example\.com/)
    }
  })
})

describe('the chat\'s line for a page', () => {
  it('each page the agent read is a line of the chat, by its address', async () => {
    expect((await send('web-read', { message: 'fake:link read https://example.com/post?page=2 and <https://docs.example.org/a>' })).status).toBe(202)
    const turn = await ended('web-read')
    expect(turn.activity).toEqual([
      { line: 'Read the page https://example.com/post?page=2', kind: 'read' },
      { line: 'Read the page https://docs.example.org/a', kind: 'read' },
    ])
    expect(turn.text).toBe('Read 2 of the pages you linked.')
  })

  it('a page that was refused is a line that says so, with the reason', async () => {
    expect((await send('web-refused', { message: 'fake:link refused https://other.example/' })).status).toBe(202)
    const turn = await ended('web-refused')
    expect(turn.activity).toEqual([{ line: 'This did not work: read the page https://other.example/ (Permission to use WebFetch has been denied.)', kind: 'other' }])
  })
})
