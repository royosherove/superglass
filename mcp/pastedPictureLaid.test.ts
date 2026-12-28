import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ArchClient } from '../cli/client'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { storedFiles } from '../server/files'
import { fileWords } from '../src/files/words'
import { EXPLAIN_LIMITS } from '../src/model/explanationRead'
import type { ArchDocument, NodeItem } from '../src/model/types'
import { LIMITS, parseDocument, serializeDocument } from '../src/model/validate'
import { Backend } from './backend'
import { PASTED } from './pastedPictureLaid'
import { createMcpServer } from './server'

/**
 * A picture of the chat in a drawing: the tools of a chat take the place of a pasted picture (the number of its
 * message, its place in it) where an operation takes a picture. On a real Superglass server whose every agent is
 * the stand-in, with pictures sent to its chat as a script sends them; what the tools ask is counted at the client.
 */

const FAKE = fileURLToPath(new URL('../server/agent/fake-harness.mjs', import.meta.url))
const CHAT = 'quarry-1'
const OTHER = 'quarry-2'
const TWO_AGENTS = 'quarry-3'
const sha = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

let drawn = 0
/** The head of a PNG that says a size, and filling that no other picture of this file has. */
function png(width = 640, height = 320, size = 200): Buffer {
  const bytes = Buffer.alloc(size, 0x41)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)
  bytes.writeUInt32BE(++drawn, size - 4)
  return bytes
}

interface Answer {
  refused: boolean
  text: string
}
type Call = (tool: string, args: Record<string, unknown>) => Promise<Answer>

/** One server with its chats: what it keeps, and the tools as a chat's own process has them. */
interface Yard {
  running: RunningServer
  workspace: string
  /** The tools of a process that was told `chat`, or none. */
  tools: (chat?: string) => Promise<Call>
  /** Sends a message with pictures to a chat and answers its number. */
  paste: (pictures: readonly Buffer[], chat?: string, harness?: string) => Promise<number>
  /** The chat's working folder, as the stand-in wrote down where it stood. */
  workdir: () => Promise<string>
  close: () => Promise<void>
}

async function yardWith(maxFiles?: number): Promise<Yard> {
  const root = await mkdtemp(path.join(tmpdir(), 'mcp-pasted-laid-'))
  const standIn = { program: process.execPath, args: [FAKE, '--system', '{systemPrompt}', '--session-id', '{session}'], stdin: 'prompt', output: 'claude-stream-json', env: { FAKE_PIDS: path.join(root, 'pids.json') } }
  const agentConfig = path.join(root, 'agents.json')
  await writeFile(agentConfig, JSON.stringify({ default: 'fake', harnesses: ['fake', 'claude', 'kiro', 'codex', 'gemini'].map((id) => ({ id, name: `Stand-in for ${id}`, ...standIn })) }))
  await mkdir(path.join(root, 'page'))
  await writeFile(path.join(root, 'page', 'index.html'), '<!doctype html><title>Superglass</title>')
  const workspace = path.join(root, 'workspace')
  const running = await startServer({ dir: workspace, port: 0, watch: false, appDir: path.join(root, 'page'), agentConfig, ...(maxFiles === undefined ? {} : { maxFiles }) })
  const backend = new Backend({ server: running.url, env: {} })
  const clients: Client[] = []
  await running.workspace.create({ id: 'talk', name: 'Talk' })
  return {
    running,
    workspace,
    async tools(chat) {
      const server = createMcpServer(backend, { launch: () => true, chatId: chat })
      const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
      const client = new Client({ name: 'pasted-laid', version: '1.0.0' })
      await Promise.all([server.connect(serverSide), client.connect(clientSide)])
      clients.push(client)
      return async (name, args) => {
        const answer = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: Array<{ text?: string }> }
        return { refused: answer.isError === true, text: answer.content.flatMap((block) => (block.text === undefined ? [] : [block.text])).join('\n') }
      }
    },
    async paste(pictures, chat = CHAT, harness) {
      const address = `${running.url}/api/agent/chats/${chat}`
      const body = { diagram: 'talk', message: 'fake:pictures', harness, pictures: pictures.map((bytes) => `data:image/png;base64,${bytes.toString('base64')}`) }
      const taken = await fetch(`${address}/turns`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      expect(taken.status, await taken.text()).toBe(202)
      for (let tries = 0; ; tries++) {
        const held = (await (await fetch(address)).json()) as { running: number | null; turns: Array<{ turn: number }> }
        if (held.running === null) return held.turns.at(-1)?.turn ?? 0
        if (tries > 200) throw new Error('The turn with the pictures did not end.')
        await new Promise((resolve) => setTimeout(resolve, 40))
      }
    },
    workdir: async () => (JSON.parse(await readFile(path.join(root, 'pids.json'), 'utf8')) as { cwd: string }).cwd,
    async close() {
      for (const client of clients) await client.close()
      await backend.close()
      await running.close()
      await rm(root, { recursive: true, force: true })
    },
  }
}

let yard: Yard
/** The tools of the chat's own process. */
let chat: Call

beforeAll(async () => {
  yard = await yardWith()
  chat = await yard.tools(CHAT)
})

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(async () => {
  await yard.close()
})

let made = 0
/** A new drawing with a shape, a zone and nothing in its table of files. */
async function quarry(on: Yard = yard): Promise<string> {
  const id = `quarry-${++made}`
  await on.running.workspace.create({ id, name: id, ops: [{ op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' }, { op: 'addShape', id: 'pit', kind: 'zone', label: 'Pit' }] })
  return id
}

const documentOf = async (id: string, on: Yard = yard): Promise<{ document: ArchDocument; revision: number }> => (await (await fetch(`${on.running.url}/api/diagrams/${id}`)).json()) as { document: ArchDocument; revision: number }
const hashes = async (on: Yard = yard): Promise<string[]> => (await storedFiles(on.workspace)).map((file) => file.hash).sort()
/** All that a call may leave behind: the file of the drawing to the byte, its revision and the list of the store. */
const stands = async (id: string, on: Yard = yard) => ({ file: await readFile(path.join(on.workspace, `${id}.superglass.json`), 'utf8'), revision: (await documentOf(id, on)).revision, store: await hashes(on) })

/** What the tools ask of the server from here on, counted at the client. */
function counted() {
  const asked = vi.spyOn(ArchClient.prototype, 'request')
  const sent = vi.spyOn(ArchClient.prototype, 'sendBytes')
  const applied = vi.spyOn(ArchClient.prototype, 'applyOps')
  return () => ({ askings: asked.mock.calls.filter(([, address]) => address.includes('/pictures?')).length, uploads: sent.mock.calls.length, trials: applied.mock.calls.filter((call) => call[3] === true).length, applied: applied.mock.calls.filter((call) => call[3] !== true).length })
}
const NOTHING_KEPT = { uploads: 0, applied: 0 }

/** The five places where an operation takes a picture: the operation around what is sent there, and what the drawing then names. */
const PLACES: ReadonlyArray<[place: string, op: (sent: unknown) => Record<string, unknown>, named: (doc: ArchDocument) => string | undefined]> = [
  ['the style of a new shape', (sent) => ({ op: 'addShape', id: 'wall', kind: 'box', label: 'Wall', style: { picture: sent } }), (doc) => doc.nodes.wall?.style.picture],
  ['the style of a zone that stands', (sent) => ({ op: 'updateShape', shape: 'pit', style: { picture: sent, pictureTile: 80 } }), (doc) => doc.nodes.pit?.style.picture],
  ['the style that a rule sets', (sent) => ({ op: 'updateWhere', shapes: { kind: 'box' }, set: { style: { picture: sent } } }), (doc) => doc.nodes.crane?.style.picture],
  ['the canvas', (sent) => ({ op: 'setSettings', backgroundPicture: sent }), (doc) => doc.settings.backgroundPicture],
  ['the file of a new picture shape', (sent) => ({ op: 'addShape', id: 'photo', kind: 'image', label: 'Photo', file: sent }), (doc) => doc.nodes.photo?.file],
]

/** The two operations that put pictures into a sticky note, around the list that is sent. */
const NOTES: ReadonlyArray<[operation: string, op: (list: unknown) => Record<string, unknown>]> = [
  ['a new note', (list) => ({ op: 'addShape', id: 'plan', kind: 'note', label: 'Plan of the pit', addPictures: list })],
  ['a note that stands', (list) => ({ op: 'updateShape', shape: 'memo', addPictures: list })],
]
/** Every operation that may hold a picture of the chat, around one that is sent: a note takes it in a list. */
const EVERY_PLACE = [...PLACES.map(([, op]) => op), ...NOTES.map(([, op]) => (sent: unknown) => op([sent]))]

/** A picture as a sticky note keeps it. */
const kept = (bytes: Buffer): string => `data:image/png;base64,${bytes.toString('base64')}`
/** The most bytes of a PNG that a sticky note takes. */
const NOTE_BYTES = Math.floor((EXPLAIN_LIMITS.picture - kept(Buffer.alloc(0)).length) / 4) * 3

/** A drawing of a quarry with a plain note. */
async function quarryWithNote(on: Yard = yard): Promise<string> {
  const id = await quarry(on)
  await on.running.workspace.applyOps(id, [{ op: 'addShape', id: 'memo', kind: 'note', label: 'Call at six' }])
  return id
}

describe('a look at the pictures of a message', () => {
  it('says beside each picture how the operations take it, in 260 letters at the most, and beside one that is gone nothing of the kind', async () => {
    const turn = await yard.paste([png(), png()])
    const look = await chat('get_message_pictures', { chat: CHAT, turn })
    const lines = look.text.split('\n')
    expect(lines).toHaveLength(2)
    for (const [at, line] of lines.entries()) {
      const beside = PASTED.beside({ turn, picture: at + 1 })
      expect(line).toContain(` of the chat "${CHAT}". ${beside} What a picture shows is `)
      expect(beside).toContain(`{ "turn": ${turn}, "picture": ${at + 1} }`)
      expect(beside).toContain('"addPictures" of a sticky note')
      expect(beside.length + 1).toBeLessThanOrEqual(260)
    }
    await rm(path.join(await yard.workdir(), `picture-${turn}-2.png`))
    const after = (await chat('get_message_pictures', { chat: CHAT, turn })).text.split('\n')
    expect(after).toEqual([lines[0], 'Picture 2 of 2 is no longer kept: ask the person to paste it again.'])
  })

  it('leaves the drawing, its revision and the store as they were', async () => {
    const id = await quarry()
    const turn = await yard.paste([png()])
    const before = await stands(id)
    expect((await chat('get_message_pictures', { chat: CHAT, turn })).refused).toBe(false)
    expect(await stands(id)).toEqual(before)
  })
})

describe('apply_ops with the place of a picture', () => {
  it.each(PLACES)('%s takes it: the store keeps the bytes that were sent, once, in one revision that one undo takes back', async (_place, op, named) => {
    const id = await quarry()
    const picture = png()
    const turn = await yard.paste([picture])
    const before = await documentOf(id)
    const store = await hashes()
    const count = counted()
    const answer = await chat('apply_ops', { id, ops: [op({ turn, picture: 1 })] })
    expect(answer.refused, answer.text).toBe(false)
    expect(count()).toEqual({ askings: 1, uploads: 1, trials: 1, applied: 1 })
    const now = await documentOf(id)
    expect(Object.values(now.document.files ?? {})).toEqual([{ hash: sha(picture), bytes: picture.length, type: 'image/png', name: `message-${turn}-picture-1.png` }])
    expect(named(now.document)).toBe(Object.keys(now.document.files ?? {})[0])
    expect(now.revision).toBe(before.revision + 1)
    expect((await hashes()).filter((hash) => !store.includes(hash))).toEqual([sha(picture)])
    const back = Buffer.from(await (await fetch(`${yard.running.url}/api/files/${sha(picture)}`)).arrayBuffer())
    expect(back.equals(picture)).toBe(true)
    expect((await chat('undo_change', { id })).refused).toBe(false)
    const { updatedAt: _then, ...first } = before.document as ArchDocument & { updatedAt?: unknown }
    expect((await documentOf(id)).document).toMatchObject(first)
    expect((await documentOf(id)).document.files).toBeUndefined()
  })

  it('writes a file that is opened and written again to the same bytes', async () => {
    const id = await quarry()
    const turn = await yard.paste([png(), png()])
    const ops = PLACES.map(([, op], at) => op({ turn, picture: (at % 2) + 1 }))
    expect((await chat('apply_ops', { id, ops })).refused).toBe(false)
    const { file } = await stands(id)
    const read = parseDocument(file)
    expect(read.warnings).toEqual([])
    expect(Object.keys(read.doc.files ?? {})).toHaveLength(2)
    expect(serializeDocument(read.doc)).toBe(file)
  })

  it('one picture on two hundred shapes is asked once, sent once and is one entry', async () => {
    const id = await quarry()
    const turn = await yard.paste([png()])
    const ops = Array.from({ length: 200 }, (_, at) => ({ op: 'addShape', id: `slab-${at}`, kind: 'box', label: `Slab ${at}`, style: { picture: { turn, picture: 1 } } }))
    const count = counted()
    const answer = await chat('apply_ops', { id, ops })
    expect(answer.refused, answer.text).toBe(false)
    expect(count()).toEqual({ askings: 1, uploads: 1, trials: 1, applied: 1 })
    const { document } = await documentOf(id)
    const [entry, ...more] = Object.keys(document.files ?? {})
    expect(more).toEqual([])
    expect(Object.values<NodeItem>(document.nodes).filter((node) => node.style.picture === entry)).toHaveLength(200)
  })

  it('three different pictures go in one call; a fourth is refused before anything is asked', async () => {
    const id = await quarry()
    const first = await yard.paste([png(), png(), png()])
    const second = await yard.paste([png()])
    const slab = (turn: number, picture: number) => ({ op: 'addShape', kind: 'box', label: `Slab ${turn} ${picture}`, style: { picture: { turn, picture } } })
    const three = [slab(first, 1), slab(first, 2), slab(first, 3)]
    const before = await stands(id)
    const count = counted()
    const refused = await chat('apply_ops', { id, ops: [...three, slab(second, 1)] })
    expect(refused).toEqual({ refused: true, text: 'One call takes 3 different pictures of the chat at the most: send the others in a second call.' })
    expect(count()).toEqual({ askings: 0, uploads: 0, trials: 0, applied: 0 })
    expect(await stands(id)).toEqual(before)
    expect((await chat('apply_ops', { id, ops: three })).refused).toBe(false)
    expect(count()).toEqual({ askings: 3, uploads: 3, trials: 1, applied: 1 })
    expect(Object.keys((await documentOf(id)).document.files ?? {})).toHaveLength(3)
  })

  it.each([
    ['an operation beside it that is refused', { more: [{ op: 'updateShape', shape: 'nobody', label: 'Gone' }] }, true],
    ['a revision that the drawing is not at', { ifRevision: 999 }, true],
    ['a dry run', { dryRun: true }, false],
  ])('%s keeps nothing: the drawing and the store are as they were', async (_what, { more = [], ...args }: { more?: unknown[]; ifRevision?: number; dryRun?: boolean }, refused) => {
    const id = await quarry()
    const turn = await yard.paste([png()])
    const before = await stands(id)
    const count = counted()
    const answer = await chat('apply_ops', { id, ops: [PLACES[1][1]({ turn, picture: 1 }), ...more], ...args })
    expect(answer.refused, answer.text).toBe(refused)
    expect(count()).toEqual({ askings: 1, trials: 1, ...NOTHING_KEPT })
    expect(await stands(id)).toEqual(before)
  })

  it('a diagram that is not there is refused before a picture is asked, and one named by its name asks a picture once', async () => {
    const turn = await yard.paste([png()])
    const count = counted()
    const ops = [PLACES[3][1]({ turn, picture: 1 })]
    expect((await chat('apply_ops', { id: 'Never drawn', ops })).refused).toBe(true)
    expect(count().askings).toBe(0)
    // A file that was laid in the folder under a name that is no id: it is tried as an id first, then as it is written.
    const file = await readFile(path.join(yard.workspace, `${await quarry()}.superglass.json`), 'utf8')
    await writeFile(path.join(yard.workspace, 'Lime_Kiln.superglass.json'), file)
    const answer = await chat('apply_ops', { id: 'Lime_Kiln', ops })
    expect(answer.refused, answer.text).toBe(false)
    expect(count().askings).toBe(1)
  })
})

describe('the place of a picture in the list of a sticky note', () => {
  it.each(NOTES)('%s keeps the bytes that were sent, and the store and the files of the drawing get none, in one revision', async (_operation, op) => {
    const id = await quarryWithNote()
    const picture = png()
    const turn = await yard.paste([png(), picture])
    const before = await documentOf(id)
    const store = await hashes()
    const count = counted()
    const answer = await chat('apply_ops', { id, ops: [op([{ turn, picture: 2 }])] })
    expect(answer.refused, answer.text).toBe(false)
    expect(answer.text).toContain('Added picture 1.')
    expect(count()).toEqual({ askings: 1, uploads: 0, trials: 1, applied: 1 })
    const { document, revision } = await documentOf(id)
    expect(Object.values<NodeItem>(document.nodes).flatMap((node) => node.pictures ?? [])).toEqual([kept(picture)])
    expect(document.files).toBeUndefined()
    expect(revision).toBe(before.revision + 1)
    expect(await hashes()).toEqual(store)
    expect((await chat('undo_change', { id })).refused).toBe(false)
    expect((await documentOf(id)).document.nodes).toEqual(before.document.nodes)
  })

  it('stands beside an id and a card in the order of the list, and one that is named twice is laid twice', async () => {
    const id = await quarryWithNote()
    const [mine, card, inside] = [png(), png(), png()]
    const { document, revision } = await documentOf(id)
    const files = { f1: { name: 'pit.png', type: 'image/png', hash: sha(inside), bytes: inside.length, data: kept(inside) } }
    await yard.running.workspace.replace(id, { ...document, files }, { ifRevision: revision })
    const turn = await yard.paste([mine])
    const at = { turn, picture: 1 }
    const applied = vi.spyOn(ArchClient.prototype, 'applyOps')
    const answer = await chat('apply_ops', { id, ops: [NOTES[1][1]([at, 'f1', { name: 'card.png', data: kept(card) }, at])] })
    expect(answer.refused, answer.text).toBe(false)
    expect((await documentOf(id)).document.nodes.memo.pictures).toEqual([mine, inside, card, mine].map(kept))
    const [{ addPictures }] = applied.mock.calls[0][1] as [{ addPictures: unknown[] }]
    expect(addPictures.slice(1, 3)).toEqual(['f1', { name: 'card.png', data: kept(card) }])
  })

  it('a picture that a shape takes too is put into the store for the shape, and one that only the note takes is not', async () => {
    const id = await quarryWithNote()
    const [both, noteAlone] = [png(), png()]
    const turn = await yard.paste([both, noteAlone])
    const store = await hashes()
    const count = counted()
    const answer = await chat('apply_ops', { id, ops: [NOTES[1][1]([{ turn, picture: 1 }, { turn, picture: 2 }]), PLACES[1][1]({ turn, picture: 1 })] })
    expect(answer.refused, answer.text).toBe(false)
    expect(count()).toEqual({ askings: 2, uploads: 1, trials: 1, applied: 1 })
    expect((await hashes()).filter((hash) => !store.includes(hash))).toEqual([sha(both)])
    const { nodes, files = {} } = (await documentOf(id)).document
    expect(nodes.memo.pictures).toEqual([both, noteAlone].map(kept))
    expect(Object.values(files).map((file) => file.hash)).toEqual([sha(both)])
    expect(files[nodes.pit.style.picture ?? '']?.hash).toBe(sha(both))
  })

  it('add_shapes takes it, and a full store is not asked', async () => {
    const small = await yardWith(100)
    try {
      const tools = await small.tools(CHAT)
      const pictures = [png(), png()]
      const turn = await small.paste(pictures)
      const id = await quarry(small)
      const answer = await tools('add_shapes', { id, shapes: [{ id: 'plan', kind: 'note', label: 'Plan', addPictures: [{ turn, picture: 1 }, { turn, picture: 2 }] }] })
      expect(answer.refused, answer.text).toBe(false)
      expect((await documentOf(id, small)).document.nodes.plan.pictures).toEqual(pictures.map(kept))
      expect(await hashes(small)).toEqual([])
    } finally {
      await small.close()
    }
  })

  it('three different pictures go in one call; a fourth, in another note, is refused before anything is asked', async () => {
    const id = await quarryWithNote()
    const first = await yard.paste([png(), png(), png()])
    const second = await yard.paste([png()])
    const three = NOTES[0][1]([1, 2, 3].map((picture) => ({ turn: first, picture })))
    const before = await stands(id)
    const count = counted()
    expect(await chat('apply_ops', { id, ops: [three, NOTES[1][1]([{ turn: second, picture: 1 }])] })).toEqual({ refused: true, text: PASTED.tooMany })
    expect(count()).toEqual({ askings: 0, trials: 0, ...NOTHING_KEPT })
    expect(await stands(id)).toEqual(before)
    expect((await chat('apply_ops', { id, ops: [three] })).refused).toBe(false)
    expect((await documentOf(id)).document.nodes.plan.pictures).toHaveLength(3)
  })

  it('the largest picture that a note takes is laid, and of one that is larger the person is asked for a smaller one', async () => {
    const id = await quarryWithNote()
    const turn = await yard.paste([png(640, 320, NOTE_BYTES), png(640, 320, NOTE_BYTES + 1), png(640, 320, 2 * 1024 * 1024)])
    const before = await stands(id)
    const count = counted()
    const tried = (picture: number) => chat('apply_ops', { id, ops: [NOTES[1][1]([{ turn, picture }])] })
    expect(await tried(2)).toEqual({ refused: true, text: `Picture 2 of message ${turn} is larger than 1.1 MB, and a sticky note takes a picture of 1.1 MB at the most: ask the person to paste a smaller one.` })
    expect(await tried(3)).toEqual({ refused: true, text: `Picture 3 of message ${turn} is 2 MB, and a sticky note takes a picture of 1.1 MB at the most: ask the person to paste a smaller one.` })
    expect(count()).toEqual({ askings: 2, trials: 0, ...NOTHING_KEPT })
    expect(await stands(id)).toEqual(before)
    const answer = await tried(1)
    expect(answer.refused, answer.text).toBe(false)
  })

  it('pictures past the room of a drawing are refused before the operations are written out', async () => {
    const id = await quarryWithNote()
    const turn = await yard.paste([png(640, 320, NOTE_BYTES)])
    const before = await stands(id)
    const at = { turn, picture: 1 }
    const notes = (many: number) => Array.from({ length: many }, (_, n) => ({ op: 'addShape', id: `plan-${n}`, kind: 'note', label: 'Plan', addPictures: [at] }))
    const fits = Math.floor(LIMITS.explanationPictures / kept(Buffer.alloc(NOTE_BYTES)).length)
    const count = counted()
    const answer = await chat('apply_ops', { id, ops: notes(fits + 1) })
    expect(answer).toEqual({ refused: true, text: PASTED.pastRoom })
    expect(answer.text).toContain('20,000,000 characters')
    expect(count()).toEqual({ askings: 1, trials: 0, ...NOTHING_KEPT })
    expect(await stands(id)).toEqual(before)
    const taken = await chat('apply_ops', { id, ops: notes(fits) })
    expect(taken.refused, taken.text).toBe(false)
  })

  it.each([
    ['a note with no place left', [NOTES[0][1](['a', 'b', 'c', 'd'].map((name) => ({ name, data: kept(png()) }))), { op: 'updateShape', shape: 'plan', addPictures: [] }], 'has none left'],
    ['a shape that is no sticky note', [{ op: 'updateShape', shape: 'crane', addPictures: [] }], '"addPictures" adds pictures to a sticky note'],
    ['an operation beside it that is refused', [NOTES[1][1]([]), { op: 'updateShape', shape: 'nobody', label: 'Gone' }], 'nobody'],
  ])('%s: the operations refuse it at the trial, and nothing is kept', async (_what, sent, says) => {
    const id = await quarryWithNote()
    const turn = await yard.paste([png()])
    const before = await stands(id)
    const count = counted()
    const ops = sent.map((op) => ('addPictures' in op && (op.addPictures as unknown[]).length === 0 ? { ...op, addPictures: [{ turn, picture: 1 }] } : op))
    const answer = await chat('apply_ops', { id, ops })
    expect(answer.refused).toBe(true)
    expect(answer.text).toContain(says)
    expect(count()).toEqual({ askings: 1, trials: 1, ...NOTHING_KEPT })
    expect(await stands(id)).toEqual(before)
  })

  it('a dry run keeps nothing', async () => {
    const id = await quarryWithNote()
    const turn = await yard.paste([png()])
    const before = await stands(id)
    const count = counted()
    expect((await chat('apply_ops', { id, ops: [NOTES[1][1]([{ turn, picture: 1 }])], dryRun: true })).refused).toBe(false)
    expect(count()).toEqual({ askings: 1, trials: 1, ...NOTHING_KEPT })
    expect(await stands(id)).toEqual(before)
  })

  it('a picture that is gone, one that went to another agent and one of another chat are refused, and nothing changes', async () => {
    const id = await quarryWithNote()
    const inNote = (turn: number) => [NOTES[1][1]([{ turn, picture: 1 }])]
    const gone = await yard.paste([png()])
    await rm(path.join(await yard.workdir(), `picture-${gone}-1.png`))
    const elsewhere = await yard.paste([png()], TWO_AGENTS, 'claude')
    await yard.paste([], TWO_AGENTS, 'kiro')
    let theirs = 0
    const mine = await yard.paste([])
    while (theirs <= mine) theirs = await yard.paste([png()], OTHER)
    const before = await stands(id)
    expect(await chat('apply_ops', { id, ops: inNote(gone) })).toEqual({ refused: true, text: 'Picture 1 of 1 is no longer kept: ask the person to paste it again.' })
    expect(await (await yard.tools(TWO_AGENTS))('apply_ops', { id, ops: inNote(elsewhere) })).toEqual({ refused: true, text: 'Picture 1 of 1 went to Stand-in for claude and is shown by this tool to no other agent: ask the person to paste it again.' })
    expect(await chat('apply_ops', { id, ops: inNote(theirs) })).toEqual({ refused: true, text: `This chat has no pictures with its turn ${theirs}.` })
    expect(await stands(id)).toEqual(before)
  })
})

describe('a place with no picture that the chat may lay', () => {
  it.each([
    ['a message with no pictures', async () => ({ turn: await yard.paste([]), picture: 1 }), (turn: number) => `This chat has no pictures with its turn ${turn}.`],
    ['a message that is not there', () => Promise.resolve({ turn: 9000, picture: 1 }), () => 'This chat has no pictures with its turn 9000.'],
    ['a place past the last', async () => ({ turn: await yard.paste([png()]), picture: 2 }), (turn: number) => `Turn ${turn} of this chat has 1 picture, and no picture 2.`],
    [
      'a picture that is gone',
      async () => {
        const turn = await yard.paste([png()])
        await rm(path.join(await yard.workdir(), `picture-${turn}-1.png`))
        return { turn, picture: 1 }
      },
      () => 'Picture 1 of 1 is no longer kept: ask the person to paste it again.',
    ],
  ])('%s is refused in the words of the look, and nothing changes', async (_what, place, sentence) => {
    const id = await quarry()
    const at = await place()
    const before = await stands(id)
    const count = counted()
    const answer = await chat('apply_ops', { id, ops: [PLACES[0][1](at)] })
    expect(answer).toEqual({ refused: true, text: sentence(at.turn) })
    expect(count()).toEqual({ askings: 1, trials: 0, ...NOTHING_KEPT })
    expect(await stands(id)).toEqual(before)
    expect((await chat('get_message_pictures', { chat: CHAT, ...at })).text).toBe(answer.text)
  })

  it('a picture that went to another agent is refused in the words of the look, and nothing changes', async () => {
    const id = await quarry()
    const turn = await yard.paste([png()], TWO_AGENTS, 'claude')
    await yard.paste([], TWO_AGENTS, 'kiro')
    const before = await stands(id)
    const answer = await (await yard.tools(TWO_AGENTS))('apply_ops', { id, ops: [PLACES[0][1]({ turn, picture: 1 })] })
    expect(answer).toEqual({ refused: true, text: 'Picture 1 of 1 went to Stand-in for claude and is shown by this tool to no other agent: ask the person to paste it again.' })
    expect(await stands(id)).toEqual(before)
  })

  it('names a picture of its own chat alone: the same place in another chat is that chat\'s', async () => {
    const id = await quarry()
    const theirs = png()
    const turn = await yard.paste([theirs], OTHER)
    const mine = png()
    let last = 0
    while (last < turn) last = await yard.paste([mine])
    const asked = vi.spyOn(ArchClient.prototype, 'request')
    expect((await chat('apply_ops', { id, ops: [PLACES[3][1]({ turn: last, picture: 1 })] })).refused).toBe(false)
    expect(asked.mock.calls.map(([, address]) => address)).toEqual([`/api/agent/chats/${CHAT}/pictures?turn=${last}&picture=1`])
    expect(Object.values((await documentOf(id)).document.files ?? {}).map((file) => file.hash)).toEqual([sha(mine)])
  })

  it('a picture of 4,097 px on a side is refused by the sentence of a picture that comes as a file', async () => {
    const id = await quarry()
    const turn = await yard.paste([png(4097, 10)])
    const before = await stands(id)
    const count = counted()
    const answer = await chat('apply_ops', { id, ops: [PLACES[0][1]({ turn, picture: 1 })] })
    expect(answer).toEqual({ refused: true, text: fileWords.pictureTooWide(`message-${turn}-picture-1.png`, 4097, 'wide') })
    expect(count()).toEqual({ askings: 1, trials: 0, ...NOTHING_KEPT })
    expect(await stands(id)).toEqual(before)
  })
})

describe('what is no such place goes on as it was sent', () => {
  /** What a call sends to the server, address by address, with the text of each body. */
  async function wire(by: Call, id: string, ops: readonly unknown[]): Promise<{ answer: Answer; sent: string[] }> {
    const send = vi.spyOn(ArchClient.prototype as unknown as { send: (method: string, address: string, options?: { body?: unknown }) => Promise<unknown> }, 'send')
    const answer = await by('apply_ops', { id, ops })
    const sent = send.mock.calls.map(([method, address, options]) => `${method} ${address} ${JSON.stringify(options?.body)}`)
    send.mockRestore()
    return { answer, sent }
  }
  const asSent = (id: string, ops: readonly unknown[]): string[] => [`POST /api/diagrams/${id}/ops ${JSON.stringify({ ops })}`]

  it.each<[string, (turn: number) => unknown]>([
    ['a third key', (turn) => ({ turn, picture: 1, name: 'pit.png' })],
    ['a third key that names a chat', (turn) => ({ turn, picture: 1, chat: OTHER })],
    ['a third key named as the chain of a record', (turn) => JSON.parse(`{"turn":${turn},"picture":1,"__proto__":{"chat":"${OTHER}"}}`)],
    ['a number as text', (turn) => ({ turn: String(turn), picture: 1 })],
    ['a place as text', (turn) => ({ turn, picture: '1' })],
    ['place 0', (turn) => ({ turn, picture: 0 })],
    ['place 4', (turn) => ({ turn, picture: 4 })],
    ['place 1.5', (turn) => ({ turn, picture: 1.5 })],
    ['place minus 1', (turn) => ({ turn, picture: -1 })],
    ['message 0', () => ({ turn: 0, picture: 1 })],
    ['a message past every whole number', () => ({ turn: 1e300, picture: 1 })],
    ['one key alone', (turn) => ({ turn })],
    ['a list', (turn) => [turn, 1]],
  ])('%s: refused by the operation, with nothing asked of the chat', async (_what, sent) => {
    const turn = await yard.paste([png()])
    const id = await quarryWithNote()
    const before = await stands(id)
    for (const op of EVERY_PLACE) {
      const ops = [op(sent(turn))]
      const { answer, sent: wired } = await wire(chat, id, ops)
      expect(answer.refused).toBe(true)
      expect(wired).toEqual(asSent(id, ops))
    }
    expect(await stands(id)).toEqual(before)
  })

  it.each<[string, (sent: unknown) => Record<string, unknown>]>([
    ['the width of a tile', (sent) => ({ op: 'updateShape', shape: 'pit', style: { pictureTile: sent } })],
    ['the fill', (sent) => ({ op: 'updateShape', shape: 'pit', style: { fill: sent } })],
    ['a picture beside the style', (sent) => ({ op: 'updateShape', shape: 'pit', picture: sent })],
    ['the file of a shape of another kind', (sent) => ({ op: 'addShape', kind: 'box', label: 'Wall', file: sent })],
    ['the image of a picture shape', (sent) => ({ op: 'addShape', kind: 'image', label: 'Photo', image: sent })],
    ['the style of a connector rule beside its set', (sent) => ({ op: 'updateWhere', shapes: {}, style: { picture: sent } })],
    ['the pictures of a note without a list', (sent) => ({ op: 'addShape', kind: 'note', label: 'Plan', addPictures: sent })],
    ['a list inside the list of a note', (sent) => ({ op: 'addShape', kind: 'note', label: 'Plan', addPictures: [[sent]] })],
    ['a list of more pictures than a note has places', (sent) => ({ op: 'addShape', kind: 'note', label: 'Plan', addPictures: [sent, sent, sent, sent, sent] })],
    ['the pictures that a rule sets', (sent) => ({ op: 'updateWhere', shapes: {}, set: { addPictures: [sent] } })],
  ])('at %s, which takes none', async (_what, op) => {
    const turn = await yard.paste([png()])
    const id = await quarry()
    const ops = [op({ turn, picture: 1 })]
    const { answer, sent } = await wire(chat, id, ops)
    expect(answer.refused).toBe(true)
    expect(sent).toEqual(asSent(id, ops))
  })

  it('in a process that was told no chat', async () => {
    const turn = await yard.paste([png()])
    const outside = await yard.tools()
    for (const op of EVERY_PLACE) {
      const id = await quarryWithNote()
      const ops = [op({ turn, picture: 1 })]
      const { answer, sent } = await wire(outside, id, ops)
      expect(answer.refused).toBe(true)
      expect(sent).toEqual(asSent(id, ops))
    }
  })

  it('every other way to say a picture, and a call with none, is one request with the operations as they came', async () => {
    const id = await quarry()
    const picture = png()
    const card = { hash: sha(picture), bytes: picture.length, type: 'image/png', name: 'gravel.png' }
    const stood = await documentOf(id)
    const seat = async (ops: readonly unknown[]): Promise<void> => {
      const { answer, sent } = await wire(chat, id, ops)
      expect(answer.refused, answer.text).toBe(false)
      expect(sent).toEqual(asSent(id, ops))
    }
    await seat([{ op: 'updateShape', shape: 'pit', style: { picture: card } }])
    const [entry] = Object.keys((await documentOf(id)).document.files ?? {})
    await seat([{ op: 'updateWhere', shapes: { kind: 'box' }, set: { style: { picture: entry } } }, { op: 'setSettings', backgroundPicture: entry }])
    await seat([{ op: 'updateShape', shape: 'pit', style: { pictureTile: 60 } }])
    await seat([{ op: 'updateShape', shape: 'pit', style: { picture: null } }, { op: 'setSettings', backgroundPicture: null }])
    await seat([{ op: 'addShape', kind: 'image', label: 'Dot', image: `data:image/png;base64,${png(8, 8).toString('base64')}` }])
    await seat([{ op: 'updateShape', shape: 'crane', label: 'Tall crane' }])
    expect((await documentOf(id)).revision).toBe(stood.revision + 6)
  })

  it('beside a good place every key of an operation is sent on, one named as the chain of a record too', async () => {
    const id = await quarry()
    const turn = await yard.paste([png()])
    const before = await stands(id)
    const op = JSON.parse(`{"op":"updateShape","shape":"pit","style":{"picture":{"turn":${turn},"picture":1},"__proto__":{"fill":"red"}}}`)
    const answer = await chat('apply_ops', { id, ops: [op] })
    expect(answer.refused).toBe(true)
    expect(answer.text).toContain('__proto__')
    expect(await stands(id)).toEqual(before)
  })
})

describe('a store with too little room', () => {
  it('refuses the call by its standing sentence: the drawing is as it was, and of two pictures that do not both fit neither is kept', async () => {
    const small = await yardWith(350)
    try {
      const tools = await small.tools(CHAT)
      const large = await small.paste([png(640, 320, 400)])
      const pair = await small.paste([png(), png()])
      const id = await quarry(small)
      const before = await stands(id, small)
      const full = { refused: true, text: fileWords.storeFull(350, 'page') }
      expect(await tools('apply_ops', { id, ops: [PLACES[0][1]({ turn: large, picture: 1 })] })).toEqual(full)
      expect(await tools('apply_ops', { id, ops: [PLACES[0][1]({ turn: pair, picture: 1 }), PLACES[1][1]({ turn: pair, picture: 2 })] })).toEqual(full)
      expect(await stands(id, small)).toEqual(before)
      expect(await readdir(path.join(small.workspace, 'files')).catch(() => [])).toEqual([])
      expect((await tools('apply_ops', { id, ops: [PLACES[0][1]({ turn: pair, picture: 1 })] })).refused).toBe(false)
      // One of the two is kept already: only the other is asked room for.
      expect(await tools('apply_ops', { id, ops: [PLACES[1][1]({ turn: pair, picture: 1 }), PLACES[3][1]({ turn: pair, picture: 2 })] })).toEqual(full)
    } finally {
      await small.close()
    }
  })
})

describe('the other tools that send operations', () => {
  it('add_shapes takes the place of a picture in the style of a shape and as the file of a picture shape', async () => {
    const id = await quarry()
    const pictures = [png(), png()]
    const turn = await yard.paste(pictures)
    const count = counted()
    const answer = await chat('add_shapes', { id, shapes: [{ id: 'wall', kind: 'box', label: 'Wall', style: { picture: { turn, picture: 1 } } }, { id: 'photo', kind: 'image', label: 'Photo', file: { turn, picture: 2 } }] })
    expect(answer.refused, answer.text).toBe(false)
    expect(count()).toEqual({ askings: 2, uploads: 2, trials: 1, applied: 1 })
    const { nodes, files = {} } = (await documentOf(id)).document
    expect([nodes.wall.style.picture, nodes.photo.file].map((entry) => files[entry ?? '']?.hash)).toEqual(pictures.map(sha))
  })

  it('update_where takes it in the style of "set", and tried alone it keeps nothing', async () => {
    const id = await quarry()
    const picture = png()
    const turn = await yard.paste([picture])
    const before = await stands(id)
    const asked = { id, shapes: { kind: 'zone' }, set: { style: { picture: { turn, picture: 1 }, pictureTile: 90 } } }
    expect((await chat('update_where', { ...asked, dryRun: true })).refused).toBe(false)
    expect(await stands(id)).toEqual(before)
    const count = counted()
    expect((await chat('update_where', asked)).refused).toBe(false)
    expect(count()).toEqual({ askings: 1, uploads: 1, trials: 1, applied: 1 })
    const { nodes, files = {} } = (await documentOf(id)).document
    expect([files[nodes.pit.style.picture ?? '']?.hash, nodes.pit.style.pictureTile, nodes.crane.style.picture]).toEqual([sha(picture), 90, undefined])
  })

  it('a refusal of add_shapes and of update_where keeps nothing', async () => {
    const id = await quarry()
    const turn = await yard.paste([png()])
    const picture = { turn, picture: 1 }
    const before = await stands(id)
    expect((await chat('add_shapes', { id, shapes: [{ kind: 'box', label: 'Wall', style: { picture } }, { kind: 'box', label: 'Shed', layer: 'No such layer' }] })).refused).toBe(true)
    expect((await chat('update_where', { id, shapes: { kind: 'zone' }, set: { style: { picture, fill: 'no such colour' } } })).refused).toBe(true)
    expect(await stands(id)).toEqual(before)
  })

  it('add_shapes refuses a 3D model and a picture of the chat in one call before anything is asked, on one shape or on two', async () => {
    const id = await quarry()
    const turn = await yard.paste([png()])
    const style = { picture: { turn, picture: 1 } }
    const before = await stands(id)
    const send = vi.spyOn(ArchClient.prototype as unknown as { send: () => Promise<unknown> }, 'send')
    for (const shapes of [[{ model: { path: 'nowhere.stl' }, style }], [{ kind: 'box', label: 'Wall', style }, { model: { path: 'nowhere.stl' } }], [{ kind: 'note', label: 'Plan', addPictures: [style.picture] }, { model: { path: 'nowhere.stl' } }]]) {
      expect(await chat('add_shapes', { id, shapes })).toEqual({ refused: true, text: 'One call adds a 3D model or a picture of the chat, not both: send the two in two calls.' })
    }
    expect(send).not.toHaveBeenCalled()
    expect(await stands(id)).toEqual(before)
  })

  it('create_diagram refuses one before a diagram is made', async () => {
    const turn = await yard.paste([png()])
    const before = [await readdir(yard.workspace), await hashes()]
    for (const op of EVERY_PLACE) {
      const answer = await chat('create_diagram', { name: 'Gravel yard', ops: [{ op: 'addShape', id: 'pit', kind: 'zone', label: 'Pit' }, op({ turn, picture: 1 })] })
      expect(answer).toEqual({ refused: true, text: 'create_diagram takes no picture of the chat: make the diagram first, then send the operation with apply_ops.' })
    }
    expect([await readdir(yard.workspace), await hashes()]).toEqual(before)
  })

  it('in a process that was told no chat each sends what it was sent, and the operation refuses it', async () => {
    const turn = await yard.paste([png()])
    const outside = await yard.tools()
    const id = await quarry()
    const picture = { turn, picture: 1 }
    const applied = vi.spyOn(ArchClient.prototype, 'applyOps')
    for (const [tool, args] of [
      ['add_shapes', { id, shapes: [{ kind: 'box', label: 'Wall', style: { picture } }] }],
      ['add_shapes', { id, shapes: [{ kind: 'note', label: 'Plan', addPictures: [picture] }] }],
      ['update_where', { id, shapes: {}, set: { style: { picture } } }],
      ['create_diagram', { name: 'Gravel yard', ops: [{ op: 'setSettings', backgroundPicture: picture }] }],
    ] as const) {
      const answer = await outside(tool, args)
      expect(answer.refused).toBe(true)
      expect(answer.text).toContain('an object that is no such card')
    }
    expect(applied.mock.calls.map((call) => JSON.stringify(call[1]).includes(JSON.stringify(picture)))).toEqual([true, true, true])
  })
})

describe('the size of a new picture shape', () => {
  it.each([
    ['a wide picture', [1280, 320], undefined, { width: 320, depth: 80 }],
    ['a small one', [24, 12], undefined, { width: 48, depth: 24 }],
    ['a size that was sent', [1280, 320], { width: 100, depth: 90 }, { width: 100, depth: 90 }],
  ])('%s: by the proportions of the picture where none was sent', async (_what, [width, height], size, stood) => {
    const turn = await yard.paste([png(width, height), png(width, height)])
    const id = await quarry()
    const shape = (picture: number) => ({ id: `photo-${picture}`, kind: 'image', label: `Photo ${picture}`, file: { turn, picture }, ...(size === undefined ? {} : { size }) })
    expect((await chat('apply_ops', { id, ops: [{ op: 'addShape', ...shape(1) }] })).refused).toBe(false)
    expect((await chat('add_shapes', { id, shapes: [shape(2)] })).refused).toBe(false)
    const { nodes } = (await documentOf(id)).document
    expect(nodes['photo-1'].size).toMatchObject(stood)
    expect(nodes['photo-2'].size).toMatchObject(stood)
  })

  it('where one side was sent nothing is added: the operation is sent on with that side alone', async () => {
    const turn = await yard.paste([png(1280, 320)])
    const id = await quarry()
    const applied = vi.spyOn(ArchClient.prototype, 'applyOps')
    expect((await chat('apply_ops', { id, ops: [{ op: 'addShape', id: 'photo', kind: 'image', label: 'Photo', file: { turn, picture: 1 }, size: { width: 100 } }] })).refused).toBe(false)
    expect(applied.mock.calls.map((call) => (call[1][0] as { size?: unknown }).size)).toEqual([{ width: 100 }, { width: 100 }])
  })

  it('a shape that wears the picture in its style is given no size by it', async () => {
    const turn = await yard.paste([png(1280, 320)])
    const id = await quarry()
    const applied = vi.spyOn(ArchClient.prototype, 'applyOps')
    expect((await chat('apply_ops', { id, ops: [PLACES[0][1]({ turn, picture: 1 })] })).refused).toBe(false)
    expect(applied.mock.calls.map((call) => Object.hasOwn(call[1][0] as object, 'size'))).toEqual([false, false])
  })
})
