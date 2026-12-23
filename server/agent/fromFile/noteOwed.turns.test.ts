import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { leftNoNote } from '../../../src/fromFile/words'
import { startServer } from '../../app'
import type { RunningServer } from '../../app'
import { fileOf } from '../kept'
import { serveScratch } from '../testing/scratch'
import { call, turn } from '../testing/turns'
import type { Sent } from '../testing/turns'
import { STAND_INS_ALONE } from './testing'

/**
 * THE LINE OF A TURN THAT DREW THE FILE OF ITS MESSAGE AND LAID NO NOTE, FROM END TO END: a real server, a
 * message with files, and the stand-in agent that draws the recording of deploy.yml with the operations it was
 * told to end on (`drawfile`) or without them (`drawbare`).
 */

const HERE = import.meta.dirname
const FILE = 'deploy.yml'
/** The line with the name of the stand-in that answers, as STAND_INS_ALONE names it. */
const NO_NOTE = leftNoNote('Fake agent')
const CREATED = 'Created the diagram'

interface Line {
  line?: string
  diagram?: string
}

const linesOf = (events: Sent[]): Line[] => events.filter((sent) => sent.event === 'activity').map((sent) => sent.data)
const saidIn = (lines: Line[]): Line[] => lines.filter((one) => one.line === NO_NOTE)
/** The lines of a note that every turn of a chat holds, as the chat is read back. */
const kept = async (base: string, chat: string): Promise<Line[][]> => (await call(base, 'GET', `/api/agent/chats/${chat}`)).body.turns.map((one: { items: Line[] }) => saidIn(one.items))

describe('the line of a turn that drew the one text file of its message and laid no note', () => {
  let root: string
  let quay: string
  let running: RunningServer

  const lies = async (name: string, bytes: string | Uint8Array): Promise<string> => {
    await writeFile(path.join(quay, name), bytes)
    return path.join(quay, name)
  }
  const ask = (chat: string, message: string, files: string[]): Promise<Sent[]> => turn(running.url, chat, { message, folder: quay, files })

  beforeAll(async () => {
    root = await realpath(await mkdtemp(path.join(tmpdir(), 'note-owed-')))
    quay = path.join(root, 'quay')
    await mkdir(quay)
    await mkdir(path.join(root, 'diagrams'))
    await lies(FILE, await readFile(path.join(HERE, '..', '..', '..', 'src', 'fromFile', 'draft', 'fixtures', FILE)))
    await writeFile(path.join(root, 'diagrams', 'agent.json'), JSON.stringify(STAND_INS_ALONE))
    running = await serveScratch(root)
  })

  afterAll(async () => {
    await running.close()
    await rm(root, { recursive: true, force: true })
  })

  it('says nothing of a note where the agent laid it', async () => {
    const events = await ask('quay-noted', 'fake:drawfile', [path.join(quay, FILE)])
    expect(events.at(-1)?.data.ok).toBe(true)
    expect(linesOf(events).filter((one) => one.line?.startsWith(CREATED))).toHaveLength(1)
    expect(linesOf(events).filter((one) => one.line?.includes('note'))).toEqual([])
  })

  it('says the line once where the agent laid none: after the line of the new diagram, before the end of the turn, with no id', async () => {
    const events = await ask('quay-bare', 'fake:drawbare', [path.join(quay, FILE)])
    expect(events.at(-1)).toMatchObject({ event: 'done', data: { ok: true } })
    const lines = linesOf(events)
    expect(NO_NOTE).toBe('Fake agent left no note on the new drawing of what it left out.')
    expect(saidIn(lines)).toHaveLength(1)
    expect(saidIn(lines)[0]).toMatchObject({ kind: 'other' })
    expect(saidIn(lines)[0]).not.toHaveProperty('diagram')
    const created = lines.findIndex((one) => one.line?.startsWith(CREATED))
    expect(created).toBeGreaterThanOrEqual(0)
    expect(lines[created].diagram).toBe('deploy-yml-as-it-is-today-2')
    expect(lines.findIndex((one) => one.line === NO_NOTE)).toBeGreaterThan(created)
    expect(events.findIndex((sent) => sent.data.line === NO_NOTE)).toBeLessThan(events.length - 1)
  })

  it('keeps the line once in the items of that turn, as the chat is read back and on a server started anew', async () => {
    expect(await kept(running.url, 'quay-bare')).toEqual([[{ type: 'activity', line: NO_NOTE, kind: 'other' }]])
    // A turn is kept a moment after it ends.
    const file = path.join(root, 'diagrams', '.chats', fileOf('quay-bare'))
    await expect.poll(async () => (existsSync(file) ? (await readFile(file, 'utf8')).trimEnd().split('\n').length : 0)).toBe(2)
    const again = await startServer({ dir: path.join(root, 'diagrams'), port: 0, appDir: path.join(root, 'app') })
    try {
      expect(await kept(again.url, 'quay-bare')).toEqual([[{ type: 'activity', line: NO_NOTE, kind: 'other' }]])
    } finally {
      await again.close()
    }
  })

  it('says nothing where a diagram was made and the turn was told of no file to draw: no file, a PDF, two text files', async () => {
    const pdf = await lies('cranes.pdf', Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]))
    const sent: Array<[chat: string, files: string[]]> = [
      ['quay-none', []],
      ['quay-pdf', [pdf]],
      ['quay-two', [path.join(quay, FILE), await lies('moorings.md', 'Bollard nine is loose.')]],
    ]
    for (const [chat, files] of sent) {
      const events = await ask(chat, 'fake:create', files)
      expect(events.at(-1)?.data.ok, chat).toBe(true)
      expect(linesOf(events).filter((one) => one.line?.startsWith(CREATED) && one.diagram !== undefined), chat).toHaveLength(1)
      expect(saidIn(linesOf(events)), chat).toEqual([])
    }
  })

  it('says nothing where the turn had the one text file and made no diagram', async () => {
    const events = await ask('quay-hello', 'fake:hello', [path.join(quay, FILE)])
    expect(events.at(-1)?.data.ok).toBe(true)
    expect(linesOf(events).filter((one) => one.diagram !== undefined)).toEqual([])
    expect(saidIn(linesOf(events))).toEqual([])
  })

  it('says it once in each of two such turns of one chat, and the chat read back holds it twice', async () => {
    for (const _ of [1, 2]) {
      const events = await ask('quay-twice', 'fake:drawbare', [path.join(quay, FILE)])
      expect(events.at(-1)?.data.ok).toBe(true)
      expect(saidIn(linesOf(events))).toHaveLength(1)
    }
    expect((await kept(running.url, 'quay-twice')).map((lines) => lines.length)).toEqual([1, 1])
  })
})
