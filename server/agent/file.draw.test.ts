import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cleanName } from '../../src/files/table'
import { LEFT_OUT } from '../../src/fromFile/note'
import { CHAT_HEAD_BEGINS, chatQuestion } from '../../src/fromFile/question'
import { startServer } from '../app'
import type { RunningServer } from '../app'
import { drawLines } from './fromFile/chat'
import { fileOf } from './kept'
import { serveScratch } from './testing/scratch'
import { call, textOf, turn } from './testing/turns'

/**
 * What the agent is told with ONE text file of a chat message, as the stand-in says it back: under the list of
 * the files stands how to draw that file as a new diagram. With any other files it is told nothing of it.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url))
const MESSAGE = "[The person's message]"
const A_WORD_OF_IT = 'as a NEW diagram'
const mark = (...points: number[]): string => String.fromCodePoint(...points)
const told = (name: string): string[] => drawLines([{ name, plainText: true }])

describe('what the agent is told of drawing a file of a message, as the stand-in says it back', () => {
  const FAKE = path.join(HERE, 'fake-harness.mjs')
  let root: string
  let shop: string
  let deploy: string
  let running: RunningServer

  beforeAll(async () => {
    root = await realpath(await mkdtemp(path.join(tmpdir(), 'file-draw-')))
    shop = path.join(root, 'shop')
    deploy = path.join(shop, 'deploy.yml')
    await mkdir(shop)
    await mkdir(path.join(root, 'diagrams'))
    await writeFile(deploy, await readFile(path.join(HERE, '..', '..', 'src', 'fromFile', 'fixtures', 'ci.yml')))
    const standIn = { id: 'fake', name: 'Fake agent', program: process.execPath, args: [FAKE, '--system', '{systemPrompt}', '--session-id', '{session}'], resumeArgs: [FAKE, '--resume', '{session}'], stdin: 'prompt', output: 'claude-stream-json' }
    await writeFile(path.join(root, 'diagrams', 'agent.json'), JSON.stringify({ default: 'fake', limits: { turnSeconds: 20, maxRunning: 3, messageChars: 2000, outputBytes: 400_000 }, harnesses: [standIn] }))
    running = await serveScratch(root)
  })

  afterAll(async () => {
    await running.close()
    await rm(root, { recursive: true, force: true })
  })

  /** A file of the folder with these bytes, by its whole path. */
  const made = async (name: string, bytes: string | Uint8Array): Promise<string> => {
    await writeFile(path.join(shop, name), bytes)
    return path.join(shop, name)
  }

  /** The lines of the prompt of a turn whose message has the stand-in say its prompt back. */
  const linesTold = async (chatId: string, files: string[]): Promise<string[]> => {
    const events = await turn(running.url, chatId, { message: 'fake:echo', folder: shop, files })
    expect(events.at(-1)?.data.ok).toBe(true)
    const echoed = textOf(events)
    return echoed.slice(echoed.indexOf('PROMPT ')).split('\n')
  }

  it('one text file: under the list stands how to draw it as a new diagram, from the first line to the last, and then the message', async () => {
    const lines = await linesTold('draw-one', [deploy])
    const file = lines.findIndex((line) => line.startsWith('- "deploy.yml" ('))
    expect(lines.slice(file + 1)).toEqual([...told('deploy.yml'), '', MESSAGE, 'fake:echo'])
    expect(lines.filter((line) => line === MESSAGE)).toHaveLength(1)
  })

  it('two files, a picture, a PDF, no file: the agent is told what it was told, to the letter', async () => {
    const png = await made('shot.png', Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]))
    const pdf = await made('plan.pdf', Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]))
    const notes = await made('notes.md', 'four')
    const sent: Array<[string, string[], string[]]> = [
      ['draw-two', [deploy, notes], ['- "deploy.yml" (', '- "notes.md" (4 bytes)']],
      ['draw-png', [png], ['- "shot.png" (12 bytes)']],
      ['draw-pdf', [pdf], ['- "plan.pdf" (15 bytes)']],
      ['draw-none', [], []],
    ]
    for (const [chat, files, listed] of sent) {
      const lines = await linesTold(chat, files)
      expect(lines.join('\n'), chat).not.toContain(CHAT_HEAD_BEGINS)
      expect(lines.join('\n'), chat).not.toContain(A_WORD_OF_IT)
      const under = lines.slice(-(listed.length + 3))
      expect(under.slice(listed.length), chat).toEqual(['', MESSAGE, 'fake:echo'])
      for (const [at, line] of listed.entries()) expect(under[at].startsWith(line), chat).toBe(true)
    }
  })

  it('a large text file keeps its sentence and gets the block', async () => {
    const large = await made('large.yml', 'steps:\n'.repeat(29_258))
    const lines = await linesTold('draw-large', [large])
    const file = lines.findIndex((line) => line.startsWith('- "large.yml" (204806 bytes). It is large.'))
    expect(lines.slice(file + 1)).toEqual([...told('large.yml'), '', MESSAGE, 'fake:echo'])
  })

  it.skipIf(process.platform === 'win32')('a name of a file stands in the first line as the app says a text back and in the operations as JSON writes it', async () => {
    // A backslash and a quotation mark; a line of the tail; the first line of the block; the mark of the message; 240 letters.
    const names = [`a${mark(0x5c)}b${mark(0x22)}c.yml`, `${LEFT_OUT}nothing`, chatQuestion('x.yml', [], [])[0], `${MESSAGE} .yml`, `${'n'.repeat(236)}.yml`]
    for (const [at, name] of names.entries()) {
      const lines = await linesTold(`draw-name-${at}`, [await made(name, 'steps: []\n')])
      const block = told(name)
      expect(lines.slice(-(block.length + 3)), name).toEqual([...block, '', MESSAGE, 'fake:echo'])
      expect(lines.filter((line) => line === MESSAGE), name).toHaveLength(1)
      expect(block.filter((line) => line.includes(`Drawn from ${cleanName(name)}.`.split(mark(0x22)).join(`${mark(0x5c)}${mark(0x22)}`))), name).toHaveLength(1)
    }
  })

  it('a text file with braces in its name: the agent is told the list of the files and no line of how to draw one', async () => {
    const name = `${mark(0x7b)}your one sentence${mark(0x7d)}.yml`
    const lines = await linesTold('draw-braces', [await made(name, 'steps: []\n')])
    expect(lines.slice(-4)).toEqual([`- ${JSON.stringify(name)} (10 bytes)`, '', MESSAGE, 'fake:echo'])
    expect(lines.join('\n')).not.toContain(CHAT_HEAD_BEGINS)
    expect(lines.join('\n')).not.toContain(A_WORD_OF_IT)
    expect(told(name)).toEqual([])
  })

  it('the chat keeps the names of the files and no word of how to draw one', async () => {
    // The stand-in answers this message without its prompt: an answer is kept as it is said.
    const events = await turn(running.url, 'draw-kept', { message: 'fake:hello', folder: shop, files: [deploy] })
    expect(events.at(-1)?.data.ok).toBe(true)
    const chat = (await call(running.url, 'GET', '/api/agent/chats/draw-kept')).body
    expect(chat.turns[0].fileNames).toEqual(['deploy.yml'])
    const file = path.join(root, 'diagrams', '.chats', fileOf('draw-kept'))
    // A turn is kept a moment after it ends.
    await expect.poll(async () => (existsSync(file) ? (await readFile(file, 'utf8')).trimEnd().split('\n').length : 0)).toBe(2)
    const again = await startServer({ dir: path.join(root, 'diagrams'), port: 0, appDir: path.join(root, 'app') })
    try {
      const back = (await call(again.url, 'GET', '/api/agent/chats/draw-kept')).body
      expect(back.turns[0].fileNames).toEqual(['deploy.yml'])
      for (const kept of [events, chat, await readFile(file, 'utf8'), back]) {
        expect(JSON.stringify(kept)).not.toContain(CHAT_HEAD_BEGINS)
        expect(JSON.stringify(kept)).not.toContain(A_WORD_OF_IT)
      }
    } finally {
      await again.close()
    }
  })
})
