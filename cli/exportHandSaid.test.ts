import { mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import { createDocument, createEdge, createNode } from '../src/model/defaults'
import type { ArchDocument, NodeItem } from '../src/model/types'
import { serializeDocument } from '../src/model/validate'
import { FIELDS } from '../src/openFactory/fields'
import type { Drawn } from '../src/openFactory/fields'
import { folderByHand } from '../src/openFactory/folderByHand'
import { loadSample } from '../src/samples'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * `superglass export <diagram> --what open-factory` for a factory that a person drew by hand with the shapes of
 * the pack: the dry run says the files that would be written or each shape that stands in the way, and --out
 * writes a card, one foreman and its workers into a folder that is new or empty, never over anything. A
 * drawing that was made from a folder is answered as before.
 */

const folders: string[] = []

async function emptyFolder(): Promise<string> {
  const folder = await realpath(await mkdtemp(path.join(tmpdir(), 'export-by-hand-')))
  folders.push(folder)
  return folder
}

async function said(args: string[], cwd: string): Promise<{ exit: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd, home: cwd }
  const exit = await run(args, io)
  return { exit, out: out.join('\n'), err: err.join('\n') }
}

const everyFile = async (folder: string): Promise<string[]> => (await readdir(folder, { recursive: true })).sort()

afterAll(async () => {
  for (const folder of folders) await rm(folder, { recursive: true, force: true })
})

/** A shape as a person draws it: of a kind of the pack or of no pack, with its name and its facts. */
type Shape = [kind: Drawn | null, label: string, facts?: Record<string, string>]

/** A drawing of these shapes, with a line between each pair of `lines`, as nobody made it from a folder. */
function drawn(shapes: readonly Shape[], lines: ReadonlyArray<[from: number, to: number]> = []): ArchDocument {
  const doc = createDocument('Bike workshop')
  const nodes = shapes.map(([kind, label, facts], nth): NodeItem => ({ ...createNode({ ...(kind === null ? {} : { concept: FIELDS[kind].concept }), layerId: doc.groundLayerId, id: `shape-${nth + 1}` }), label, ...(facts === undefined ? {} : { factory: { facts } }) }))
  for (const node of nodes) doc.nodes[node.id] = node
  for (const [from, to] of lines) {
    const line = createEdge({ source: nodes[from].id, target: nodes[to].id })
    doc.edges[line.id] = line
  }
  return doc
}

const NAME = 'bike-workshop'

/** A workspace that holds the drawing as the diagram `NAME`; `more`: keys that its file has beside the drawing. */
async function workspaceOf(doc: ArchDocument, more: Record<string, unknown> = {}): Promise<string> {
  const workspace = await emptyFolder()
  await writeFile(path.join(workspace, `${NAME}.superglass.json`), JSON.stringify({ ...JSON.parse(serializeDocument(doc)), ...more }))
  return workspace
}

const exported = (workspace: string, ...more: string[]) => said(['export', NAME, '--what', 'open-factory', '--dir', workspace, ...more], workspace)

/** A workshop of a card, a foreman and three workers, two lines, and a fact that no file has a place for. */
const WORKSHOP: Shape[] = [
  ['configuration', 'Bike workshop', { 'workerDefaults.model': 'fable-large', speed: 'slow' }],
  ['foreman', 'Lead-mechanic', { model: 'fable-large' }],
  ['worker', 'Wheel-builder'],
  ['worker', 'Brake-fitter'],
  ['worker', 'Painter'],
]
const LINES: Array<[number, number]> = [
  [1, 2],
  [1, 3],
]
const PATHS = ['factory.yaml', 'workers/Lead-mechanic/worker.md', 'workers/Wheel-builder/worker.md', 'workers/Brake-fitter/worker.md', 'workers/Painter/worker.md']

const DRY_RUN = [
  'The factory folder of "Bike workshop", made from the drawing: 5 files, 166 bytes.',
  `Files: ${PATHS.join(', ')}.`,
  'Not written: speed of "Bike workshop". A factory folder has no place for it: it stays in the drawing.',
  'Not written: 2 lines between shapes. No line is written yet: they stay in the drawing.',
  'Not written: a repository. The drawing names none: add yours in factory.yaml.',
]

/** The same workshop with three things in the way: a second foreman, a card that names nothing to work with, and a shape of no pack. */
const FAULTY: Shape[] = [['configuration', 'Bike workshop'], ['foreman', 'Lead-mechanic'], ['foreman', 'Night mechanic'], [null, 'Parts shelf'], ['worker', 'Painter']]

const THREE_FAULTS = [
  'Nothing is written: 3 things in the drawing stand in the way.',
  '  "Night mechanic": a second foreman. A factory has one: change this shape to a Factory worker.',
  '  "Bike workshop": names no model and no harness for the workers. Give it one of the two.',
  '  "Parts shelf": not a shape of the pack Open Factory Spec. Take it out of the drawing.',
]

const NONE = 'superglass: This drawing holds no factory folder. Draw one with: npx superglass new --from-open-factory <folder>'

describe('superglass export <diagram> --what open-factory, of a factory that was drawn by hand', () => {
  it('says with --dry-run what would be written and what would not, and makes no file anywhere', async () => {
    const workspace = await workspaceOf(drawn(WORKSHOP, LINES))
    const before = await everyFile(workspace)
    expect(await exported(workspace, '--dry-run')).toEqual({ exit: EXIT.ok, out: DRY_RUN.join('\n'), err: '' })
    expect(await everyFile(workspace)).toEqual(before)
  })

  it('answers --json with the name, each file by path and bytes, that nothing was written, and what is not written', async () => {
    const workspace = await workspaceOf(drawn(WORKSHOP, LINES))
    expect(JSON.parse((await exported(workspace, '--dry-run', '--json')).out)).toEqual({
      factory: 'Bike workshop',
      files: [95, 47, 8, 8, 8].map((bytes, nth) => ({ path: PATHS[nth], bytes })),
      bytes: 166,
      written: false,
      drawnByHand: true,
      notWritten: [{ why: 'noPlace', shape: 'Bike workshop', fact: 'speed' }, { why: 'lines', lines: 2 }, { why: 'noRepository' }],
    })
  })

  it('writes with --out exactly the files of the maker into a folder that is not there, and the reader refuses nothing of them', async () => {
    const doc = drawn(WORKSHOP, LINES)
    const workspace = await workspaceOf(doc)
    const answer = await exported(workspace, '--out', 'out/shop')
    expect(answer).toEqual({ exit: EXIT.ok, out: [...DRY_RUN, `Wrote 5 files to out/shop: ${PATHS.join(', ')}.`].join('\n'), err: '' })
    const made = folderByHand(doc)
    const folder = path.join(workspace, 'out', 'shop')
    expect((await everyFile(folder)).filter((one) => one.endsWith('.md') || one.endsWith('.yaml'))).toEqual([...PATHS].sort())
    for (const file of 'files' in made ? made.files : []) expect(new Uint8Array(await readFile(path.join(folder, file.path)))).toEqual(file.bytes)
    const read = JSON.parse((await said(['new', '--from-open-factory', folder, '--dry-run', '--json'], workspace)).out)
    expect([read.files.length, read.unreadable, read.notRead, read.spec.found, read.acrossFiles.found]).toEqual([5, [], [], 0, 0])
  })

  it('draws the written folder again with the same shapes, by kind and by name', async () => {
    const doc = drawn(WORKSHOP)
    const workspace = await workspaceOf(doc)
    await exported(workspace, '--out', 'shop')
    const again = path.join(workspace, 'again.superglass.json')
    expect((await said(['new', 'Again', '--from-open-factory', 'shop', '--file', again], workspace)).exit).toBe(EXIT.ok)
    const shapes = (nodes: Record<string, { concept?: string; label: string }>): string[] => Object.values(nodes).map((node) => `${node.concept}: ${node.label}`).sort()
    expect(shapes(JSON.parse(await readFile(again, 'utf8')).nodes)).toEqual(shapes(doc.nodes))
  })

  it('refuses the same command a second time into the same folder (exit 4), and no byte of the folder moves', async () => {
    const workspace = await workspaceOf(drawn(WORKSHOP))
    await exported(workspace, '--out', 'shop')
    const folder = path.join(workspace, 'shop')
    const stands = async (): Promise<string[]> => Promise.all((await everyFile(folder)).map(async (one) => `${one} ${(await stat(path.join(folder, one), { bigint: true })).mtimeNs}`))
    const before = await stands()
    expect(await exported(workspace, '--out', 'shop')).toEqual({
      exit: EXIT.refused,
      out: '',
      err: 'superglass: Nothing was written: shop is not empty. A factory drawn by hand is written into a new or an empty folder: nothing is written over.',
    })
    expect(await stands()).toEqual(before)
  })

  it('refuses --replace (exit 4) before the disk is looked at: no folder is made', async () => {
    const workspace = await workspaceOf(drawn(WORKSHOP))
    const before = await everyFile(workspace)
    expect(await exported(workspace, '--out', 'shop', '--replace')).toEqual({
      exit: EXIT.refused,
      out: '',
      err: 'superglass: --replace does not go with a factory that was drawn by hand: it is written into a new or an empty folder, and nothing is written over.',
    })
    expect(await everyFile(workspace)).toEqual(before)
  })

  it('answers a drawing with three faults the same with --dry-run and with --out (exit 4), and makes no folder', async () => {
    const workspace = await workspaceOf(drawn(FAULTY))
    const before = await everyFile(workspace)
    const refused = { exit: EXIT.refused, out: THREE_FAULTS.join('\n'), err: '' }
    expect(await exported(workspace, '--dry-run')).toEqual(refused)
    expect(await exported(workspace, '--out', 'shop')).toEqual(refused)
    expect(await everyFile(workspace)).toEqual(before)
  })

  it('answers --json of a refused drawing with the count and, for each thing, its kind, its shape and its sentence', async () => {
    const workspace = await workspaceOf(drawn(FAULTY))
    const answer = await exported(workspace, '--dry-run', '--json')
    expect(answer.exit).toBe(EXIT.refused)
    expect(JSON.parse(answer.out)).toEqual({
      drawnByHand: true,
      written: false,
      found: 3,
      things: [
        { kind: 'secondForeman', shape: 'Night mechanic', sentence: THREE_FAULTS[1].trim() },
        { kind: 'noModelNoHarness', shape: 'Bike workshop', sentence: THREE_FAULTS[2].trim() },
        { kind: 'notOfThePack', shape: 'Parts shelf', sentence: THREE_FAULTS[3].trim() },
      ],
    })
  })

  it('answers the same of a diagram of a workspace, of a file, and through a running server', async () => {
    const workspace = await workspaceOf(drawn(WORKSHOP, LINES))
    const file = path.join(workspace, `${NAME}.superglass.json`)
    expect((await said(['export', file, '--what', 'open-factory', '--dry-run'], await emptyFolder())).out).toBe(DRY_RUN.join('\n'))
    const base = await emptyFolder()
    const appDir = path.join(base, 'app')
    await mkdir(appDir)
    await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><head><title>Superglass test app</title></head><body></body></html>')
    const running = await startServer({ dir: workspace, port: 0, appDir, watch: false })
    try {
      expect((await said(['export', NAME, '--what', 'open-factory', '--dry-run', '--server', running.url], base)).out).toBe(DRY_RUN.join('\n'))
    } finally {
      await running.close()
    }
  })

  it('docs/open-factory.md shows what the dry run and the write of that drawing say, to the letter', async () => {
    const page = await readFile(fileURLToPath(new URL('../docs/open-factory.md', import.meta.url)), 'utf8')
    expect(page).toContain(`$ superglass export ${NAME} --what open-factory --dry-run\n${DRY_RUN.join('\n')}\n\`\`\``)
    expect(page).toContain(`$ superglass export ${NAME} --what open-factory --out out/shop\n${[...DRY_RUN, `Wrote 5 files to out/shop: ${PATHS.join(', ')}.`].join('\n')}\n\`\`\``)
  })

  it('answers a drawing at the bound of its shapes in 22 lines, and --json holds twenty things', async () => {
    const shelves = Array.from({ length: 19_999 }, (_, nth): Shape => [null, `Shelf-${nth + 1}`])
    const workspace = await workspaceOf(drawn([['configuration', 'Bike workshop'], ...shelves]))
    const answer = await exported(workspace, '--dry-run')
    const lines = answer.out.split('\n')
    expect([answer.exit, lines.length]).toEqual([EXIT.refused, 22])
    expect(lines[0]).toBe('Nothing is written: 20,001 things in the drawing stand in the way.')
    expect(lines[21]).toBe('  and 19,981 more, 20,001 in all: these 20 are the ones that --json names too.')
    expect(JSON.parse((await exported(workspace, '--dry-run', '--json')).out).things).toHaveLength(20)
  }, 120_000)
})

describe('superglass export <diagram> --what open-factory, of a drawing that goes the road of before', () => {
  it('says of a drawing whose only shape of the kind is a skill that it holds no factory folder (exit 4), with --replace too', async () => {
    const workspace = await workspaceOf(drawn([['skill', 'Truing a wheel'], [null, 'Parts shelf']]))
    expect(await exported(workspace, '--dry-run')).toEqual({ exit: EXIT.refused, out: '', err: NONE })
    expect(await exported(workspace, '--out', 'shop', '--replace')).toEqual({ exit: EXIT.refused, out: '', err: NONE })
  })

  it('counts a worker that was added by hand to a drawing made from a folder as a new shape, as before', async () => {
    const workspace = await emptyFolder()
    await exported(workspace, '--out', 'shop', '--dir', await workspaceOf(drawn(WORKSHOP)))
    const file = path.join(workspace, 'made.superglass.json')
    await said(['new', 'Made', '--from-open-factory', 'shop', '--file', file], workspace)
    const made = JSON.parse(await readFile(file, 'utf8'))
    const worker = Object.values<NodeItem>(made.nodes).find((node) => node.concept === FIELDS.worker.concept)
    await writeFile(file, JSON.stringify({ ...made, nodes: { ...made.nodes, 'by-hand': { ...worker, id: 'by-hand', label: 'Night-fitter' } } }))
    const answer = await said(['export', file, '--what', 'open-factory', '--dry-run', '--json'], workspace)
    expect(answer.exit).toBe(EXIT.ok)
    expect(JSON.parse(answer.out)).toMatchObject({ factory: 'Bike workshop', differs: { newShapes: 1 } })
    expect(JSON.parse(answer.out)).not.toHaveProperty('drawnByHand')
  })

  it.each(['open-factory-ticket-line', 'open-factory-page-line'])('answers the example %s, which holds shapes of the pack and keeps no folder, with what stands in the way (exit 4, as before)', async (id) => {
    const example = loadSample(id)
    if (example === null) throw new Error(`no example ${id}`)
    const answer = await exported(await workspaceOf(example), '--dry-run')
    expect(answer.exit).toBe(EXIT.refused)
    expect(answer.out.split('\n')[0]).toMatch(/^Nothing is written: \d+ things in the drawing stand in the way\.$/)
  })

  it.each<[what: string, files: unknown[], says: RegExp | string[]]>([
    ['whose kept files are all left out', [{ path: '../shop/factory.yaml', text: 'name: other\n' }], /^superglass: This drawing holds no factory folder\./],
    ['that keeps files and no factory.yaml', [{ path: 'workers/Painter/worker.md', text: '---\n---\n' }], /The drawing keeps no factory\.yaml: a factory folder is not written without it\.$/],
    ['whose list of kept files is empty', [], DRY_RUN.slice(0, 1)],
  ])('answers the file of a hand-drawn drawing %s by what the file keeps', async (_what, files, says) => {
    const workspace = await workspaceOf(drawn(WORKSHOP), { factoryFolder: { files } })
    // What a file as it was written keeps is known of a file alone: a workspace and a server hand the drawing that was read.
    const answer = await said(['export', path.join(workspace, `${NAME}.superglass.json`), '--what', 'open-factory', '--dry-run'], workspace)
    if (Array.isArray(says)) expect(answer.out.split('\n').slice(0, 1)).toEqual(says)
    else expect(`${answer.out}${answer.err.split('\n')[0]}`).toMatch(says)
  })
})
