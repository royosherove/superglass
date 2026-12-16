import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { noAnswerWords } from '../../src/api/agentAnswer'
import { startServer } from '../app'
import type { RunningServer } from '../app'
import { fileOf } from './kept'

/**
 * A turn that the agent ends without a word to the person, from the message to the kept chat: the chat's
 * events, the chat read back, its file, and the message after it. The stand-in agent (fake-harness.mjs) plays
 * the turn: no real agent is asked.
 */
const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-harness.mjs')
const CONFIG = {
  default: 'fake',
  harnesses: [{ id: 'fake', name: 'Fake agent', program: process.execPath, args: [FAKE, '--system', '{systemPrompt}', '--session-id', '{session}'], resumeArgs: [FAKE, '--resume', '{session}'], stdin: 'prompt', output: 'claude-stream-json' }],
}

/** What the stand-in's script does: five calls, of which three are refused and none changes anything; with "changed", one more that does. */
const SENTENCE = noAnswerWords({ steps: 5, failed: 3, changed: false })
const SENTENCE_OF_A_CHANGE = noAnswerWords({ steps: 6, failed: 3, changed: true })

let root: string
let diagrams: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-answer-'))
  const appDir = path.join(root, 'app')
  diagrams = path.join(root, 'diagrams')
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

interface Sent {
  event: string
  data: any
}

const chatAt = (chatId: string): string => `${running.url}/api/agent/chats/${chatId}`

/** Sends a message to a chat and returns every event of its turn after the server's greeting, `done` last. */
async function turn(chatId: string, message: string): Promise<Sent[]> {
  const stop = new AbortController()
  const stream = await fetch(`${chatAt(chatId)}/events`, { signal: stop.signal })
  const reader = (stream.body as ReadableStream<Uint8Array>).getReader()
  const decoder = new TextDecoder()
  const started = await fetch(`${chatAt(chatId)}/turns`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ diagram: 'flow', message }) })
  expect(started.status).toBe(202)
  let text = ''
  while (!/^event: done$/m.test(text)) {
    const { done, value } = await reader.read()
    if (done) throw new Error('The event stream ended before the turn did.')
    text += decoder.decode(value, { stream: true })
  }
  stop.abort()
  const blocks = text.split('\n\n').filter((block) => block.includes('event: '))
  const events = blocks.map((block) => ({ event: /^event: (.*)$/m.exec(block)?.[1] ?? '', data: JSON.parse(/^data: (.*)$/m.exec(block)?.[1] ?? 'null') }))
  return events.filter((sent) => sent.event !== 'hello')
}

const lastTurn = async (chatId: string): Promise<Record<string, any>> => ((await (await fetch(chatAt(chatId))).json()) as { turns: Array<Record<string, any>> }).turns.at(-1) ?? {}

/** The turns of a chat's file once it holds `turns` of them: one line each, under the line of the chat itself. */
const keptTurns = (chatId: string, turns: number): Promise<Array<Record<string, any>>> =>
  vi.waitFor(async () => {
    const lines = (await readFile(path.join(diagrams, '.chats', fileOf(chatId)), 'utf8')).trimEnd().split('\n').slice(1)
    expect(lines).toHaveLength(turns)
    return lines.map((line) => JSON.parse(line) as Record<string, any>)
  }, 10_000)

describe('a turn that the agent ends without a word to the person, having changed nothing', () => {
  it('ends for the chat with its steps, one error that is the app\'s sentence of what the turn did, and done as a turn that did not finish', async () => {
    const events = await turn('answer-1', 'fake:wordless add what is missing')
    expect(events.map((sent) => sent.event)).toEqual(['began', 'activity', 'activity', 'activity', 'activity', 'activity', 'error', 'done'])
    expect(events.filter((sent) => sent.event === 'activity').map((sent) => sent.data.kind)).toEqual(['read', 'read', 'other', 'other', 'other'])
    expect(events.at(-2)?.data).toMatchObject({ message: SENTENCE, cause: 'unknown' })
    expect(events.at(-1)?.data).toMatchObject({ ok: false })
    expect(events.at(-1)?.data).not.toHaveProperty('stopped')
  })

  it('is read back, and kept in the chat\'s file, as a turn that did not finish: the sentence as its error, its lines, and no text', async () => {
    const said = await lastTurn('answer-1')
    expect(said).toMatchObject({ done: true, ok: false, error: SENTENCE, text: '' })
    expect(said).not.toHaveProperty('stopped')
    expect(said.activity).toHaveLength(5)
    const [kept] = await keptTurns('answer-1', 1)
    expect(kept).toMatchObject({ ok: false, error: SENTENCE })
    expect(kept).not.toHaveProperty('stopped')
    expect(kept.items).toEqual(said.items)
    expect(kept.items.map((item: { type: string }) => item.type)).toEqual(['activity', 'activity', 'activity', 'activity', 'activity'])
  })

  it('the next message of the same chat is answered', async () => {
    const events = await turn('answer-1', 'fake:hello again')
    expect(events.filter((sent) => sent.event === 'error')).toEqual([])
    expect(events.at(-1)?.data).toMatchObject({ ok: true })
    expect(await lastTurn('answer-1')).toMatchObject({ turn: 2, done: true, ok: true, text: 'Hello from the fake agent.' })
    expect(await keptTurns('answer-1', 2)).toMatchObject([{ ok: false, error: SENTENCE }, { ok: true }])
  })
})

describe('a turn that the agent ends without a word to the person, having changed something', () => {
  it('ends well for the chat: its steps, the app\'s sentence as the answer, no error, and done as a turn that finished', async () => {
    const events = await turn('answer-2', 'fake:wordless changed')
    expect(events.map((sent) => sent.event)).toEqual(['began', 'activity', 'activity', 'activity', 'activity', 'activity', 'activity', 'text', 'done'])
    expect(events.at(-2)?.data).toMatchObject({ delta: SENTENCE_OF_A_CHANGE })
    expect(events.at(-1)?.data).toMatchObject({ ok: true })
  })

  it('is read back, and kept in the chat\'s file, as an answered turn whose text is the sentence', async () => {
    const said = await lastTurn('answer-2')
    expect(said).toMatchObject({ done: true, ok: true, text: SENTENCE_OF_A_CHANGE })
    expect(said).not.toHaveProperty('error')
    const [kept] = await keptTurns('answer-2', 1)
    expect(kept).toMatchObject({ ok: true })
    expect(kept).not.toHaveProperty('error')
    expect(kept.items).toEqual(said.items)
    expect(kept.items.at(-1)).toEqual({ type: 'text', text: SENTENCE_OF_A_CHANGE })
  })
})
