import { execFileSync } from 'node:child_process'
import { link, mkdir, mkdtemp, open, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { startServer } from '../../server/app'
import type { RunningServer } from '../../server/app'
import { modelNeedsDiagramWords, modelOutsideWords, modelStandsWords, notAddedWords } from '../../src/drop/modelWords'
import { FILE_LIMITS } from '../../src/files/limits'
import { sha256 } from '../../src/files/sha256'
import { fileWords } from '../../src/files/words'
import { readOf } from '../../src/solid/model/answerHeld'
import type { ModelRead, ModelRefusal } from '../../src/solid/model/index'
import { answerTo } from '../../src/solid/model/jobs'
import { ball, binaryStl, cube } from '../../src/solid/model/testing/figures'
import { loadedWith } from '../../src/testing/imports'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'
import { fileStillOpen } from './files'

/** `superglass files add <a 3D model file> --diagram`: the file is read, the diagram keeps its small form, and one shape stands by it. */

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82, 9])
const FORM_TYPE = 'application/octet-stream'

/** A made-up model: a cube of twelve triangles, as a binary STL. */
let crane: Buffer
/** What the reader makes of it. */
let craneRead: Extract<ModelRead, { ok: true }>
let craneSolid: { triangles: number; box: number[]; plain?: true }
/** Another made-up model, twice as wide: its file lies outside every folder of a diagram. */
let far: Buffer

let root: string
let running: RunningServer

const stlOf = async (corners: ArrayLike<number>): Promise<Buffer> => Buffer.from(await binaryStl(corners).arrayBuffer())

/** The reader as the thread runs it, in this realm. */
const readHere = async (bytes: Uint8Array): Promise<ModelRead> => readOf(await answerTo({ n: 0, ask: 'read', file: new Blob([bytes as Uint8Array<ArrayBuffer>]) }), 0)

/** What the command handed its reader, in the order of its calls. */
const handed: Uint8Array[] = []

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-model-files-'))
  crane = await stlOf(cube())
  const read = await readHere(crane)
  if (!read.ok) throw new Error('the made-up model is not read')
  craneRead = read
  craneSolid = { triangles: read.triangles, box: read.box, ...(read.plain ? { plain: true as const } : {}) }
  const appDir = path.join(root, 'app')
  for (const folder of [appDir, path.join(root, 'served'), path.join(root, 'folder'), path.join(root, 'own')]) await mkdir(folder, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  await writeFile(path.join(root, 'outside.stl'), crane)
  far = await stlOf(cube().map((along, place) => (place % 3 === 0 ? 2 * along : along)))
  await writeFile(path.join(root, 'far.stl'), far)
  running = await startServer({ dir: path.join(root, 'served'), port: 0, appDir })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

beforeEach(() => {
  handed.length = 0
})

interface Ran {
  code: number
  out: string
  err: string
  json: () => any
}

/** Runs a command; its reader of models is `reader`, which is counted. `more`: what else of its Io a row names. */
async function superglass(args: string[], reader: (bytes: Uint8Array) => Promise<ModelRead> = readHere, stdin = '', more: Partial<Io> = {}): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => stdin,
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: root,
    readModel: (bytes) => {
      handed.push(bytes)
      return reader(bytes)
    },
    ...more,
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n'), json: () => JSON.parse(out.join('\n')) }
}

const refuses = (why: ModelRefusal, had?: number) => async (): Promise<ModelRead> => ({ ok: false, why, ...(had === undefined ? {} : { had }) })

const WAYS = [
  ['through a server', () => ['--server', running.url], () => path.join(root, 'served')],
  ['on a folder, with no server', () => ['--dir', path.join(root, 'folder')], () => path.join(root, 'folder')],
] as const

describe.each(WAYS)('superglass files add <a 3D model file> --diagram %s', (how, where, dir) => {
  const id = how === 'through a server' ? 'yard-served' : 'yard-folder'
  const drawing = (): string => path.join(dir(), `${id}.superglass.json`)
  const saved = async (): Promise<{ files: Record<string, any>; nodes: Record<string, any> }> => JSON.parse(await readFile(drawing(), 'utf8'))
  const model = (name = 'crane.stl'): string => path.join(dir(), name)
  /** The hashes of the store and the bytes of the drawing: what a refusal leaves as it was. */
  const kept = async (): Promise<{ store: string[]; drawing: string }> => ({
    store: ((await superglass(['files', '--json', ...where()])).json().files as Array<{ hash: string }>).map((file) => file.hash).sort(),
    drawing: await readFile(drawing(), 'utf8'),
  })
  const add = (file: string, more: string[] = [], reader = readHere, io: Partial<Io> = {}): Promise<Ran> => superglass(['files', 'add', file, '--diagram', id, ...more, ...where()], reader, '', io)

  beforeAll(async () => {
    await writeFile(model(), crane)
    expect((await superglass(['new', id, ...where()])).code).toBe(EXIT.ok)
  })

  it('stands the model as one shape of kind art whose file names one new entry with its solid; the store holds the form and not the file', async () => {
    const ran = await add(model(), ['--json'])
    expect(ran.code).toBe(EXIT.ok)
    const form = { hash: sha256(craneRead.stored), bytes: craneRead.stored.length, type: FORM_TYPE, name: 'crane.stl.solid' }
    expect(ran.json()).toMatchObject({ ...form, known: false, id, results: [{ op: 'addShape' }], model: { ...craneSolid, had: 12 } })
    expect(Object.keys(ran.json())).toEqual(expect.arrayContaining(['hash', 'bytes', 'type', 'name', 'known', 'where', 'id', 'revision', 'results', 'warnings', 'model']))
    const now = await saved()
    expect(now.files).toEqual({ f1: { ...form, solid: craneSolid } })
    expect(Object.values(now.nodes)).toMatchObject([{ kind: 'art', label: 'Crane', file: 'f1' }])
    expect((await kept()).store).toEqual([form.hash])
    expect(form.hash).not.toBe(sha256(crane))
    expect(handed).toHaveLength(1)
  })

  it('says in the outline that the shape is a 3D model of its own', async () => {
    expect((await superglass(['outline', id, ...where()])).out).toContain('own 3D model')
  })

  it('makes one entry and two shapes of the same file added twice, and says that it stands with its triangles', async () => {
    const ran = await add(model())
    expect(ran.out).toContain(`Already here: "crane.stl.solid", ${FORM_TYPE}`)
    expect(ran.out).toContain(sha256(craneRead.stored))
    expect(ran.out).toContain(modelStandsWords(12, 12))
    const now = await saved()
    expect(Object.keys(now.files)).toEqual(['f1'])
    expect(Object.values(now.nodes).map((node) => [node.kind, node.file])).toEqual([['art', 'f1'], ['art', 'f1']])
  })

  it('stands a third shape on the same entry by one addShape with the card that the answer printed and the solid of its key model', async () => {
    const { hash, bytes, type, name, model: said } = (await add(model(), ['--json'])).json()
    const ops = JSON.stringify([{ op: 'addShape', kind: 'art', label: 'Again', file: { hash, bytes, type, name, solid: { triangles: said.triangles, box: said.box, ...(said.plain ? { plain: true } : {}) } } }])
    expect((await superglass(['apply', id, '-', ...where()], readHere, ops)).code).toBe(EXIT.ok)
    const now = await saved()
    expect(Object.keys(now.files)).toEqual(['f1'])
    expect(Object.values(now.nodes).map((node) => node.file)).toEqual(['f1', 'f1', 'f1', 'f1'])
    expect(Object.values(now.nodes).at(-1)).toMatchObject({ kind: 'art', label: 'Again' })
  })

  it('names the entry by --name and the shape by --label, or after the name with no ending', async () => {
    await writeFile(model('export-0042.stl'), await stlOf(ball(8, 5)))
    await add(model('export-0042.stl'), ['--name', 'tower-crane.stl'])
    await add(model('export-0042.stl'), ['--name', 'tower-crane.stl', '--label', 'Lift'])
    const now = await saved()
    expect(now.files.f2.name).toBe('tower-crane.stl.solid')
    expect(Object.values(now.nodes).slice(-2).map((node) => [node.label, node.file])).toEqual([['Tower crane', 'f2'], ['Lift', 'f2']])
  })

  it.each([600, 6000])('hands the reader an array whose buffer is exactly as long as a file of %i bytes', async (length) => {
    await writeFile(model('short.stl'), new Uint8Array(length).fill(7))
    expect((await add(model('short.stl'))).code).toBe(EXIT.refused)
    expect(handed.map((bytes) => [bytes.byteLength, bytes.buffer.byteLength, bytes.byteOffset])).toEqual([[length, length, 0]])
  })

  it('writes no line break, no escape of a terminal and no mark that turns the text of a file name raw: in the answer, with --json and in a refusal', async () => {
    const [lineBreak, escape, turn] = [10, 27, 0x202e].map((code) => String.fromCharCode(code))
    const named = model(`hook${lineBreak}up${escape}[31m${turn}.stl`)
    await writeFile(named, await stlOf(ball(6, 4)))
    const said = [await add(named), await add(named, ['--json']), await add(named, ['--json', '--name', `arm${lineBreak}up${escape}[31m${turn}.stl`]), await add(named, [], refuses('empty')), await superglass(['files', 'add', named, ...where()])]
    expect(said.map((ran) => ran.code)).toEqual([EXIT.ok, EXIT.ok, EXIT.ok, EXIT.refused, EXIT.refused])
    for (const { out, err } of said) {
      const all = out + err
      expect([all.includes(escape), all.includes(turn), all.includes(`hook${lineBreak}`), all.includes(`arm${lineBreak}`)]).toEqual([false, false, false, false])
    }
  })

  it('refuses a model file that is given with no --diagram: the reader is never asked and nothing is stored', async () => {
    const before = await kept()
    const ran = await superglass(['files', 'add', model(), ...where()])
    expect([ran.code, ran.err]).toEqual([EXIT.refused, expect.stringContaining(modelNeedsDiagramWords('crane.stl'))])
    expect(handed).toEqual([])
    expect(await kept()).toEqual(before)
  })

  it.each([
    ['that lies outside the folder', () => path.join(root, 'outside.stl'), 'outside.stl'],
    ['at a path that climbs out of the folder', () => path.join(dir(), 'deeper', '..', '..', 'outside.stl'), 'outside.stl'],
    ['behind a link in the folder that leads out of it', () => model('linked.stl'), 'linked.stl'],
  ])('refuses a model file %s: the reader is never asked, the store and the drawing stay byte for byte', async (_, file, name) => {
    await symlink(path.join(root, 'outside.stl'), model('linked.stl')).catch(() => undefined)
    const before = await kept()
    const ran = await add(file())
    expect([ran.code, ran.err]).toEqual([EXIT.refused, expect.stringContaining(modelOutsideWords(name, dir()))])
    expect(handed).toEqual([])
    expect(await kept()).toEqual(before)
  })

  /** The command's own reader of the added file, with `then` run once the file is open and read: what another program may do to the disk in that moment. */
  const onceOpen = (then: () => Promise<void>): Partial<Io> => ({
    readAdded: async (...asked) => {
      const read = await fileStillOpen(...asked)
      await then()
      return read
    },
  })

  it.each([
    ['a link that leads out of the folder while it is opened and into the folder afterwards', 'turned.stl', (at: string) => symlink(path.join(root, 'far.stl'), at), (next: string) => symlink(model(), next)],
    ['a file of the folder whose place another file of the folder takes once it is open', 'swapped.stl', (at: string) => writeFile(at, far), (next: string) => writeFile(next, crane)],
  ])('judges the file that it opened, %s: refused as outside the folder, the reader is never asked, the store and the drawing stay byte for byte', async (_, name, first, second) => {
    await first(model(name))
    const before = await kept()
    const turns = onceOpen(async () => {
      await second(model(`next-${name}`))
      await rename(model(`next-${name}`), model(name))
    })
    const ran = await add(model(name), [], readHere, turns)
    expect([ran.code, ran.err]).toEqual([EXIT.refused, expect.stringContaining(modelOutsideWords(name, dir()))])
    expect(handed).toEqual([])
    expect(await kept()).toEqual(before)
  })

  it('reads a second name that a file outside the folder has under it: the real path of that name lies under the folder', async () => {
    await link(path.join(root, 'far.stl'), model('second-name.stl'))
    const ran = await add(model('second-name.stl'))
    expect(ran.code).toBe(EXIT.ok)
    expect(handed.map((bytes) => Buffer.from(bytes).equals(far))).toEqual([true])
  })

  it.skipIf(process.platform === 'win32')('refuses a folder, a device and a pipe that nobody writes to before a byte is read: nothing is handed on or stored', async () => {
    await mkdir(model('deeper.stl'))
    execFileSync('mkfifo', [model('silent.stl')])
    const before = await kept()
    const refusals = [
      [model('deeper.stl'), 'is a folder, not a file.'],
      ['/dev/null', 'is a device, not a file.'],
      [model('silent.stl'), 'is a pipe that nobody finished writing to within 0.05 seconds, not a file.'],
    ]
    for (const [file, said] of refusals) {
      const ran = await add(file, [], readHere, { pipeWithin: 50 })
      expect([ran.code, ran.err]).toEqual([EXIT.notFound, expect.stringContaining(said)])
    }
    expect(handed).toEqual([])
    expect(await kept()).toEqual(before)
  })

  it.skipIf(process.platform === 'win32')('refuses a model that came through a pipe in the folder as outside it: no plain file was opened, so nothing is handed on or stored', async () => {
    execFileSync('mkfifo', [model('written.stl')])
    const before = await kept()
    const writing = open(model('written.stl'), 'w').then(async (end) => {
      await end.write(crane)
      await end.close()
    })
    const ran = await add(model('written.stl'), [], readHere, { pipeWithin: 5000 })
    await writing
    expect([ran.code, ran.err]).toEqual([EXIT.refused, expect.stringContaining(modelOutsideWords('written.stl', dir()))])
    expect(handed).toEqual([])
    expect(await kept()).toEqual(before)
  })

  it('refuses a model for a diagram that is not there before the reader is asked, and stores nothing', async () => {
    const before = await kept()
    const ran = await superglass(['files', 'add', model(), '--diagram', 'no-such-yard', ...where()])
    expect(ran.code).toBe(EXIT.notFound)
    expect(handed).toEqual([])
    expect(await kept()).toEqual(before)
  })

  /** Every word of a reader, by the word that the command says it in: `Record` holds the list whole. */
  const EVERY_WORD: Record<ModelRefusal, ModelRefusal> = {
    'not-binary-stl': 'not-binary-stl',
    'cut-short': 'cut-short',
    empty: 'empty',
    'not-finite': 'not-finite',
    'too-many': 'too-many',
    'too-fine': 'too-fine',
    'not-3mf': 'not-3mf',
    'too-large': 'too-large',
    'no-faces': 'no-faces',
    'not-ply': 'not-ply',
    packed: 'packed',
    elsewhere: 'elsewhere',
    'named-twice': 'elsewhere',
    'not-obj': 'not-obj',
    'not-amf': 'not-amf',
    'too-slow': 'too-slow',
    'no-worker': 'failed',
    stopped: 'stopped',
    failed: 'failed',
  }

  it.each(Object.entries(EVERY_WORD) as Array<[ModelRefusal, ModelRefusal]>)('refuses a file that its reader refused as %s in the sentence of the app, and writes nothing', async (why, saidAs) => {
    const before = await kept()
    const ran = await add(model(), [], refuses(why, 2_400_000))
    expect([ran.code, ran.err]).toEqual([EXIT.refused, expect.stringContaining(notAddedWords('crane.stl', saidAs, 2_400_000))])
    expect(ran.err).not.toMatch(/browser|drop/i)
    expect(handed).toHaveLength(1)
    expect(await kept()).toEqual(before)
  })

  it('takes a file that the teller of a drop does not call a model as before, whatever its ending: a picture named as an STL is stored as it came', async () => {
    await writeFile(model('photo.stl'), PNG)
    const ran = await add(model('photo.stl'), ['--json'])
    expect(ran.json()).toMatchObject({ hash: sha256(PNG), type: 'image/png', name: 'photo.stl' })
    expect(ran.json().model).toBeUndefined()
    expect(Object.values((await saved()).nodes).at(-1)).toMatchObject({ kind: 'image', label: 'photo.stl' })
    expect((await superglass(['files', 'add', model('photo.stl'), ...where()])).out).toContain('Already here: "photo.stl", image/png')
    expect(handed).toEqual([])
  })
})

describe('superglass files add <a 3D model file> --diagram with a diagram that is a file of its own', () => {
  const alone = (): string => path.join(root, 'own', 'alone.superglass.json')
  const add = (file: string, more: string[] = []): Promise<Ran> => superglass(['files', 'add', file, '--diagram', alone(), ...more])

  beforeAll(async () => {
    await writeFile(path.join(root, 'own', 'crane.stl'), crane)
    expect((await superglass(['new', 'Alone', '--file', alone()])).code).toBe(EXIT.ok)
  })

  it('keeps the form inside the diagram with its solid, and the diagram is read back with a 3D model of its own', async () => {
    const ran = await add(path.join(root, 'own', 'crane.stl'), ['--json'])
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.json()).toMatchObject({ name: 'crane.stl.solid', bytes: craneRead.stored.length, model: { ...craneSolid, had: 12 } })
    const now = JSON.parse(await readFile(alone(), 'utf8'))
    expect(now.files.f1).toMatchObject({ name: 'crane.stl.solid', bytes: craneRead.stored.length, hash: sha256(craneRead.stored), solid: craneSolid })
    expect(now.files.f1.data).toBe(`data:${FORM_TYPE};base64,${Buffer.from(craneRead.stored).toString('base64')}`)
    expect(Object.values(now.nodes)).toMatchObject([{ kind: 'art', label: 'Crane', file: 'f1' }])
    expect((await superglass(['outline', alone()])).out).toContain('own 3D model')
  })

  it('stands a model file that is larger than a file inside a diagram may be, where its form fits, and says both counts of one that is made coarser', async () => {
    const file = path.join(root, 'own', 'ball.stl')
    const big = await stlOf(ball(250, 241))
    await writeFile(file, big)
    const ran = await add(file)
    expect(ran.code).toBe(EXIT.ok)
    const { solid, bytes } = JSON.parse(await readFile(alone(), 'utf8')).files.f2
    expect(big.length).toBeGreaterThan(2 * 1024 * 1024)
    expect(bytes).toBeLessThanOrEqual(2 * 1024 * 1024)
    expect(solid.triangles).toBeLessThanOrEqual(100_000)
    expect(solid.triangles).toBeLessThan(120_000)
    expect(ran.out).toContain(modelStandsWords(120_000, solid.triangles))
  })

  it('refuses a model file that lies outside the folder of the diagram, and leaves the diagram byte for byte', async () => {
    const before = await readFile(alone(), 'utf8')
    const ran = await add(path.join(root, 'outside.stl'))
    expect([ran.code, ran.err]).toEqual([EXIT.refused, expect.stringContaining(modelOutsideWords('outside.stl', path.join(root, 'own')))])
    expect(handed).toEqual([])
    expect(await readFile(alone(), 'utf8')).toBe(before)
  })
})

describe('superglass files add <a 3D model file> --diagram where the operation refuses after the form is stored', () => {
  it('leaves the form in the store, as a picture is left there, and the drawing as it was: a table of files that is full', async () => {
    const where = ['--dir', path.join(root, 'full')]
    await mkdir(path.join(root, 'full'), { recursive: true })
    await writeFile(path.join(root, 'full', 'crane.stl'), crane)
    expect((await superglass(['new', 'depot', ...where])).code).toBe(EXIT.ok)
    const named = Array.from({ length: FILE_LIMITS.entries }, (_, at) => ({ op: 'addShape', kind: 'image', file: { hash: at.toString(16).padStart(64, '0'), bytes: 1, type: 'image/png', name: `photo-${at}.png` } }))
    expect((await superglass(['apply', 'depot', '-', ...where], readHere, JSON.stringify(named))).code).toBe(EXIT.ok)
    const before = await readFile(path.join(root, 'full', 'depot.superglass.json'), 'utf8')
    const ran = await superglass(['files', 'add', path.join(root, 'full', 'crane.stl'), '--diagram', 'depot', ...where])
    expect([ran.code, ran.err]).toEqual([EXIT.refused, expect.stringContaining(fileWords.tableFullNamed('crane.stl.solid'))])
    expect(await readFile(path.join(root, 'full', 'depot.superglass.json'), 'utf8')).toBe(before)
    expect(((await superglass(['files', '--json', ...where])).json().files as Array<{ hash: string }>).map((file) => file.hash)).toEqual([sha256(craneRead.stored)])
  })
})

describe('what the command that adds a file loads', () => {
  it('neither the index of the readers of models nor the end of the page, which would carry the worker of the page', () => {
    const loaded = loadedWith('cli/commands/files.ts').files
    expect(loaded).toContain('cli/modelThread.ts')
    expect(loaded).not.toContain('src/solid/model/index.ts')
    expect(loaded).not.toContain('src/solid/model/client.ts')
  })
})
