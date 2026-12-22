import { existsSync } from 'node:fs'
import { link, mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { healthNameWritten } from '../src/api/wire.mjs'
import { createDocument, createNode } from '../src/model/defaults'
import { fileEndsRead, fileEndWritten } from '../src/model/fileEnds'
import type { ArchDocument } from '../src/model/types'
import { serializeDocument } from '../src/model/validate'
import { Backend } from './backend'
import { createMcpServer, EXPORT_NAME_NOT_ONE_FILE, exportNotOverADiagram } from './server'

/*
 * What the two tools that write a file hold, whatever the app's server answers: the name of a file that was
 * given no path is one plain name, the facts of a written page are plain letters, an export never replaces a
 * diagram of the workspace, and a file that stands under a second name is made new and not written into.
 *
 * The app's server here is a stand-in on 127.0.0.1 that finds a diagram under any id that a row lays, to the
 * letter, and names a folder of the row's own as the workspace.
 */

interface Answered {
  isError: boolean
  blocks: string[]
}

/** A letter by its number. */
const mark = (...codes: number[]): string => String.fromCodePoint(...codes)

/** What the stand-in hands as the bytes of every export. */
const EXPORTED = 'an export of the stand-in'

/** The ending with which a diagram's file is written. */
const END = fileEndWritten('drawing')

let root: string
let workspace: string
let standIn: Server
let backend: Backend
let tools: McpServer
let client: Client
/** The diagrams that the stand-in finds, by their ids to the letter. */
const found = new Map<string, ArchDocument>()
/** What the stand-in was asked, as "POST /api/diagrams/<id>/export". */
const asked: string[] = []

/** A made-up drawing whose block is longer than an answer holds: five shapes with long labels. */
function withLongBlock(name: string): ArchDocument {
  const doc = createDocument(name)
  for (let index = 0; index < 5; index++) doc.nodes[`crane_${index}`] = { ...createNode({ id: `crane_${index}`, kind: 'box', layerId: doc.layers[0].id, x: index * 4 }), label: 'k'.repeat(8_400) }
  return doc
}

async function call(tool: string, args: Record<string, unknown>): Promise<Answered> {
  const result = (await client.callTool({ name: tool, arguments: args })) as { isError?: boolean; content: Array<{ text?: string }> }
  return { isError: result.isError === true, blocks: result.content.map((block) => block.text ?? '') }
}

/** Every name under the row's folder, the workspace and what lies around it. */
const everything = async (): Promise<string[]> => (await readdir(root, { recursive: true })).sort()

const exportAsked = (id: string): string => `POST /api/diagrams/${encodeURIComponent(id)}/export`

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'mcp-export-held-'))
  workspace = path.join(root, 'around', 'workspace')
  await mkdir(workspace, { recursive: true })
  standIn = createServer((request, answer) => {
    const json = (status: number, body: unknown): void => void answer.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body))
    const route = (request.url ?? '').split('?')[0]
    asked.push(`${request.method} ${route}`)
    if (route === '/api/health') return json(200, { ok: true, name: healthNameWritten(), api: 1, workspace, diagrams: found.size, app: false })
    const [, coded, anExport] = /^\/api\/diagrams\/([^/]+)(\/export)?$/.exec(route) ?? []
    const id = coded === undefined ? undefined : decodeURIComponent(coded)
    const document = id === undefined ? undefined : found.get(id)
    if (id === undefined || document === undefined) return json(404, { error: 'No such diagram.' })
    if (anExport !== undefined) return void answer.writeHead(200, { 'Content-Type': 'image/svg+xml' }).end(EXPORTED)
    json(200, { id, name: document.name, revision: 1, modified: '2026-01-01T00:00:00.000Z', warnings: [], document: JSON.parse(serializeDocument(document)) })
  })
  await new Promise<void>((resolve) => standIn.listen(0, '127.0.0.1', resolve))
  backend = new Backend({ server: `http://127.0.0.1:${(standIn.address() as AddressInfo).port}`, env: {} })
  tools = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'export-held-test', version: '1.0.0' })
  await Promise.all([tools.connect(serverSide), client.connect(clientSide)])
})

afterAll(async () => {
  await client.close()
  await tools.close()
  await backend.close()
  await new Promise<void>((resolve) => standIn.close(() => resolve()))
  await rm(root, { recursive: true, force: true })
})

describe('the facts of a page that embed_diagram wrote', () => {
  /** Ids as a file that somebody laid into the workspace can bring them: a start of a terminal sequence, a mark that turns the letters, a delete, two tag letters, an accent, a picture letter past U+FFFF. */
  const BROUGHT = [`c${mark(0x9b)}31m`, `r${mark(0x202e)}lmth`, `c${mark(0x7f)}d`, `t${mark(0xe0049, 0xe0047)}g`, `caf${mark(0xe9)}`, `quay${mark(0x1f600)}`, 'plain-pier']

  it('are plain ASCII whatever the name of the file holds, and read back they name the file that was written', async () => {
    for (const id of BROUGHT) {
      found.set(id, withLongBlock('Pier'))
      const answer = await call('embed_diagram', { id })
      expect(answer.isError, answer.blocks[0]).toBe(false)
      const facts = answer.blocks[1]
      expect(facts).toMatch(/^[\x20-\x7e]*$/)
      const { file } = JSON.parse(facts) as { file: string }
      expect(file).toBe(path.join(workspace, 'exports', `${id}-embed.html`))
      expect(existsSync(file)).toBe(true)
    }
  })

  it('the sentence says that the facts name the file where it cannot say the path whole, and says nothing of it where it can', async () => {
    const [cut, whole] = [BROUGHT[0], 'plain-pier']
    for (const id of [cut, whole]) found.set(id, withLongBlock('Pier'))
    const ofTheFacts = 'the facts below name the file'
    const said = (await call('embed_diagram', { id: cut })).blocks[0]
    expect(said).not.toContain(mark(0x9b))
    expect(said).toContain(ofTheFacts)
    const plain = (await call('embed_diagram', { id: whole })).blocks[0]
    expect(plain).toContain(`Wrote ${path.join(workspace, 'exports', 'plain-pier-embed.html')} `)
    expect(plain).not.toContain(ofTheFacts)
  })
})

describe('the name of a file that is written with no path', () => {
  /** Ids that are not the plain name of one file: they climb, they name a folder, they hold a backslash, they begin as a drive of Windows. */
  const NOT_ONE_NAME = ['../../../far', '../climbs', 'x/../../CLAUDE', 'sub/in', `a${mark(0x5c)}b`, 'c:plan']

  it.each(['embed_diagram', 'export_diagram'])('%s refuses an id that is not the plain name of one file before anything is made', async (tool) => {
    for (const id of NOT_ONE_NAME) {
      found.set(id, withLongBlock('Far pier'))
      const before = await everything()
      asked.length = 0
      const answer = await call(tool, tool === 'embed_diagram' ? { id } : { id, format: 'svg' })
      expect(answer, id).toEqual({ isError: true, blocks: [EXPORT_NAME_NOT_ONE_FILE] })
      expect(await everything(), id).toEqual(before)
      expect(asked).not.toContain(exportAsked(id))
    }
  })

  it('a plain id is written into exports by both tools', async () => {
    found.set('plain-berth', withLongBlock('Berth'))
    expect((await call('embed_diagram', { id: 'plain-berth' })).isError).toBe(false)
    expect((await call('export_diagram', { id: 'plain-berth', format: 'svg' })).isError).toBe(false)
    expect((await readdir(path.join(workspace, 'exports'))).filter((name) => name.startsWith('plain-berth'))).toEqual(['plain-berth-embed.html', 'plain-berth.svg'])
  })

  it('export_diagram with a path writes to that path whatever the id is: the name is not used', async () => {
    found.set('sub/in', withLongBlock('Inner pier'))
    const answer = await call('export_diagram', { id: 'sub/in', format: 'svg', path: 'named.svg' })
    expect(answer.isError, answer.blocks[0]).toBe(false)
    expect(await readFile(path.join(workspace, 'named.svg'), 'utf8')).toBe(EXPORTED)
  })
})

describe('an export and the files that stand in the workspace', () => {
  const DIAGRAM = serializeDocument(createDocument('Small'))
  const small = (): string => path.join(workspace, `small${END}`)

  beforeAll(async () => {
    found.set('shed', withLongBlock('Shed'))
    await writeFile(small(), DIAGRAM)
    await mkdir(path.join(workspace, 'sub'))
    await symlink(workspace, path.join(workspace, 'door'))
  })

  it('refuses a path that is the file of a diagram of the workspace, by every spelling, and the diagram stays as it was', async () => {
    const spelled = [`small${END}`, `./small${END}`, `sub/../small${END}`, small(), `door/small${END}`, `door/door/small${END}`]
    for (const wanted of spelled) {
      asked.length = 0
      const answer = await call('export_diagram', { id: 'shed', format: 'json', path: wanted })
      expect(answer, wanted).toEqual({ isError: true, blocks: [exportNotOverADiagram('small')] })
      expect(await readFile(small(), 'utf8')).toBe(DIAGRAM)
      expect(asked).not.toContain(exportAsked('shed'))
    }
  })

  it('refuses the file of a diagram under every ending that the workspace reads', async () => {
    for (const [index, end] of fileEndsRead('drawing').entries()) {
      const file = `ending-${index}${end}`
      await writeFile(path.join(workspace, file), DIAGRAM)
      const answer = await call('export_diagram', { id: 'shed', format: 'json', path: file })
      expect(answer, file).toEqual({ isError: true, blocks: [exportNotOverADiagram(`ending-${index}`)] })
      expect(await readFile(path.join(workspace, file), 'utf8')).toBe(DIAGRAM)
    }
  })

  it('refuses a second name of the file of a diagram, wherever it lies, and names the diagram', async () => {
    const second = path.join(root, 'around', 'second.svg')
    await link(small(), second)
    const answer = await call('export_diagram', { id: 'shed', format: 'svg', path: second })
    expect(answer).toEqual({ isError: true, blocks: [exportNotOverADiagram('small')] })
    expect(await readFile(small(), 'utf8')).toBe(DIAGRAM)
  })

  it('makes a file that stands under a second name new, with a path and with none, for both tools, and the other name holds what it held', async () => {
    const kept = path.join(root, 'around', 'kept.txt')
    await writeFile(kept, 'kept by a person')
    await mkdir(path.join(workspace, 'exports'), { recursive: true })
    for (const [tool, args, file] of [
      ['export_diagram', { id: 'shed', format: 'svg' }, path.join('exports', 'shed.svg')],
      ['export_diagram', { id: 'shed', format: 'svg', path: 'tied.svg' }, 'tied.svg'],
      ['embed_diagram', { id: 'shed' }, path.join('exports', 'shed-embed.html')],
    ] as const) {
      const written = path.join(workspace, file)
      await link(kept, written)
      const answer = await call(tool, args)
      expect(answer.isError, answer.blocks[0]).toBe(false)
      expect(await readFile(kept, 'utf8'), file).toBe('kept by a person')
      expect(await readFile(written, 'utf8'), file).not.toBe('kept by a person')
      expect([(await stat(kept)).nlink, (await stat(written)).nlink], file).toEqual([1, 1])
    }
    expect(await readFile(path.join(workspace, 'tied.svg'), 'utf8')).toBe(EXPORTED)
  })

  it('writes ten second exports into a folder whose ten earlier exports a snapshot folder shares, and the snapshot keeps each to the byte', async () => {
    const snapshot = path.join(root, 'around', 'snapshot')
    await mkdir(snapshot)
    const names = Array.from({ length: 10 }, (_, index) => `plan-${index}.svg`)
    for (const name of names) {
      await writeFile(path.join(workspace, 'sub', name), `an earlier export, ${name}`)
      await link(path.join(workspace, 'sub', name), path.join(snapshot, name))
    }
    for (const name of names) {
      const answer = await call('export_diagram', { id: 'shed', format: 'svg', path: path.join('sub', name) })
      expect(answer.isError, answer.blocks[0]).toBe(false)
    }
    for (const name of names) {
      expect(await readFile(path.join(snapshot, name), 'utf8')).toBe(`an earlier export, ${name}`)
      expect(await readFile(path.join(workspace, 'sub', name), 'utf8')).toBe(EXPORTED)
      expect((await stat(path.join(workspace, 'sub', name))).nlink, name).toBe(1)
    }
  })

  it('where the path would be a second file of a diagram, the refusal names no way that replaces the diagram', async () => {
    const older = fileEndsRead('drawing').find((end) => end !== END) ?? ''
    const answer = await call('export_diagram', { id: 'shed', format: 'json', path: `small${older}` })
    expect(answer.isError).toBe(true)
    expect(answer.blocks[0]).toContain('"small" already has a file in the workspace')
    expect(answer.blocks[0]).toMatch(/: export to another name or folder\.$/)
    expect(existsSync(path.join(workspace, `small${older}`))).toBe(false)
  })

  it('still replaces a plain file with one name that is no diagram', async () => {
    const notes = path.join(workspace, 'notes.svg')
    await writeFile(notes, 'an earlier export')
    const answer = await call('export_diagram', { id: 'shed', format: 'svg', path: 'notes.svg' })
    expect(answer.isError, answer.blocks[0]).toBe(false)
    expect(await readFile(notes, 'utf8')).toBe(EXPORTED)
  })
})
