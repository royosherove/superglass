import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, open, readdir, readFile, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_MAX_BODY, diagramFile, startServer } from '../server'
import { createFromOps } from '../src/api/ops'
import { readDrawio } from '../src/drawio'
import { DRAWIO_LIMITS } from '../src/drawio/limits'
import { arrow, box, cell, drawn, file as pages, FILLED, geometry, mermaidPicture, packed, page } from '../src/drawio/testing/file'
import { carriesOldKey } from '../src/import/testing/oldKeyDecidesNothing'
import { saysNoWork } from '../src/model/saysNoWork'
import { NONE_MADE } from '../src/api/refusedEnds'
import type { ArchDocument } from '../src/model/types'
import { parseDocument, serializeDocument } from '../src/model/validate'
import { NAME } from '../src/name.mjs'
import { addToItWith } from './commands/diagrams'
import { EXIT } from './errors'
import { commandName } from './host/installed'
import type { Io } from './io'
import { pathSaid } from './pathSaid'
import { run } from './run'

/**
 * `superglass new --from-drawio <file>`: a draw.io file is converted into a new diagram, through each door of
 * `new`. The answer says what was read and what was left out, and the draw.io file keeps its bytes.
 */

// The reader as it is, counted: a row holds how often a command asked it.
vi.mock('../src/drawio', async (original) => {
  const real = await original<typeof import('../src/drawio')>()
  return { ...real, readDrawio: vi.fn(real.readDrawio) }
})
const asked = vi.mocked(readDrawio)
beforeEach(() => {
  asked.mockClear()
})

const folders: string[] = []

async function emptyFolder(): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), 'new-from-drawio-'))
  folders.push(folder)
  return folder
}

afterAll(async () => {
  for (const folder of folders) await rm(folder, { recursive: true, force: true })
})

/** A draw.io file in a folder of its own, with the text that its row wrote. */
async function fileOf(text: string, name = 'plan.drawio'): Promise<string> {
  const file = path.join(await emptyFolder(), name)
  await writeFile(file, text)
  return file
}

interface Answer {
  exit: number
  out: string
  err: string
}

/** What a command line prints on each stream, with no server to ask unless it names one. `pipeWithin`: how long it reads a pipe for. */
async function said(args: string[], cwd: string, pipeWithin?: number): Promise<Answer> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd, home: cwd, pipeWithin }
  const exit = await run(args, io)
  return { exit, out: out.join('\n'), err: err.join('\n') }
}

/** Runs a command in the folder of a draw.io file, and holds that the file has the bytes that it had before. */
async function reading(file: string, args: string[]): Promise<Answer> {
  const bytes = (): Promise<Buffer | null> => readFile(file).catch(() => null)
  const before = await bytes()
  const answer = await said(args, path.dirname(file))
  expect((await bytes())?.equals(before ?? Buffer.alloc(0)) ?? before === null).toBe(true)
  return answer
}

const everyFile = async (folder: string): Promise<string[]> => (await readdir(folder, { recursive: true })).sort()

/** A command that makes nothing: its exit code and what it says on standard error. Standard output is empty and the folder of the file holds what it held. */
async function refused(file: string, args: string[]): Promise<[number, string]> {
  const folder = path.dirname(file)
  const before = await everyFile(folder)
  const answer = await reading(file, [...args, '--dir', path.join(folder, 'workspace')])
  expect(answer.out).toBe('')
  expect(await everyFile(folder)).toEqual(before)
  return [answer.exit, answer.err]
}

/** One sentence of the command on standard error. */
const sentence = (words: string): string => `${NAME.command}: ${words}`
/** A sentence about the options of the command line, with where they are told. */
const usage = (words: string): string => `${sentence(words)}\nRun "${commandName()} new --help" for its options.`

/** A server of the app for one row, with a workspace of its own. */
async function appServer(base: string): Promise<Awaited<ReturnType<typeof startServer>>> {
  const appDir = path.join(base, 'app')
  await mkdir(appDir)
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><head><title>Test app</title></head><body></body></html>')
  return startServer({ dir: path.join(base, 'server-workspace'), port: 0, appDir, watch: false })
}

/** A server that writes down each request it hears and hands it to another, or answers 404 where there is no other. */
async function listener(heard: string[], behind?: string): Promise<{ url: string; close: () => Promise<void> }> {
  const server: Server = createServer((request, response) => {
    heard.push(`${request.method} ${request.url}`)
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => {
      if (behind === undefined) return void response.writeHead(404).end()
      const headers = Object.fromEntries(Object.entries(request.headers).filter(([name, value]) => typeof value === 'string' && !['host', 'connection', 'content-length'].includes(name))) as Record<string, string>
      void fetch(`${behind}${request.url}`, { method: request.method, headers, body: chunks.length > 0 ? Buffer.concat(chunks) : undefined }).then(async (answer) => {
        response.writeHead(answer.status, { 'content-type': answer.headers.get('content-type') ?? 'application/json' })
        response.end(Buffer.from(await answer.arrayBuffer()))
      })
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => new Promise((resolve) => server.close(() => resolve())) }
}

/** A diagram as it stands in a file, without what differs from one making to the next: its id and its name. */
const drawingOf = (document: unknown): ArchDocument => ({ ...parseDocument(document).doc, id: '', name: '' })
const fromFile = async (file: string): Promise<unknown> => JSON.parse(await readFile(file, 'utf8')) as unknown

/** Two shapes joined by one connector. */
const TWO = drawn(box('a', 'Alpha', 0, 0), box('b', 'Beta', 200, 0), arrow('c', 'a', 'b'))
const READ_TWO = 'Read “plan.drawio”: 1 page, 2 shapes, 1 connector.'
const HOLDS_TWO = '(1 layer, 2 shapes, 1 connector)'
const NOT_CHANGED = '“plan.drawio” was not changed.'
const NOTHING_WAS_MADE = 'Nothing was made: --dry-run reads the file and writes nothing.'
const NO_SERVER = `No server is running: start one with "${commandName()} serve --background" to open it in the app.`

/** Four shapes and one connector, with three kinds of thing that a diagram does not carry: three connectors that end on no shape, two pictures and a group. */
const THREE_KINDS = drawn(
  box('a', 'Alpha', 0, 0),
  box('b', 'Beta', 200, 0),
  box('p', 'Photo', 0, 100, 'shape=image;image=https://pictures.example/cat.png;'),
  box('q', 'Snap', 200, 100, 'shape=image;image=https://pictures.example/dog.png;'),
  cell('id="g" style="group" vertex="1" parent="1"', geometry(0, 0)),
  cell('id="x" edge="1" parent="1" source="a"', '<mxGeometry relative="1" as="geometry"/>'),
  arrow('y', 'a', 'g'),
  arrow('z', '1', 'a'),
  arrow('c', 'a', 'b'),
)
const LEFT_OUT_THREE = [
  { kind: 'looseConnectors', count: 3, says: '3 connectors that end on no shape' },
  { kind: 'pictures', count: 2, says: '2 pictures, now plain boxes' },
  { kind: 'merged', count: 1, says: '1 layer or group, merged' },
]

const figure = (n: number): string => n.toLocaleString('en-US')

describe('superglass new --from-drawio: a diagram is made of a draw.io file', () => {
  it('writes the same diagram to a file, into a workspace folder and to a running server, and says where', async () => {
    const file = await fileOf(TWO)
    const base = path.dirname(file)
    const workspace = path.join(base, 'workspace')

    const toFile = await reading(file, ['new', '--from-drawio', 'plan.drawio', '--file', 'out/plan.json'])
    expect(toFile).toEqual({ exit: EXIT.ok, err: '', out: [READ_TWO, `Created out/plan.json ${HOLDS_TWO}`, addToItWith('out/plan.json'), NOT_CHANGED].join('\n') })

    const inFolder = await reading(file, ['new', '--from-drawio', 'plan.drawio', '--dir', workspace])
    expect(inFolder).toEqual({ exit: EXIT.ok, err: '', out: [READ_TWO, `Created "plan" in ${workspace} ${HOLDS_TWO}`, NO_SERVER, NOT_CHANGED].join('\n') })

    const running = await appServer(base)
    try {
      const onServer = await reading(file, ['new', '--from-drawio', 'plan.drawio', '--server', running.url])
      const plain = await said(['new', 'Other', '--server', running.url], base)
      expect(onServer).toEqual({ exit: EXIT.ok, err: '', out: [READ_TWO, `Created "plan" on ${running.url} ${HOLDS_TWO}`, plain.out.split('\n')[1].replaceAll('other', 'plan'), NOT_CHANGED].join('\n') })

      const written = await fromFile(path.join(base, 'out', 'plan.json'))
      const drawing = drawingOf(written)
      expect(Object.values(drawing.nodes).map((node) => node.label)).toEqual(['Alpha', 'Beta'])
      expect(Object.keys(drawing.edges)).toHaveLength(1)
      expect([saysNoWork(drawing), carriesOldKey(drawing)]).toEqual([true, false])
      expect(parseDocument(written)).toMatchObject({ repairs: 0, warnings: [] })
      expect(drawingOf(await fromFile(diagramFile(workspace, 'plan')))).toEqual(drawing)
      expect(drawingOf((await running.workspace.get('plan')).document)).toEqual(drawing)
    } finally {
      await running.close()
    }
  })

  it('takes a name, --id, --name, --file and --force as every new diagram does', async () => {
    const file = await fileOf(TWO)
    const base = path.dirname(file)
    const workspace = path.join(base, 'workspace')
    const made = async (args: string[]): Promise<string> => {
      const answer = await reading(file, ['new', '--from-drawio', 'plan.drawio', ...args])
      expect([answer.exit, answer.err]).toEqual([EXIT.ok, ''])
      return answer.out.split('\n')[1]
    }
    const nameIn = async (written: string): Promise<string> => parseDocument(await fromFile(written)).doc.name

    expect(await made(['Our plan', '--dir', workspace])).toBe(`Created "our-plan" in ${workspace} ${HOLDS_TWO}`)
    expect(await nameIn(diagramFile(workspace, 'our-plan'))).toBe('Our plan')
    expect(await made(['--id', 'chosen', '--dir', workspace])).toBe(`Created "chosen" in ${workspace} ${HOLDS_TWO}`)
    expect(await nameIn(diagramFile(workspace, 'chosen'))).toBe('plan')
    expect(await made(['out.json', '--name', 'Named here'])).toBe(`Created out.json ${HOLDS_TWO}`)
    expect(await nameIn(path.join(base, 'out.json'))).toBe('Named here')

    // A file that is there is kept unless --force is given, in the sentence of every new diagram.
    const kept = await reading(file, ['new', 'out.json', '--from-drawio', 'plan.drawio'])
    expect([kept.exit, kept.out, kept.err]).toEqual([EXIT.refused, '', (await said(['new', 'out.json'], base)).err])
    expect(await nameIn(path.join(base, 'out.json'))).toBe('Named here')
    expect(await made(['out.json', '--force'])).toBe(`Created out.json ${HOLDS_TWO}`)
    expect(await nameIn(path.join(base, 'out.json'))).toBe('Out')
  })

  it('makes a second diagram under a free id at a second run, and refuses an id that is taken', async () => {
    const file = await fileOf(TWO)
    const workspace = path.join(path.dirname(file), 'workspace')
    const line = async (args: string[]): Promise<string> => (await reading(file, ['new', '--from-drawio', 'plan.drawio', '--dir', workspace, ...args])).out.split('\n')[1]
    expect(await line([])).toBe(`Created "plan" in ${workspace} ${HOLDS_TWO}`)
    expect(await line([])).toBe(`Created "plan-2" in ${workspace} ${HOLDS_TWO}`)
    const first = await fromFile(diagramFile(workspace, 'plan'))
    expect(drawingOf(await fromFile(diagramFile(workspace, 'plan-2')))).toEqual(drawingOf(first))

    const taken = await reading(file, ['new', '--from-drawio', 'plan.drawio', '--dir', workspace, '--id', 'plan'])
    expect([taken.exit, taken.out, taken.err]).toEqual([EXIT.refused, '', (await said(['new', 'Plan', '--dir', workspace, '--id', 'plan'], workspace)).err])
    expect(await fromFile(diagramFile(workspace, 'plan'))).toEqual(first)
  })

  it('asks the reader once and the server for nothing but what every new diagram asks: one request that is no reading', async () => {
    const file = await fileOf(TWO)
    const base = path.dirname(file)
    const running = await appServer(base)
    const heard: string[] = []
    const front = await listener(heard, running.url)
    try {
      expect((await said(['new', 'Plan', '--server', front.url], base)).exit).toBe(EXIT.ok)
      const plain = heard.splice(0)
      expect((await reading(file, ['new', '--from-drawio', 'plan.drawio', '--server', front.url])).exit).toBe(EXIT.ok)
      expect(heard).toEqual(plain)
      expect(heard.filter((request) => !request.startsWith('GET '))).toEqual(['POST /api/diagrams'])
      expect(asked).toHaveBeenCalledTimes(1)
    } finally {
      await front.close()
      await running.close()
    }
  })

  it('writes the values of the placeholders of a label, as the app shows them', async () => {
    const file = await fileOf(drawn(FILLED.shape))
    const answer = await reading(file, ['new', '--from-drawio', 'plan.drawio', '--file', 'out.json'])
    expect(answer.exit, answer.err).toBe(EXIT.ok)
    const made = drawingOf(await fromFile(path.join(path.dirname(file), 'out.json')))
    expect(Object.values(made.nodes).map((node) => node.label)).toEqual([FILLED.label])
  })
})

describe('superglass new --from-drawio: what the answer says', () => {
  it('says each kind that was left out in a line of its own, the larger count first', async () => {
    const file = await fileOf(THREE_KINDS)
    const answer = await reading(file, ['new', '--from-drawio', 'plan.drawio', '--file', 'out.json'])
    expect(answer).toEqual({
      exit: EXIT.ok,
      err: '',
      out: [
        'Read “plan.drawio”: 1 page, 4 shapes, 1 connector.',
        'Left out: 3 connectors that end on no shape.',
        'Left out: 2 pictures, now plain boxes.',
        'Left out: 1 layer or group, merged.',
        'Created out.json (1 layer, 4 shapes, 1 connector)',
        addToItWith('out.json'),
        NOT_CHANGED,
      ].join('\n'),
    })
  })

  describe('of a file of several pages', () => {
    const one = page(box('a', 'Alpha', 0, 0), box('b', 'Beta', 200, 0), arrow('c', 'a', 'b'))
    const other = page(box('z', 'Omega', 0, 0))
    /** Four pages: two of one name, one that draw.io named by its place, and one with nothing drawn. */
    const FOUR = `<mxfile><diagram name="Billing">${one}</diagram><diagram name="Page-2">${other}</diagram><diagram name="Empty">${page()}</diagram><diagram name="Billing">${other}</diagram></mxfile>`
    const HOLDS_ONE = '(1 layer, 1 shape, 0 connectors)'
    const FOUR_PAGES = 'Read “plan.drawio”: 4 pages.'
    const EACH = ['Page 1: 2 shapes, 1 connector.', 'Page 2: 1 shape, 0 connectors.', 'Page 4: 1 shape, 0 connectors.']
    const NOT_READ = 'Page 3 was not read: it has nothing drawn.'

    it('makes a diagram of each page that is one, named as its page, under ids that are free, and says each page in lines of its own', async () => {
      const file = await fileOf(FOUR)
      const workspace = path.join(path.dirname(file), 'workspace')
      const answer = await reading(file, ['new', '--from-drawio', 'plan.drawio', '--dir', workspace])
      const created = (id: string, holds: string, ...taken: string[]): string[] => [`Created "${id}" in ${workspace} ${holds}`, ...taken, NO_SERVER]
      expect(answer.out.split('\n')).toEqual([FOUR_PAGES, EACH[0], ...created('billing', HOLDS_TWO), EACH[1], ...created('plan-2', HOLDS_ONE), EACH[2], ...created('billing-2', HOLDS_ONE, '"billing" was taken, so this one is "billing-2".'), NOT_READ, NOT_CHANGED])
      const names = await Promise.all(['billing', 'plan-2', 'billing-2'].map(async (id) => parseDocument(await fromFile(diagramFile(workspace, id))).doc.name))
      expect(names).toEqual(['Billing', 'plan 2', 'Billing'])
    })

    it('answers --json with each page, the keys of the first diagram where those of the one diagram stood, and every diagram under "diagrams"', async () => {
      const file = await fileOf(FOUR)
      const workspace = path.join(path.dirname(file), 'workspace')
      const answer = JSON.parse((await reading(file, ['new', '--from-drawio', 'plan.drawio', '--dir', workspace, '--json'])).out) as { diagrams: Array<{ id: string }> } & Record<string, unknown>
      expect(answer).toMatchObject({
        pages: [
          { number: 1, shapes: 2, connectors: 1, leftOut: [] },
          { number: 2, shapes: 1, connectors: 0, leftOut: [] },
          { number: 4, shapes: 1, connectors: 0, leftOut: [] },
        ],
        pagesNotRead: 1,
        leftOut: [],
        made: true,
        id: 'billing',
        name: 'Billing',
      })
      expect(answer.diagrams.map((made) => made.id)).toEqual(['billing', 'plan-2', 'billing-2'])
    })

    it('with --page makes the one page that its number or its name says, and says which page was read and how many were not', async () => {
      const file = await fileOf(FOUR)
      const workspace = path.join(path.dirname(file), 'workspace')
      const lines = async (...args: string[]): Promise<string[]> => (await reading(file, ['new', '--from-drawio', 'plan.drawio', '--dir', workspace, ...args])).out.split('\n')
      expect(await lines('--page', '2')).toEqual(['Read page 2 of 4 of “plan.drawio”: 1 shape, 0 connectors. The other 3 pages were not read.', `Created "plan-2" in ${workspace} ${HOLDS_ONE}`, NO_SERVER, NOT_CHANGED])
      expect(await lines('--page', 'Billing')).toEqual(['Read page 1 of 4 of “plan.drawio”: 2 shapes, 1 connector. The other 3 pages were not read.', `Created "billing" in ${workspace} ${HOLDS_TWO}`, NO_SERVER, NOT_CHANGED])
      expect((await lines('Ledger', '--page', '4', '--id', 'led'))[1]).toBe(`Created "led" in ${workspace} ${HOLDS_ONE}`)
      expect(parseDocument(await fromFile(diagramFile(workspace, 'led'))).doc.name).toBe('Ledger')
      const looked = JSON.parse((await reading(file, ['new', '--from-drawio', 'plan.drawio', '--page', '2', '--dry-run', '--json'])).out) as unknown
      expect(looked).toEqual({ from: file, pages: [{ number: 2, shapes: 1, connectors: 0 }], pagesNotRead: 3, leftOut: [], made: false })
    })

    it('with --dry-run says each page and makes nothing', async () => {
      const file = await fileOf(FOUR)
      expect((await reading(file, ['new', '--from-drawio', 'plan.drawio', '--dry-run'])).out.split('\n')).toEqual([FOUR_PAGES, ...EACH, NOT_READ, NOTHING_WAS_MADE])
      expect(await everyFile(path.dirname(file))).toEqual(['plan.drawio'])
    })

    it('says how many pages stand after the twelve that are read, and refuses one of them by its number', async () => {
      const file = await fileOf(pages(...Array.from({ length: 14 }, () => other)))
      const looked = (await reading(file, ['new', '--from-drawio', 'plan.drawio', '--dry-run'])).out.split('\n')
      expect([looked[0], looked.length, looked.at(-2)]).toEqual(['Read “plan.drawio”: 14 pages.', 15, '2 pages after the first 12 were not read.'])
      expect(await refused(file, ['new', '--from-drawio', 'plan.drawio', '--page', '13'])).toEqual([EXIT.refused, sentence('Page 13 of “plan.drawio” stands after the first 12 pages, which are all that is read, so nothing was made.')])
    })

    it('refuses a --page that is no diagram or no page of the file, each in one sentence (exit 4)', async () => {
      const file = await fileOf(FOUR)
      const page = (wanted: string): Promise<[number, string]> => refused(file, ['new', '--from-drawio', 'plan.drawio', '--page', wanted])
      expect(await page('3')).toEqual([EXIT.refused, sentence('Page 3 of “plan.drawio” has nothing drawn, so nothing was made.')])
      expect(await page('9')).toEqual([EXIT.refused, sentence('“plan.drawio” has no page “9”: give --page a number from 1 to 4, or the name of a page. Nothing was made.')])
      expect(await page('Ledger')).toEqual([EXIT.refused, sentence('“plan.drawio” has no page “Ledger”: give --page a number from 1 to 4, or the name of a page. Nothing was made.')])
      expect(await refused(await fileOf(TWO), ['new', '--from-drawio', 'plan.drawio', '--page', '2'])).toEqual([EXIT.refused, sentence('“plan.drawio” has 1 page, so --page can only be 1, so nothing was made.')])
    })

    it('refuses what names one diagram where a diagram is made of each page, and --page without the file (exit 2)', async () => {
      const file = await fileOf(FOUR)
      const several = (what: string): string => usage(`${what} names one diagram, and a diagram is made of each of the 3 pages of this draw.io file: add --page <number or name> to make one page, or leave it out.`)
      expect(await refused(file, ['new', 'Plan', '--from-drawio', 'plan.drawio'])).toEqual([EXIT.usage, several("A diagram's name")])
      expect(await refused(file, ['new', '--from-drawio', 'plan.drawio', '--id', 'plan'])).toEqual([EXIT.usage, several('--id')])
      expect(await refused(file, ['new', '--from-drawio', 'plan.drawio', '--file', 'out.json'])).toEqual([EXIT.usage, several('--file')])
      expect(await refused(file, ['new', 'Plan', '--page', '1'])).toEqual([EXIT.usage, usage('--page names a page of a draw.io file: it goes with --from-drawio <file>.')])
    })
  })

  it('reads a file whose page is in the compressed form as it reads the same file in its plain form', async () => {
    const boxes = page(box('a', 'Alpha', 0, 0), box('b', 'Beta', 300, 0), arrow('c', 'a', 'b'))
    const looked = (text: string) => fileOf(text).then((file) => reading(file, ['new', '--from-drawio', 'plan.drawio', '--dry-run', '--server', 'http://127.0.0.1:1']))
    const plain = await looked(pages(boxes))
    expect(plain.out.split('\n')[0]).toBe('Read “plan.drawio”: 1 page, 2 shapes, 1 connector.')
    expect(await looked(pages(await packed(boxes)))).toEqual(plain)
  })

  it('with --dry-run says what the file holds and what would be left out, asks no server and writes nothing', async () => {
    const file = await fileOf(THREE_KINDS)
    const base = path.dirname(file)
    const heard: string[] = []
    const server = await listener(heard)
    try {
      const before = await everyFile(base)
      const looked = ['Read “plan.drawio”: 1 page, 4 shapes, 1 connector.', 'Left out: 3 connectors that end on no shape.', 'Left out: 2 pictures, now plain boxes.', 'Left out: 1 layer or group, merged.', NOTHING_WAS_MADE].join('\n')
      expect(await reading(file, ['new', '--from-drawio', 'plan.drawio', '--dry-run', '--server', server.url])).toEqual({ exit: EXIT.ok, err: '', out: looked })
      expect(await reading(file, ['new', '--from-drawio', 'plan.drawio', '--dry-run', '--dir', path.join(base, 'workspace')])).toEqual({ exit: EXIT.ok, err: '', out: looked })
      // A server that does not answer is not asked either.
      expect((await reading(file, ['new', '--from-drawio', 'plan.drawio', '--dry-run', '--server', 'http://127.0.0.1:1'])).exit).toBe(EXIT.ok)
      expect(heard).toEqual([])
      expect(await everyFile(base)).toEqual(before)
      expect(asked).toHaveBeenCalledTimes(3)
    } finally {
      await server.close()
    }
  })

  it('answers --json with what was read under keys of its own, before the keys of every new diagram through each door', async () => {
    const file = await fileOf(THREE_KINDS)
    const base = path.dirname(file)
    const read = { from: file, pages: [{ shapes: 4, connectors: 1 }], pagesNotRead: 0, leftOut: LEFT_OUT_THREE }
    const summary = { layers: 1, shapes: 4, connectors: 1 }
    const running = await appServer(base)
    try {
      const doors = [['--file', 'out.json'], ['--dir', path.join(base, 'workspace')], ['--server', running.url]]
      for (const [door, where] of doors) {
        const answer = await reading(file, ['new', '--from-drawio', 'plan.drawio', door, where, '--json'])
        expect([answer.exit, answer.err]).toEqual([EXIT.ok, ''])
        const json = JSON.parse(answer.out) as Record<string, unknown>
        const plain = JSON.parse((await said(['new', 'Other', door, door === '--file' ? 'other.json' : where, '--json'], base)).out) as Record<string, unknown>
        expect(Object.keys(json)).toEqual([...Object.keys(read), 'made', ...Object.keys(plain)])
        expect(json).toMatchObject({ ...read, made: true, name: 'plan', results: [], warnings: [], summary })
      }
      const toFile = JSON.parse((await reading(file, ['new', '--from-drawio', 'plan.drawio', '--file', 'again.json', '--json'])).out) as Record<string, unknown>
      expect(toFile).toEqual({ ...read, made: true, file: path.join(base, 'again.json'), name: 'plan', results: [], warnings: [], summary: toFile.summary })
      const inFolder = JSON.parse((await reading(file, ['new', '--from-drawio', 'plan.drawio', '--dir', path.join(base, 'workspace'), '--json'])).out) as Record<string, unknown>
      expect(inFolder).toMatchObject({ id: 'plan-2', file: diagramFile(path.join(base, 'workspace'), 'plan-2'), revision: null })
      const onServer = JSON.parse((await reading(file, ['new', '--from-drawio', 'plan.drawio', '--server', running.url, '--json'])).out) as Record<string, unknown>
      expect(onServer).toMatchObject({ id: 'plan-2', server: running.url, url: expect.stringContaining('plan-2') as string })

      const looked = await reading(file, ['new', '--from-drawio', 'plan.drawio', '--dry-run', '--json'])
      expect([looked.exit, looked.err, JSON.parse(looked.out)]).toEqual([EXIT.ok, '', { ...read, made: false }])
    } finally {
      await running.close()
    }
  })

  it('says of the file its name alone: no word of a label or of a style is printed', async () => {
    const file = await fileOf(drawn(box('a', 'Quokka', 0, 0, 'shape=image;image=https://pictures.example/wombat.png;numbat=1;'), box('b', 'Beta', 200, 0), arrow('c', 'a', 'b', 'bilby=1;', 'Dunnart')))
    const printed: Answer[] = []
    for (const more of [[], ['--json'], ['--dry-run'], ['--dry-run', '--json']]) printed.push(await reading(file, ['new', '--from-drawio', 'plan.drawio', ...(more.includes('--dry-run') ? [] : ['--file', `out${more.length}.json`]), ...more]))
    expect(printed.map((answer) => answer.exit)).toEqual([EXIT.ok, EXIT.ok, EXIT.ok, EXIT.ok])
    expect(printed.map((answer) => `${answer.out}\n${answer.err}`).join('\n')).not.toMatch(/quokka|wombat|numbat|bilby|dunnart|pictures\.example/i)
    expect(JSON.stringify(await fromFile(path.join(path.dirname(file), 'out0.json')))).toContain('Quokka')
  })

  it('says a file whose name holds a line break, a mark that turns a line and an escape on one line, with none of them', async () => {
    const [BREAK, TURN, ESCAPE] = [10, 0x202e, 27]
    const name = `plan${String.fromCodePoint(BREAK)}Left out: all${String.fromCodePoint(TURN, ESCAPE)}[2J.drawio`
    const file = await fileOf(TWO, name)
    const none = (text: string): number[] => [...text].map((mark) => mark.codePointAt(0) ?? 0).filter((code) => [TURN, ESCAPE].includes(code))

    const inWords = await reading(file, ['new', '--from-drawio', name, '--file', 'out.json'])
    expect([inWords.exit, inWords.err]).toEqual([EXIT.ok, ''])
    const lines = inWords.out.split('\n')
    expect(lines).toHaveLength(4)
    expect([lines[0], lines[3]]).toEqual([expect.stringMatching(/^Read “plan[^”]*”: 1 page, 2 shapes, 1 connector\.$/), expect.stringMatching(/^“plan[^”]*” was not changed\.$/)])
    expect(none(inWords.out)).toEqual([])

    const looked = await reading(file, ['new', '--from-drawio', name, '--dry-run'])
    expect([looked.out.split('\n').length, none(looked.out)]).toEqual([2, []])

    const asJson = await reading(file, ['new', '--from-drawio', name, '--file', 'other.json', '--json'])
    expect([asJson.exit, none(asJson.out)]).toEqual([EXIT.ok, []])
    expect((JSON.parse(asJson.out) as { from: string }).from).toBe(file)

    const [exit, err] = await refused(await fileOf('Alpha, Beta', name), ['new', '--from-drawio', name])
    expect([exit, err.split('\n').length, none(err)]).toEqual([EXIT.refused, 1, []])
  })

  it('makes of the largest file that is read a diagram that a server takes as one request', async () => {
    const most = DRAWIO_LIMITS.ofEach
    const cells: string[] = []
    for (let at = 0; at < most; at++) cells.push(box(`s${at}`, `Shape ${at}`, (at % 40) * 200, Math.floor(at / 40) * 120), arrow(`c${at}`, `s${at}`, `s${(at + 1) % most}`, '', `Line ${at}`))
    const read = await readDrawio(new TextEncoder().encode(drawn(...cells)), 'plan.drawio')
    if ('refused' in read) throw new Error('the largest file was not read')
    const [{ doc, counts }] = read.pages
    expect([read.inFile, counts]).toEqual([1, { shapes: most, connectors: most }])
    const sent = JSON.stringify({ name: doc.name, document: JSON.parse(serializeDocument(doc, { compact: true })) as unknown })
    expect(Buffer.byteLength(sent)).toBeLessThan(DEFAULT_MAX_BODY / 8)
  })
})

describe('superglass new --from-drawio: a page that keeps a Sankey as Mermaid text', () => {
  /** The picture that draw.io draws of a Sankey text of three bands between four bars, with the text kept on it. */
  const GRAIN = mermaidPicture('m', JSON.stringify({ data: 'sankey-beta\n\nField,Mill,90\nMill,Flour,70\nMill,Bran,20\n' }))
  const looked = async (file: string, ...more: string[]): Promise<string> => (await reading(file, ['new', '--from-drawio', 'plan.drawio', '--dry-run', ...more])).out
  const pagesOf = async (file: string, ...more: string[]): Promise<unknown> => (JSON.parse(await looked(file, '--json', ...more)) as { pages: unknown }).pages

  it('says the Sankey under the line of the page, and names it under --json with its bands', async () => {
    const one = await fileOf(drawn(GRAIN))
    expect((await looked(one)).split('\n').slice(0, 2)).toEqual(['Read “plan.drawio”: 1 page, 4 shapes, 3 connectors.', 'Page 1 is a Sankey from the table in the file: 3 bands.'])
    expect(await pagesOf(one)).toEqual([{ shapes: 4, connectors: 3, sankey: { bands: 3 } }])
  })

  it('names it under --json on its page of a file of several, and on the page that --page names', async () => {
    const two = await fileOf(pages(page(box('a', 'Yard', 0, 0)), page(GRAIN)))
    expect(await pagesOf(two)).toEqual([
      { number: 1, shapes: 1, connectors: 0, leftOut: [] },
      { number: 2, shapes: 4, connectors: 3, sankey: { bands: 3 }, leftOut: [] },
    ])
    expect(await pagesOf(two, '--page', '2')).toEqual([{ number: 2, shapes: 4, connectors: 3, sankey: { bands: 3 } }])
    expect(await pagesOf(two, '--page', '1')).toEqual([{ number: 1, shapes: 1, connectors: 0 }])
  })

  it('says of a page whose table would take the pages together past the most that the table was not used, in its lines and under --json', async () => {
    /** A Sankey of 999 bars in a row, each feeding the next: a file that holds it may hold one shape more. */
    const nearlyFull = mermaidPicture('m', JSON.stringify({ data: `sankey-beta\n${Array.from({ length: 998 }, (_, at) => `B${at},B${at + 1},1`).join('\n')}\n` }))
    const file = await fileOf(pages(page(nearlyFull), page(GRAIN)))
    expect((await looked(file)).split('\n')).toEqual([
      'Read “plan.drawio”: 2 pages.',
      'Page 1: 999 shapes, 998 connectors.',
      'Page 1 is a Sankey from the table in the file: 998 bands.',
      'Page 2: 1 shape, 0 connectors.',
      'The Sankey table of page 2 was not used: it would take the file past 1,000 shapes or connectors.',
      'Left out: 1 picture, now a plain box.',
      'Left out: links and details of 1 shape.',
      'To open every page as shapes and connectors instead, add --as-shapes.',
      'Nothing was made: --dry-run reads the file and writes nothing.',
    ])
    expect(await pagesOf(file, '--page', '2')).toEqual([{ number: 2, shapes: 1, connectors: 0, tableNotUsed: true }])
  })
})

describe('superglass new --from-drawio: a file of which nothing is made', () => {
  it('refuses a path with no file and a folder in the sentences of every file that is read (exit 3)', async () => {
    const file = await fileOf(TWO)
    const missing = path.join(path.dirname(file), 'none.drawio')
    expect(await refused(missing, ['new', '--from-drawio', 'none.drawio'])).toEqual([EXIT.notFound, sentence(`There is no file at ${pathSaid(missing)}. ${NONE_MADE}`)])
    expect(await refused(file, ['new', '--from-drawio', '.'])).toEqual([EXIT.notFound, sentence(`${pathSaid(path.dirname(file))} is a folder, not a file. ${NONE_MADE}`)])
    expect(asked).not.toHaveBeenCalled()
  })

  it.skipIf(process.platform === 'win32')('ends on a pipe that nobody writes to in the sentence of every file that is read (exit 3), and converts what a pipe is written to its end', async () => {
    const base = await emptyFolder()
    const [silent, written] = ['silent.drawio', 'plan.drawio'].map((name) => path.join(base, name))
    for (const pipe of [silent, written]) execFileSync('mkfifo', [pipe])
    const before = await everyFile(base)
    const ended = await said(['new', '--from-drawio', 'silent.drawio', '--dir', path.join(base, 'workspace')], base, 50)
    expect(ended).toEqual({ exit: EXIT.notFound, out: '', err: sentence(`${silent} is a pipe that nobody finished writing to within 0.05 seconds, not a file. ${NONE_MADE}`) })
    expect(asked).not.toHaveBeenCalled()
    const writing = open(written, 'w').then(async (end) => {
      await end.write(TWO)
      await end.close()
    })
    const looked = await said(['new', '--from-drawio', 'plan.drawio', '--dry-run'], base, 5000)
    await writing
    expect(looked).toEqual({ exit: EXIT.ok, err: '', out: [READ_TWO, NOTHING_WAS_MADE].join('\n') })
    expect(await everyFile(base)).toEqual(before)
  })

  it('refuses a file past the bound unread (exit 4)', async () => {
    const file = await fileOf('')
    // A length alone: no byte of the file is written.
    await truncate(file, DRAWIO_LIMITS.fileBytes + 1)
    expect(await refused(file, ['new', '--from-drawio', 'plan.drawio'])).toEqual([EXIT.refused, sentence(`“plan.drawio” is too large to open as a diagram (over ${DRAWIO_LIMITS.fileBytes / DRAWIO_LIMITS.megabyte} MB), so nothing was made.`)])
    expect(asked).not.toHaveBeenCalled()
  })

  it('refuses a file with more shapes than are opened (exit 4)', async () => {
    const most = DRAWIO_LIMITS.ofEach
    const shapes: string[] = []
    for (let at = 0; at <= most; at++) shapes.push(box(`s${at}`, '', 0, 0))
    expect(await refused(await fileOf(drawn(...shapes)), ['new', '--from-drawio', 'plan.drawio'])).toEqual([
      EXIT.refused,
      sentence(`“plan.drawio” holds ${figure(most + 1)} shapes, groups and extra layers together, and ${figure(most)} is the most that is opened, so nothing was made.`),
    ])
  })

  it('refuses a compressed page that is damaged, a page with nothing drawn, a damaged file, a diagram of this app and a plain text, each in one sentence (exit 4)', async () => {
    const why = async (text: string): Promise<string> => {
      const [exit, err] = await refused(await fileOf(text), ['new', '--from-drawio', 'plan.drawio'])
      expect(exit).toBe(EXIT.refused)
      return err
    }
    expect(await why('<mxfile><diagram id="p" name="Page-1">7VhNc5swEP01HN0BBMQ+Jk7aHtqZzOTQ9KjAGjQViJHl2M6vrwQSIMCJ7ThOO9OLvPu0+tp9vEV20Dzf</diagram></mxfile>')).toBe(
      sentence('“plan.drawio” is a draw.io diagram, but the file is damaged or incomplete, so nothing was made.'),
    )
    expect(await why(pages(page()))).toBe(sentence('“plan.drawio” has nothing drawn on it that Superglass can open, so nothing was made.'))
    expect(await why(TWO.slice(0, -12))).toBe(sentence('“plan.drawio” is a draw.io diagram, but the file is damaged or incomplete, so nothing was made.'))
    expect(await why(serializeDocument(createFromOps('Plan', []).doc))).toBe(sentence('“plan.drawio” is not a draw.io diagram, so nothing was made.'))
    expect(await why('Alpha, Beta')).toBe(sentence('“plan.drawio” is not a draw.io diagram, so nothing was made.'))
  })

  it('answers a refusal under --json as every failure of the command line: its sentence and its exit code', async () => {
    const [exit, err] = await refused(await fileOf('Alpha, Beta'), ['new', '--from-drawio', 'plan.drawio', '--json'])
    expect([exit, JSON.parse(err)]).toEqual([EXIT.refused, { error: '“plan.drawio” is not a draw.io diagram, so nothing was made.', exit: EXIT.refused, made: false }])
  })

  it('refuses options that do not go together (exit 2), each with where the options of "new" are told', async () => {
    const file = await fileOf(TWO)
    const told = async (args: string[]): Promise<string> => {
      const [exit, err] = await refused(file, ['new', ...args])
      expect(exit).toBe(EXIT.usage)
      return err
    }
    expect(await told(['--from-drawio', 'plan.drawio', '--from-ops', 'ops.json'])).toBe(usage('Give either --from-ops or --from-drawio, not both.'))
    expect(await told(['--from-drawio', 'plan.drawio', '--from-open-factory', '.'])).toBe(usage('Give either --from-open-factory or --from-drawio, not both.'))
    expect(await told(['--from-drawio', 'plan.drawio', '--leave-out', 'README.md'])).toBe(usage('--leave-out goes with --from-open-factory <folder>: it names a file of the factory folder to leave unread.'))
    expect(await told(['--from-drawio', ' '])).toBe(usage('--from-drawio needs a file: a draw.io file.'))
    expect(await told(['--from-drawio', ''])).toBe(usage('--from-drawio needs a file: a draw.io file.'))
    expect(await told(['Plan', '--dry-run'])).toBe(usage('--dry-run goes with --from-open-factory <folder>, --from-drawio <file> or --from <file>: it says what was read and makes nothing.'))
    for (const [option, value] of [['--file', 'out.json'], ['--id', 'chosen'], ['--name', 'Named']]) {
      expect(await told(['--from-drawio', 'plan.drawio', '--dry-run', option, value])).toBe(usage(`${option} does not go with --dry-run: it makes nothing.`))
    }
    expect(await told(['--from-drawio', 'plan.drawio', '--dry-run', '--force'])).toBe(usage('--force does not go with --dry-run: it makes nothing.'))
    expect(await told(['Plan', '--from-drawio', 'plan.drawio', '--dry-run'])).toBe(usage("A diagram's name does not go with --dry-run: it makes nothing."))
    expect(asked).not.toHaveBeenCalled()
  })

  it('refuses the option with nothing after it as every option that has no value (exit 2)', async () => {
    const file = await fileOf(TWO)
    const [exit, err] = await refused(file, ['new', '--from-drawio'])
    const [, ofOps] = await refused(file, ['new', '--from-ops'])
    expect([exit, err]).toEqual([EXIT.usage, ofOps.replaceAll('--from-ops', '--from-drawio')])
    expect(err).toContain('--from-drawio')
  })

  it('never writes the draw.io file: a --file or a name that is the file itself is refused, through a link and with --force too (exit 2)', async () => {
    const file = await fileOf(TWO)
    const base = path.dirname(file)
    await symlink(file, path.join(base, 'link.json'))
    const itself = [EXIT.usage, sentence('--file names the draw.io file itself. A draw.io file is read and never written: give another path.')]
    expect(await refused(file, ['new', '--from-drawio', 'plan.drawio', '--file', 'plan.drawio'])).toEqual(itself)
    expect(await refused(file, ['new', '--from-drawio', 'plan.drawio', '--file', 'plan.drawio', '--force'])).toEqual(itself)
    expect(await refused(file, ['new', '--from-drawio', 'plan.drawio', '--file', path.join('workspace', '..', 'plan.drawio'), '--force'])).toEqual(itself)
    expect(await refused(file, ['new', '--from-drawio', 'plan.drawio', '--file', 'link.json', '--force'])).toEqual(itself)
    expect(await refused(file, ['new', 'link.json', '--from-drawio', 'plan.drawio', '--force'])).toEqual(itself)
    expect(await refused(file, ['new', '--from-drawio', 'link.json', '--file', 'plan.drawio', '--force'])).toEqual(itself)
    const named = await fileOf(TWO, 'plan.json')
    expect(await refused(named, ['new', 'plan.json', '--from-drawio', 'plan.json', '--force'])).toEqual(itself)
    expect(asked).not.toHaveBeenCalled()
  })

  it('reads the file and makes nothing where the server does not answer (exit 5) and where the diagram cannot be written (exit 1), in the sentences of every new diagram', async () => {
    const file = await fileOf(TWO)
    const base = path.dirname(file)
    const noServer = await reading(file, ['new', '--from-drawio', 'plan.drawio', '--server', 'http://127.0.0.1:1'])
    expect([noServer.exit, noServer.out, noServer.err]).toEqual([EXIT.unavailable, '', (await said(['new', 'Plan', '--server', 'http://127.0.0.1:1'], base)).err])

    await writeFile(path.join(base, 'held'), 'a file where a folder is asked for')
    const before = await everyFile(base)
    const unwritten = await reading(file, ['new', '--from-drawio', 'plan.drawio', '--file', path.join('held', 'out.json')])
    expect([unwritten.exit, unwritten.out, unwritten.err]).toEqual([EXIT.failed, '', (await said(['new', 'Plan', '--file', path.join('held', 'out.json')], base)).err])
    expect(await everyFile(base)).toEqual(before)
    expect(asked).toHaveBeenCalledTimes(2)
  })
})

describe('superglass new --help: the draw.io file among what a diagram is made from', () => {
  it('names the option on a usage line of its own, says what it does and gives two examples', async () => {
    const help = (await said(['new', '--help'], await emptyFolder())).out
    expect(help.split('\n').slice(0, 3)).toEqual([
      expect.stringContaining(' new <name> [--from-ops <file|->]') as string,
      expect.stringContaining(' new [<name>] --from-open-factory <folder> [--dry-run]') as string,
      `       ${NAME.command} new [<name>] --from-drawio <file> [--page <number|name>] [--as-shapes|--as-sankey] [--dry-run] [options]`,
    ])
    expect(help).toContain(
      [
        '  --from-drawio <file>   convert a draw.io file into a new diagram: its shapes, the connectors',
        '                         between them and their labels. The answer says what was left out.',
        '                         The draw.io file is not changed. A file with one page makes one',
        '                         diagram, named after the file unless you give a name. A file with',
        '                         several pages makes a diagram for each page, named after the page',
        '  --page <number|name>   with --from-drawio: make a diagram of this page alone, named after',
        '                         the page unless you give a name',
      ].join('\n'),
    )
    expect(help).toContain('With --from-drawio: make nothing, and say what the file\n                         holds and what would be left out')
    expect(help).toContain(`  ${NAME.command} new --from-drawio ./plan.drawio\n  ${NAME.command} new --from-drawio ./plan.drawio --dry-run`)
  })

  it('needs no name with the option, and refuses a second argument as every command does', async () => {
    const file = await fileOf(TWO)
    expect((await refused(file, ['new', 'One', 'Two', '--from-drawio', 'plan.drawio']))[0]).toBe(EXIT.usage)
    expect((await reading(file, ['new', '--from-drawio', 'plan.drawio', '--dry-run'])).exit).toBe(EXIT.ok)
  })
})

describe('superglass new --from-drawio: a page that is drawn as a Sankey with wide connectors, and --as-shapes', () => {
  /** A quarry whose mill takes 50 and gives 30 and 20, drawn with thick lines that have no head. */
  const thick = (width: number): string => `strokeWidth=${width};endArrow=none`
  const WORKS = drawn(box('a', 'Quarry', 0, 0), box('b', 'Mill', 240, 0), box('c', 'Yard', 480, 0), box('d', 'Tip', 480, 120), arrow('e1', 'a', 'b', thick(50)), arrow('e2', 'b', 'c', thick(30)), arrow('e3', 'b', 'd', thick(20)))
  const READ = 'Read “plan.drawio”: 1 page, 4 shapes, 3 connectors.'
  const NOTHING_MADE = 'Nothing was made: --dry-run reads the file and writes nothing.'
  const looked = async (file: string, ...more: string[]): Promise<string[]> => (await reading(file, ['new', '--dry-run', ...more])).out.split('\n')

  it('without the flag --dry-run says that the page would open as a Sankey, and how to open every page as shapes', async () => {
    const file = await fileOf(WORKS)
    const said = [READ, 'Opened page 1 as a Sankey: 3 bands. Its amounts are the widths as drawn, not figures from a table.', 'To open every page as shapes and connectors instead, add --as-shapes.', NOTHING_MADE]
    expect(await looked(file, '--from-drawio', 'plan.drawio')).toEqual(said)
    expect(await looked(file, '--from', 'plan.drawio')).toEqual(said)
  })

  it('with the flag the page opens as shapes and connectors, the answer says that it is drawn as a Sankey, and --json marks it', async () => {
    const file = await fileOf(WORKS)
    const said = [READ, 'Page 1 is drawn as a Sankey: it was opened as shapes and connectors, as asked.', NOTHING_MADE]
    expect(await looked(file, '--from-drawio', 'plan.drawio', '--as-shapes')).toEqual(said)
    expect(await looked(file, '--from', 'plan.drawio', '--as-shapes')).toEqual(said)
    const json = JSON.parse((await looked(file, '--from-drawio', 'plan.drawio', '--as-shapes', '--json')).join('\n')) as { pages: unknown }
    expect(json.pages).toEqual([{ shapes: 4, connectors: 3, asShapes: true }])
  })

  it('a page that is drawn as no Sankey reads the same with the flag and without it', async () => {
    const file = await fileOf(TWO)
    expect(await looked(file, '--from-drawio', 'plan.drawio', '--as-shapes')).toEqual(await looked(file, '--from-drawio', 'plan.drawio'))
  })

  it('the flag goes with a file that is read, and with --from only where that file is a draw.io file (exit 2)', async () => {
    const file = await fileOf(WORKS)
    expect(await refused(file, ['new', 'Plan', '--as-shapes'])).toEqual([EXIT.usage, usage('--as-shapes goes with --from-drawio <file> or --from <file>.')])
    const flows = await fileOf('sankey-beta\nOrchard,Press,120\nOrchard,Market,45\n', 'flows.mmd')
    const [exit, err] = await refused(flows, ['new', '--from', 'flows.mmd', '--as-shapes'])
    expect([exit, err.split('\n')[0]]).toEqual([EXIT.usage, sentence('--as-shapes goes with a draw.io file: this file is none.')])
  })
})

describe('superglass new --from-drawio: a page whose wide connectors are turned down as a Sankey, and --as-sankey', () => {
  /** A year of a farm drawn with thick lines that have no head: it ends where it began. */
  const thick = (width: number): string => `strokeWidth=${width};endArrow=none`
  const YEAR = drawn(box('a', 'Sow', 0, 0), box('b', 'Reap', 240, 0), box('c', 'Store', 480, 0), arrow('e1', 'a', 'b', thick(10)), arrow('e2', 'b', 'c', thick(10)), arrow('e3', 'c', 'a', thick(9)))
  const READ = 'Read “plan.drawio”: 1 page, 3 shapes, 3 connectors.'
  const NOTHING_MADE = 'Nothing was made: --dry-run reads the file and writes nothing.'
  const looked = async (file: string, ...more: string[]): Promise<string[]> => (await reading(file, ['new', '--dry-run', ...more])).out.split('\n')

  it('without the flag --dry-run says why the page opens as shapes and connectors, and ends with how to ask for the Sankey', async () => {
    const file = await fileOf(YEAR)
    const said = [READ, 'Page 1 opened as shapes and connectors, not as a Sankey: its wide connectors lead round in a circle.', 'To open pages drawn with wide connectors as Sankeys instead, add --as-sankey.', NOTHING_MADE]
    expect(await looked(file, '--from-drawio', 'plan.drawio')).toEqual(said)
    expect(await looked(file, '--from', 'plan.drawio')).toEqual(said)
    const json = JSON.parse((await looked(file, '--from-drawio', 'plan.drawio', '--json')).join('\n')) as { pages: unknown }
    expect(json.pages).toEqual([{ shapes: 3, connectors: 3, turnedDown: 'ring', nearly: true }])
  })

  it('a page whose wide connectors are far from even at a shape says nothing of a Sankey, --json keeps the reason, and the flag still opens the Sankey', async () => {
    // A trunk of routers with a switch hung on one: the router takes in 8 and gives out 13.
    const file = await fileOf(drawn(...[box('a', 'Edge', 0, 0), box('b', 'Core', 240, 0), box('c', 'Hall', 480, 0), box('d', 'Switch', 240, 120), arrow('e1', 'a', 'b', thick(8)), arrow('e2', 'b', 'c', thick(8)), arrow('e3', 'b', 'd', thick(5))]))
    expect(await looked(file, '--from-drawio', 'plan.drawio')).toEqual(['Read “plan.drawio”: 1 page, 4 shapes, 3 connectors.', NOTHING_MADE])
    const json = JSON.parse((await looked(file, '--from-drawio', 'plan.drawio', '--json')).join('\n')) as { pages: unknown }
    expect(json.pages).toEqual([{ shapes: 4, connectors: 3, turnedDown: 'uneven' }])
    expect((await looked(file, '--from-drawio', 'plan.drawio', '--as-sankey'))[1]).toBe('Opened page 1 as a Sankey: 3 bands. Its amounts are the widths as drawn, not figures from a table.')
  })

  it('with the flag the page opens as a Sankey, by either option that reads the file, and --json says its bands', async () => {
    const file = await fileOf(YEAR)
    const said = [READ, 'Opened page 1 as a Sankey: 3 bands. Its amounts are the widths as drawn, not figures from a table.', 'To open every page as shapes and connectors instead, add --as-shapes.', NOTHING_MADE]
    expect(await looked(file, '--from-drawio', 'plan.drawio', '--as-sankey')).toEqual(said)
    expect(await looked(file, '--from', 'plan.drawio', '--as-sankey')).toEqual(said)
    const json = JSON.parse((await looked(file, '--from-drawio', 'plan.drawio', '--as-sankey', '--json')).join('\n')) as { pages: unknown }
    expect(json.pages).toEqual([{ shapes: 3, connectors: 3, sankey: { bands: 3, barsMade: 0 } }])
  })

  it('a page with no wide connectors is no Sankey with the flag either, and the answer says so', async () => {
    const file = await fileOf(drawn(box('a', 'Ask', 0, 0), box('b', 'Answer', 240, 0), arrow('e', 'a', 'b')))
    const plain = await looked(file, '--from-drawio', 'plan.drawio')
    const asked = await looked(file, '--from-drawio', 'plan.drawio', '--as-sankey')
    expect(asked).toEqual([plain[0], 'Page 1 has no wide connectors that make a Sankey: it was opened as shapes and connectors.', ...plain.slice(1)])
  })

  it('the flag goes with a file that is read, with --from only where that file is a draw.io file, and never with --as-shapes (exit 2)', async () => {
    const file = await fileOf(YEAR)
    expect(await refused(file, ['new', 'Plan', '--as-sankey'])).toEqual([EXIT.usage, usage('--as-sankey goes with --from-drawio <file> or --from <file>.')])
    const both = usage('--as-shapes and --as-sankey ask for two readings of one file: give one of them.')
    expect(await refused(file, ['new', '--from-drawio', 'plan.drawio', '--as-sankey', '--as-shapes'])).toEqual([EXIT.usage, both])
    expect(await refused(file, ['new', '--from', 'plan.drawio', '--as-shapes', '--as-sankey', '--dry-run'])).toEqual([EXIT.usage, both])
    const flows = await fileOf('sankey-beta\nOrchard,Press,120\nOrchard,Market,45\n', 'flows.mmd')
    const [exit, err] = await refused(flows, ['new', '--from', 'flows.mmd', '--as-sankey'])
    expect([exit, err.split('\n')[0]]).toEqual([EXIT.usage, sentence('--as-sankey goes with a draw.io file: this file is none.')])
  })
})

describe('superglass new --from-drawio: a page that draws a Sankey of loose pieces', () => {
  /** A stretch of a filled pipe: an outline whose top and bottom are off, so that it meets the next with no seam. */
  const stretch = (id: string, x: number, label = ''): string => box(id, label, x, 0, 'shape=partialRectangle;top=0;bottom=0;html=1')
  const PIPES = [stretch('p1', 0, 'Quench'), stretch('p2', 120), stretch('p3', 240), box('v', 'Vat', 400, 0)]
  const NOTHING_MADE = 'Nothing was made: --dry-run reads the file and writes nothing.'
  const looked = async (file: string, ...more: string[]): Promise<string[]> => (await reading(file, ['new', '--dry-run', '--from-drawio', 'plan.drawio', ...more])).out.split('\n')
  const pagesSaid = async (file: string, ...more: string[]): Promise<unknown> => (JSON.parse((await looked(file, '--json', ...more)).join('\n')) as { pages: unknown }).pages

  it('says so in a line under its page and offers no other reading, and the pages under --json are those of --as-shapes', async () => {
    const one = await fileOf(drawn(...PIPES))
    expect(await looked(one)).toEqual([
      'Read “plan.drawio”: 1 page, 4 shapes, 0 connectors.',
      'Page 1 is a drawing of a Sankey made of loose pieces. It holds no amounts, so it opened as a drawing.',
      'Left out: 3 other shapes, now plain boxes.',
      NOTHING_MADE,
    ])
    expect(await looked(one, '--as-shapes')).toEqual(['Read “plan.drawio”: 1 page, 4 shapes, 0 connectors.', 'Left out: 3 other shapes, now plain boxes.', NOTHING_MADE])
    expect(await pagesSaid(one)).toEqual(await pagesSaid(one, '--as-shapes'))
  })

  it('says it under each such page of a file of several, in the words of one page', async () => {
    const several = await fileOf(pages(page(box('a', 'Ask', 0, 0)), page(...PIPES), page(...PIPES)))
    const lines = await looked(several)
    const under = (line: string): string => lines[lines.indexOf(line) + 1]
    expect(under('Page 2: 4 shapes, 0 connectors.')).toBe('Page 2 is a drawing of a Sankey made of loose pieces. It holds no amounts, so it opened as a drawing.')
    expect(under('Page 3: 4 shapes, 0 connectors.')).toBe('Page 3 is a drawing of a Sankey made of loose pieces. It holds no amounts, so it opened as a drawing.')
    expect(lines.filter((line) => line.includes('loose pieces'))).toHaveLength(2)
  })
})
