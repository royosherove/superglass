import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { whatStands } from '../../../src/fromFile/draft/stands'
import { filled, recording } from '../../../src/fromFile/draft/testing'
import { drawnFrom, NOT_KEPT, readNote, USUAL_FIGURES } from '../../../src/fromFile/note'
import { CHAT_HEAD_BEGINS } from '../../../src/fromFile/question'
import { draftName } from '../../../src/fromFile/words'
import type { ArchDocument } from '../../../src/model/types'
import { startServer } from '../../app'
import type { RunningServer } from '../../app'
import { fileOf } from '../kept'
import { serveScratch } from '../testing/scratch'
import { call, textOf, turn } from '../testing/turns'
import type { Sent } from '../testing/turns'
import { drawLines } from './chat'
import { STAND_INS_ALONE } from './testing'

/**
 * A FILE OF A MESSAGE DRAWN FROM THE CHAT, FROM END TO END: a real server, a message with one text file, and the
 * stand-in agent that draws the recording of deploy.yml with the operations it was told to end on.
 * A change elsewhere turns these rows red where
 * - a concept of the recording (./recordings/deploy.yml.json) leaves the catalogue: the one call is refused;
 * - the answer of create_diagram begins with other words (mcp/server.ts, ../made.test.ts): the line carries no id;
 * - the operations a drawing ends on or its note change (src/fromFile/draft/tail.ts, src/fromFile/note.ts).
 */

const HERE = import.meta.dirname
const FILE = 'deploy.yml'
const CHAT = 'yard-talk'
const DRAW_IT = 'fake:drawfile'
/** The ids the workspace makes from the name of the drawing: the first that is free, then the next. */
const FIRST = 'deploy-yml-as-it-is-today'
const SECOND = `${FIRST}-2`

/** The ids that the lines of a made diagram carry, in the order of the lines. */
const idsOf = (lines: Array<{ line?: string; diagram?: string }>): string[] => lines.flatMap((one) => (one.line?.startsWith('Created the diagram') ? [String(one.diagram)] : []))
const linesOf = (events: Sent[]): Array<{ line: string; diagram?: string }> => events.filter((sent) => sent.event === 'activity').map((sent) => sent.data)

describe('a file of a message drawn by the stand-in agent, from the message to the new diagram', () => {
  let root: string
  let yard: string
  let running: RunningServer
  let flowBefore: { bytes: string; revision: number }
  let events: Sent[]

  const flowFile = (): Promise<string> => readFile(path.join(root, 'diagrams', 'flow.superglass.json'), 'utf8')
  const ids = async (): Promise<string[]> => (await running.workspace.list()).map((diagram) => diagram.id).sort()
  const drawing = async (id: string): Promise<ArchDocument> => (await running.workspace.get(id)).document
  const draw = (): Promise<Sent[]> => turn(running.url, CHAT, { message: DRAW_IT, folder: yard, files: [path.join(yard, FILE)] })

  beforeAll(async () => {
    root = await realpath(await mkdtemp(path.join(tmpdir(), 'chat-turns-')))
    yard = path.join(root, 'yard')
    await mkdir(yard)
    await mkdir(path.join(root, 'diagrams'))
    await writeFile(path.join(yard, FILE), await readFile(path.join(HERE, '..', '..', '..', 'src', 'fromFile', 'draft', 'fixtures', FILE)))
    await writeFile(path.join(root, 'diagrams', 'agent.json'), JSON.stringify(STAND_INS_ALONE))
    running = await serveScratch(root)
    flowBefore = { bytes: await flowFile(), revision: (await running.workspace.get('flow')).revision }
    events = await draw()
  })

  afterAll(async () => {
    await running.close()
    await rm(root, { recursive: true, force: true })
  })

  it('makes ONE new diagram under an id that nobody named, and the line of the chat carries that id, on a server started anew too', async () => {
    expect(events.at(-1)?.data.ok).toBe(true)
    expect(await ids(), JSON.stringify(linesOf(events))).toEqual([FIRST, 'flow'])
    expect((await drawing(FIRST)).name).toBe(draftName(FILE))
    expect(idsOf(linesOf(events))).toEqual([FIRST])
    expect(idsOf((await call(running.url, 'GET', `/api/agent/chats/${CHAT}`)).body.turns[0].items)).toEqual([FIRST])
    // A turn is kept a moment after it ends.
    const kept = path.join(root, 'diagrams', '.chats', fileOf(CHAT))
    await expect.poll(async () => (existsSync(kept) ? (await readFile(kept, 'utf8')).trimEnd().split('\n').length : 0)).toBe(2)
    const again = await startServer({ dir: path.join(root, 'diagrams'), port: 0, appDir: path.join(root, 'app') })
    try {
      expect(idsOf((await call(again.url, 'GET', `/api/agent/chats/${CHAT}`)).body.turns[0].items)).toEqual([FIRST])
      expect((await again.workspace.get(FIRST)).document.name).toBe(draftName(FILE))
    } finally {
      await again.close()
    }
  })

  it('lays the note as it was told it and draws what the recording holds: every shape says where it came from, and the file is not kept', async () => {
    const said = recording(FILE)
    const doc = await drawing(FIRST)
    expect(readNote(doc, FILE)).toEqual({ sentence: said.says, leftOut: said.leftOut, couldNotTell: said.couldNotTell, own: { drawnFrom: true, cut: null } })
    const note = Object.values(doc.nodes).filter((node) => node.kind === 'note')
    expect(note).toHaveLength(1)
    const lines = note[0].label.split('\n')
    expect(lines).toContain(drawnFrom(FILE))
    expect(lines).toContain(USUAL_FIGURES)
    expect(lines.at(-1)).toBe(NOT_KEPT)
    expect(whatStands(doc, FILE)).toMatchObject({ madeFrom: 8, notKnown: 8, unsaid: 0, kept: false, changed: [] })
    expect(Object.keys(doc.files ?? {})).toEqual([])
    expect(doc.layers.map((layer) => layer.name).sort()).toEqual(['Environments', 'Pipeline', 'Starts'])
    expect(Object.keys(doc.edges)).toHaveLength(7)
  })

  it('leaves nothing in the new drawing that says how work runs', async () => {
    expect(whatStands(await drawing(FIRST), FILE).marked).toBe(true)
  })

  it('leaves the diagram on the stage as it was: its file byte for byte, its revision where it stood', async () => {
    expect(await flowFile()).toBe(flowBefore.bytes)
    expect((await running.workspace.get('flow')).revision).toBe(flowBefore.revision)
  })

  it('draws the same file a second time as a second diagram under the next free id, and the first stays byte for byte', async () => {
    const first = await readFile(path.join(root, 'diagrams', `${FIRST}.superglass.json`), 'utf8')
    const second = await draw()
    expect(second.at(-1)?.data.ok).toBe(true)
    expect(await ids(), JSON.stringify(linesOf(second))).toEqual([FIRST, SECOND, 'flow'])
    expect(await readFile(path.join(root, 'diagrams', `${FIRST}.superglass.json`), 'utf8')).toBe(first)
    expect(idsOf(linesOf(second))).toEqual([SECOND])
    const turns = (await call(running.url, 'GET', `/api/agent/chats/${CHAT}`)).body.turns
    expect(turns.map((one: { items: Array<{ line?: string; diagram?: string }> }) => idsOf(one.items))).toEqual([[FIRST], [SECOND]])
  })

  it('makes nothing where the app told of no file to draw: a picture, a PDF, two text files, no file', async () => {
    const lies = async (name: string, bytes: string | Uint8Array): Promise<string> => {
      await writeFile(path.join(yard, name), bytes)
      return path.join(yard, name)
    }
    const picture = await lies('gantry.png', Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]))
    const pdf = await lies('berths.pdf', Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]))
    const sent: Array<[chat: string, files: string[]]> = [
      ['yard-picture', [picture]],
      ['yard-pdf', [pdf]],
      ['yard-two', [path.join(yard, FILE), await lies('tides.md', 'High water at six.')]],
      ['yard-none', []],
    ]
    const before = await ids()
    for (const [chat, files] of sent) {
      const answered = await turn(running.url, chat, { message: DRAW_IT, folder: yard, files })
      expect(answered.at(-1)?.data.ok, chat).toBe(true)
      expect(textOf(answered), chat).toBe('The app told me of no file to draw, so I made nothing.')
      expect(idsOf(linesOf(answered)), chat).toEqual([])
      expect(await ids(), chat).toEqual(before)
    }
  })

  it('fills the braces of the note as the pure rows of a drawing fill them: the two notes agree line for line', async () => {
    const told = drawLines([{ name: FILE, plainText: true }]).flatMap((line) => (line.startsWith('{"op":') ? [JSON.parse(line) as object] : []))
    const notes = filled(told, recording(FILE)).flatMap((op) => ('label' in op && typeof op.label === 'string' ? [op.label.split('\n')] : []))
    const laid = Object.values((await drawing(FIRST)).nodes).flatMap((node) => (node.kind === 'note' ? [node.label.split('\n')] : []))
    expect(notes).toHaveLength(1)
    expect(laid).toEqual(notes)
  })

  it('finds what it was told by the words that the app begins those lines with, to the letter', async () => {
    const play = await readFile(path.join(HERE, '..', 'testing', 'drawsFile.mjs'), 'utf8')
    expect(play).toContain(`const HEAD_BEGINS = '${CHAT_HEAD_BEGINS}'`)
  })
})
