import { mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import { createDocument, createEdge, createNode } from '../src/model/defaults'
import type { ArchDocument, EdgeItem, NodeItem } from '../src/model/types'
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
 * writes a card, one foreman, its workers and the workflow that the drawing has into a folder that is new or
 * empty, never over anything. A drawing that was made from a folder is answered as before.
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

/** A drawing of these shapes, with a line between each pair of `lines` that bears the words given with it, as nobody made it from a folder. */
function drawn(shapes: readonly Shape[], lines: ReadonlyArray<[from: number, to: number, words?: string]> = []): ArchDocument {
  const doc = createDocument('Bike workshop')
  const nodes = shapes.map(([kind, label, facts], nth): NodeItem => ({ ...createNode({ ...(kind === null ? {} : { concept: FIELDS[kind].concept }), layerId: doc.groundLayerId, id: `shape-${nth + 1}` }), label, ...(facts === undefined ? {} : { factory: { facts } }) }))
  for (const node of nodes) doc.nodes[node.id] = node
  for (const [from, to, label] of lines) {
    const line = createEdge({ source: nodes[from].id, target: nodes[to].id, ...(label === undefined ? {} : { label }) })
    doc.edges[line.id] = line
  }
  return doc
}

const NAME = 'bike-workshop'

/** A workspace that holds the drawing as the diagram `name`; `more`: keys that its file has beside the drawing. */
async function workspaceOf(doc: ArchDocument, more: Record<string, unknown> = {}, name = NAME): Promise<string> {
  const workspace = await emptyFolder()
  await writeFile(path.join(workspace, `${name}.superglass.json`), JSON.stringify({ ...JSON.parse(serializeDocument(doc)), ...more }))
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
  'Not written: 2 lines between shapes. They say no part of a workflow: they stay in the drawing.',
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

/** A repair line: a card, a foreman and two workers, and a workflow of a start, three stages and an end, with a fact that no file has a place for, a line that is no part of the workflow and words on a line to a worker. */
const REPAIR = 'bike-repair'
const REPAIR_LINE: Shape[] = [
  ['configuration', 'Bike repair', { 'workerDefaults.model': 'fable-large' }],
  ['foreman', 'Lead-mechanic'],
  ['worker', 'Wheel-builder'],
  ['worker', 'Painter'],
  ['start', 'Start'],
  ['stage', 'check-in', { prompt: 'Write down what the bike needs.' }],
  ['stage', 'true-wheels', { prompt: 'True both wheels.', outputs: 'two wheels that run straight' }],
  ['stage', 'paint', { prompt: 'Paint the frame.', colour: 'red' }],
  ['end', 'End'],
]
const REPAIR_LINES: Array<[number, number, string?]> = [
  [4, 5],
  [5, 6, 'the wheels wobble'],
  [5, 7, 'the frame is scratched'],
  [5, 8, 'nothing to do'],
  [6, 7, 'the frame is scratched'],
  [6, 8, 'the frame is fine'],
  [7, 8],
  [5, 1],
  [6, 2],
  [7, 3, 'in the spray room'],
  [1, 2],
]
const REPAIR_PATHS = ['factory.yaml', 'workers/Lead-mechanic/worker.md', 'workers/Wheel-builder/worker.md', 'workers/Painter/worker.md']

const REPAIR_DRY_RUN = [
  'The factory folder of "Bike repair", made from the drawing: 4 files, 808 bytes.',
  `Files: ${REPAIR_PATHS.join(', ')}.`,
  'Not written: colour of paint. A factory folder has no place for it: it stays in the drawing.',
  'Not written: 1 line between shapes. It says no part of a workflow: it stays in the drawing.',
  'Not written: the words on 1 line to a worker. Such a line says who does a stage, and no more.',
  'Not written: a repository. The drawing names none: add yours in factory.yaml.',
]

const REPAIR_YAML = `schemaVersion: "0.1"
name: Bike repair
repositories: []
workerDefaults:
  model: fable-large
blueprint:
  worker: Lead-mechanic
  start:
    to: check-in
  stages:
    check-in:
      worker: Lead-mechanic
      prompt: Write down what the bike needs.
      to:
        - stage: true-wheels
          when: the wheels wobble
        - stage: paint
          when: the frame is scratched
        - stage: end
          when: nothing to do
    true-wheels:
      worker: Wheel-builder
      prompt: True both wheels.
      outputs: two wheels that run straight
      to:
        - stage: paint
          when: the frame is scratched
        - stage: end
          when: the frame is fine
    paint:
      worker: Painter
      prompt: Paint the frame.
      to: end
`

/** The kinds of shape that are written: the others, with their lines, are not yet. */
const WRITTEN: ReadonlySet<string> = new Set((['configuration', 'foreman', 'worker', 'start', 'stage', 'gate', 'end'] as const).map((kind) => FIELDS[kind].concept))

/** The same kinds with the three that are one file of plain values each: a runner, a webhook and a skill. */
const WRITTEN_WITH_PARTS: ReadonlySet<string> = new Set([...WRITTEN, ...(['runner', 'webhook', 'skill'] as const).map((kind) => FIELDS[kind].concept)])

/** An example without the shapes that are not written yet and their lines, each stage with a prompt, each gate with a prompt and outputs, and each of several ways on with words. */
function workflowAlone(example: ArchDocument, written = WRITTEN): ArchDocument {
  const doc = structuredClone(example)
  for (const node of Object.values(doc.nodes)) {
    if (!written.has(node.concept ?? '')) delete doc.nodes[node.id]
    else if (node.concept === FIELDS.stage.concept) node.factory = { ...node.factory, facts: { ...node.factory?.facts, prompt: `Do the work of ${node.label}.` } }
    else if (node.concept === FIELDS.gate.concept) node.factory = { ...node.factory, facts: { ...node.factory?.facts, prompt: `Ask a person at ${node.label}.`, outputs: 'yes or no' } }
  }
  const waysFrom = new Map<string, EdgeItem[]>()
  for (const line of Object.values(doc.edges)) {
    const to = doc.nodes[line.target.nodeId]
    if (doc.nodes[line.source.nodeId] === undefined || to === undefined) delete doc.edges[line.id]
    else if (to.concept === FIELDS.stage.concept || to.concept === FIELDS.end.concept) waysFrom.set(line.source.nodeId, [...(waysFrom.get(line.source.nodeId) ?? []), line])
  }
  for (const ways of waysFrom.values()) if (ways.length > 1) ways.forEach((way, nth) => (way.label = `way ${nth + 1}`))
  return doc
}

const shapesOf = (doc: ArchDocument): string[] => Object.values(doc.nodes).map((node) => `${node.concept} ${node.label}`).sort()
const linesOf = (doc: ArchDocument): string[] => Object.values(doc.edges).map((line) => `${doc.nodes[line.source.nodeId].label} > ${doc.nodes[line.target.nodeId].label}`).sort()

describe('superglass export <diagram> --what open-factory, of a hand-drawn factory with a workflow', () => {
  const exportedRepair = (workspace: string, ...more: string[]) => said(['export', REPAIR, '--what', 'open-factory', '--dir', workspace, ...more], workspace)

  it('says with --dry-run the same files as without the workflow, and each thing of the lines that is not written', async () => {
    const workspace = await workspaceOf(drawn(REPAIR_LINE, REPAIR_LINES), {}, REPAIR)
    expect(await exportedRepair(workspace, '--dry-run')).toEqual({ exit: EXIT.ok, out: REPAIR_DRY_RUN.join('\n'), err: '' })
    const without = await workspaceOf(drawn(REPAIR_LINE.filter(([kind]) => kind !== 'start' && kind !== 'stage' && kind !== 'end')), {}, REPAIR)
    expect((await exportedRepair(without, '--dry-run')).out.split('\n')[1]).toBe(REPAIR_DRY_RUN[1])
  })

  it('writes with --out the workflow into factory.yaml, and every new file of the disk lies under the folder that was named', async () => {
    const workspace = await workspaceOf(drawn(REPAIR_LINE, REPAIR_LINES), {}, REPAIR)
    const before = await everyFile(workspace)
    const answer = await exportedRepair(workspace, '--out', 'out/repair')
    expect(answer).toEqual({ exit: EXIT.ok, out: [...REPAIR_DRY_RUN, `Wrote 4 files to out/repair: ${REPAIR_PATHS.join(', ')}.`].join('\n'), err: '' })
    const fresh = (await everyFile(workspace)).filter((one) => !before.includes(one))
    expect(fresh.filter((one) => one !== 'out' && !one.startsWith(`out${path.sep}repair`))).toEqual([])
    expect(fresh.filter((one) => one.endsWith('.md') || one.endsWith('.yaml')).map((one) => path.relative(path.join('out', 'repair'), one).split(path.sep).join('/'))).toEqual([...REPAIR_PATHS].sort())
    expect(await readFile(path.join(workspace, 'out', 'repair', 'factory.yaml'), 'utf8')).toBe(REPAIR_YAML)
  })

  it('docs/open-factory.md shows the dry run of that drawing and its factory.yaml, to the letter', async () => {
    const page = await readFile(fileURLToPath(new URL('../docs/open-factory.md', import.meta.url)), 'utf8')
    expect(page).toContain(`$ superglass export ${REPAIR} --what open-factory --dry-run\n${REPAIR_DRY_RUN.join('\n')}\n\`\`\``)
    expect(page).toContain(`\`\`\`yaml\n${REPAIR_YAML}\`\`\``)
  })

  it('answers seven faults of a workflow with a line for each, the name of the shape first, and writes nothing (exit 4)', async () => {
    const faulty: Shape[] = [...REPAIR_LINE.slice(0, 5), ['stage', 'check-in'], ['stage', 'true/wheels', { prompt: 'True both wheels.' }], ['stage', 'paint', { prompt: 'Paint the frame.' }], ['end', 'End'], ['end', 'Sold']]
    const workspace = await workspaceOf(drawn(faulty, [[4, 5], [5, 6], [5, 7], [6, 8], [6, 2], [7, 3], [7, 2]]), {}, REPAIR)
    const before = await everyFile(workspace)
    expect(await exportedRepair(workspace, '--out', 'out/repair')).toEqual({
      exit: EXIT.refused,
      err: '',
      out: [
        'Nothing is written: 7 things in the drawing stand in the way.',
        '  Sold: a second Blueprint end. A workflow has one: delete this shape.',
        '  true/wheels: a slash in the name of a stage, which is a key of a file. Give it a name without one.',
        '  check-in: a stage with no prompt. Give it the fact prompt: what its worker does there.',
        '  paint: no line leads on from this stage. Draw one to the next stage, or to the end.',
        '  check-in: several lines lead on, and one bears no words. Type on each when it is taken.',
        '  check-in: no line says who does this stage. Draw one from it to the Foreman or to a worker.',
        '  paint: more than one line to a worker. One worker does a stage: keep one line.',
      ].join('\n'),
    })
    expect(await everyFile(workspace)).toEqual(before)
  })

  it('answers a stage named Yes, and a prompt and the words of a line with a mark that is not seen, each on its line, and writes nothing (exit 4)', async () => {
    const mark = (point: number): string => String.fromCodePoint(point)
    const shapes = REPAIR_LINE.map((one): Shape => (one[1] === 'check-in' ? ['stage', 'Yes', one[2]] : one[1] === 'paint' ? ['stage', 'paint', { prompt: `Paint${mark(0x202e)} the frame.` }] : one))
    const lines = REPAIR_LINES.map((one): [number, number, string?] => (one[0] === 5 && one[1] === 6 ? [5, 6, `the wheels${mark(0x200b)} wobble`] : one))
    const workspace = await workspaceOf(drawn(shapes, lines), {}, REPAIR)
    const before = await everyFile(workspace)
    expect(await exportedRepair(workspace, '--out', 'out/repair')).toEqual({
      exit: EXIT.refused,
      err: '',
      out: [
        'Nothing is written: 3 things in the drawing stand in the way.',
        '  Yes: other tools misread this name. Begin it with a letter; use no word such as yes or null.',
        '  paint: prompt is too long or holds a mark that is not seen. Type it again, plain.',
        '  Yes: the words on a line from it hold a mark that is not seen. Type them again, plain.',
      ].join('\n'),
    })
    expect(await everyFile(workspace)).toEqual(before)
  })

  it.each(['open-factory-ticket-line', 'open-factory-page-line'])('writes the example %s without what is not written yet, and the written folder is drawn again as that drawing, shapes and lines to the count', async (id) => {
    const example = loadSample(id)
    if (example === null) throw new Error(`no example ${id}`)
    const doc = workflowAlone(example)
    const workspace = await workspaceOf(doc)
    expect((await exported(workspace, '--out', 'made')).exit).toBe(EXIT.ok)
    const file = path.join(workspace, 'again.superglass.json')
    await said(['new', 'Again', '--from-open-factory', 'made', '--file', file], workspace)
    const again = JSON.parse(await readFile(file, 'utf8')) as ArchDocument
    expect(shapesOf(again)).toEqual(shapesOf(doc))
    expect(linesOf(again)).toEqual(linesOf(doc))
    expect([Object.keys(doc.nodes).length, Object.keys(doc.edges).length]).toEqual(id === 'open-factory-ticket-line' ? [11, 12] : [14, 16])
  })
})

describe('superglass export <diagram> --what open-factory, of an example with its runners, its webhooks and its skills', () => {
  /** The example with the three kinds too: each skill says when it is used, and a webhook that is signed names its scheme. */
  function withParts(example: ArchDocument): ArchDocument {
    const doc = workflowAlone(example, WRITTEN_WITH_PARTS)
    for (const node of Object.values(doc.nodes)) {
      const facts = node.factory?.facts ?? {}
      if (node.concept === FIELDS.skill.concept) node.factory = { ...node.factory, facts: { ...facts, description: `When ${node.label} is asked for.` } }
      else if (node.concept === FIELDS.webhook.concept && facts.authMode === 'signature') node.factory = { ...node.factory, facts: { ...facts, signatureScheme: 'standard-webhooks' } }
    }
    return doc
  }

  it.each([
    ['open-factory-ticket-line', 14, 14, 3],
    ['open-factory-page-line', 18, 19, 4],
  ])('writes the example %s with them, and the written folder is drawn again as that drawing, shapes and lines to the count', async (id, shapes, lines, parts) => {
    const example = loadSample(id)
    if (example === null) throw new Error(`no example ${id}`)
    const doc = withParts(example)
    const workspace = await workspaceOf(doc)
    const answer = await exported(workspace, '--out', 'made')
    expect([answer.exit, answer.out.split('\n').filter((one) => !one.startsWith('Not written:') && !one.startsWith('Files:') && !one.startsWith('Wrote ') && !one.startsWith('The factory folder of'))]).toEqual([EXIT.ok, []])
    const file = path.join(workspace, 'again.superglass.json')
    await said(['new', 'Again', '--from-open-factory', 'made', '--file', file], workspace)
    const again = JSON.parse(await readFile(file, 'utf8')) as ArchDocument
    expect(shapesOf(again)).toEqual(shapesOf(doc))
    expect(linesOf(again)).toEqual(linesOf(doc))
    const partsOf = Object.values(doc.nodes).filter((node) => WRITTEN_WITH_PARTS.has(node.concept ?? '') && !WRITTEN.has(node.concept ?? '')).length
    expect([Object.keys(doc.nodes).length, Object.keys(doc.edges).length, partsOf]).toEqual([shapes, lines, parts])
  })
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

/** A watch of the stars: a card, a foreman and a worker with two runners, a webhook, a skill of all workers and a skill of the worker. */
const WATCH = 'star-watch'
const WATCH_SHAPES: Shape[] = [
  ['configuration', 'Star watch', { 'workerDefaults.model': 'fable-large' }],
  ['foreman', 'Night-lead'],
  ['worker', 'Plate-reader', { model: 'fable-small' }],
  ['runner', 'Cold-shed', { os: 'linux', dockerImage: 'sky-tools', vcpus: '4', memoryGb: '16' }],
  ['runner', 'Glass-desk', { os: 'macos', 'mac.version': '15', computerUse: 'true' }],
  ['webhook', 'Sky-alert', { authMode: 'signature', signatureScheme: 'standard-webhooks', secretName: 'ALERT_SIGNING' }],
  ['skill', 'Star-chart', { description: 'How a chart of the night is read.', prompt: 'Read the chart from the top. Name each star once.' }],
  ['skill', 'Lens-care', { description: 'When a lens is cleaned.', prompt: 'Wipe from the middle out.' }],
]
/** From the card, the foreman and the worker to a runner, the last with words, and from the worker to its skill. */
const WATCH_LINES: Array<[number, number, string?]> = [[0, 3], [1, 4], [2, 3, 'when it is cold'], [2, 7]]
const WATCH_FILES: Array<[path: string, text: string]> = [
  ['factory.yaml', 'schemaVersion: "0.1"\nname: Star watch\nrepositories: []\nworkerDefaults:\n  model: fable-large\n  runner: Cold-shed\n'],
  ['workers/Night-lead/worker.md', '---\nworkerRole: foreman\nrunner: Glass-desk\n---\n'],
  ['workers/Plate-reader/worker.md', '---\nmodel: fable-small\nrunner: Cold-shed\n---\n'],
  ['runners/Cold-shed.yaml', 'platform:\n  os: linux\n  linux:\n    dockerImage: sky-tools\ninstanceShape:\n  vcpus: 4\n  memoryGb: 16\n'],
  ['runners/Glass-desk.yaml', 'platform:\n  os: macos\n  mac:\n    version: "15"\ncapabilities:\n  computerUse: true\n'],
  ['webhooks/Sky-alert.yaml', 'authMode: signature\nsignatureScheme: standard-webhooks\nsecretName: ALERT_SIGNING\n'],
  ['skills/Star-chart/SKILL.md', '---\nname: Star-chart\ndescription: How a chart of the night is read.\n---\nRead the chart from the top. Name each star once.\n'],
  ['workers/Plate-reader/skills/Lens-care/SKILL.md', '---\nname: Lens-care\ndescription: When a lens is cleaned.\n---\nWipe from the middle out.\n'],
]
const WATCH_PATHS = WATCH_FILES.map(([file]) => file)
const WATCH_DRY_RUN = [
  'The factory folder of "Star watch", made from the drawing: 8 files, 674 bytes.',
  `Files: ${WATCH_PATHS.join(', ')}.`,
  'Not written: the words on 1 line to a runner or to a skill. Such a line says which one, and no more.',
  'Not written: a repository. The drawing names none: add yours in factory.yaml.',
]

describe('superglass export <diagram> --what open-factory, of a factory with runners, a webhook and skills', () => {
  const exportedWatch = (workspace: string, ...more: string[]) => said(['export', WATCH, '--what', 'open-factory', '--dir', workspace, ...more], workspace)
  const watch = (): Promise<string> => workspaceOf(drawn(WATCH_SHAPES, WATCH_LINES), {}, WATCH)

  it('says with --dry-run a file for each runner, webhook and skill, and makes no file anywhere', async () => {
    const workspace = await watch()
    const before = await everyFile(workspace)
    expect(await exportedWatch(workspace, '--dry-run')).toEqual({ exit: EXIT.ok, out: WATCH_DRY_RUN.join('\n'), err: '' })
    expect(JSON.parse((await exportedWatch(workspace, '--dry-run', '--json')).out)).toMatchObject({
      files: WATCH_FILES.map(([file, text]) => ({ path: file, bytes: text.length })),
      bytes: 674,
      written: false,
      notWritten: [{ why: 'wordsToPart', lines: 1 }, { why: 'noRepository' }],
    })
    expect(await everyFile(workspace)).toEqual(before)
  })

  it('writes with --out each file to the letter, and every new file of the disk lies under the folder that was named', async () => {
    const workspace = await watch()
    const before = await everyFile(workspace)
    expect(await exportedWatch(workspace, '--out', 'out/watch')).toEqual({ exit: EXIT.ok, out: [...WATCH_DRY_RUN, `Wrote 8 files to out/watch: ${WATCH_PATHS.join(', ')}.`].join('\n'), err: '' })
    const fresh = (await everyFile(workspace)).filter((one) => !before.includes(one))
    expect(fresh.filter((one) => one !== 'out' && !one.startsWith(`out${path.sep}watch`))).toEqual([])
    expect(fresh.filter((one) => one.endsWith('.md') || one.endsWith('.yaml')).map((one) => path.relative(path.join('out', 'watch'), one).split(path.sep).join('/'))).toEqual([...WATCH_PATHS].sort())
    for (const [file, text] of WATCH_FILES) expect(await readFile(path.join(workspace, 'out', 'watch', file), 'utf8'), file).toBe(text)
  })

  it('refuses a second run into the same folder (exit 4) and moves no byte of it, and refuses --replace before the disk is looked at', async () => {
    const workspace = await watch()
    await exportedWatch(workspace, '--out', 'out/watch')
    const stands = async (): Promise<Array<[string, number, number]>> => Promise.all((await everyFile(workspace)).map(async (one): Promise<[string, number, number]> => [one, (await stat(path.join(workspace, one))).size, (await stat(path.join(workspace, one))).mtimeMs]))
    const before = await stands()
    const again = await exportedWatch(workspace, '--out', 'out/watch')
    expect([again.exit, again.out]).toEqual([EXIT.refused, ''])
    expect(again.err).toContain('Nothing was written: out/watch is not empty.')
    const replace = await exportedWatch(workspace, '--out', 'out/other', '--replace')
    expect([replace.exit, replace.out, replace.err]).toEqual([EXIT.refused, '', 'superglass: --replace does not go with a factory that was drawn by hand: it is written into a new or an empty folder, and nothing is written over.'])
    expect(await stands()).toEqual(before)
  })

  it('answers a runner, a webhook and a skill that cannot be written with a line for each, the name of the shape first (exit 4)', async () => {
    const faulty: Shape[] = [WATCH_SHAPES[0], WATCH_SHAPES[1], ['runner', 'Cold-shed', { dockerImage: 'sky-tools', vcpus: 'four', memoryGb: '16' }], ['webhook', 'Sky-alert', { authMode: 'signature', secretName: 'ALERT_SIGNING' }], ['skill', 'Star-chart']]
    const workspace = await workspaceOf(drawn(faulty), {}, WATCH)
    const before = await everyFile(workspace)
    expect(await exportedWatch(workspace, '--out', 'out/watch')).toEqual({
      exit: EXIT.refused,
      out: [
        'Nothing is written: 3 things in the drawing stand in the way.',
        '  Cold-shed: vcpus is no whole number from 1 up, of nine digits at most. Type one, such as 4.',
        '  Sky-alert: authMode says signature, and no signatureScheme says which. Add that fact.',
        '  Star-chart: a skill with no description. Give it the fact description: when a worker uses it.',
      ].join('\n'),
      err: '',
    })
    expect(JSON.parse((await exportedWatch(workspace, '--dry-run', '--json')).out).things.map((one: { kind: string; shape: string; fact?: string }) => [one.kind, one.shape, one.fact])).toEqual([
      ['notWholeNumber', 'Cold-shed', 'vcpus'],
      ['signatureNoScheme', 'Sky-alert', undefined],
      ['skillNoDescription', 'Star-chart', undefined],
    ])
    expect(await everyFile(workspace)).toEqual(before)
  })

  it('docs/open-factory.md shows the dry run of that drawing and the file of one of its runners, to the letter', async () => {
    const page = await readFile(fileURLToPath(new URL('../docs/open-factory.md', import.meta.url)), 'utf8')
    expect(page).toContain(`$ superglass export ${WATCH} --what open-factory --dry-run\n${WATCH_DRY_RUN.join('\n')}\n\`\`\``)
    expect(page).toContain(`\`runners/Cold-shed.yaml\`:\n\n\`\`\`yaml\n${WATCH_FILES[3][1]}\`\`\``)
  })
})

/** A ferry desk: a card, a foreman, a worker and a runner with a workflow of one stage, two automations, two scorers and a benchmark. */
const FERRY = 'ferry-desk'
const FERRY_SHAPES: Shape[] = [
  ['configuration', 'Ferry desk', { 'workerDefaults.model': 'fable-large' }],
  ['foreman', 'Dock-lead'],
  ['worker', 'Deck-hand'],
  ['runner', 'Pier-shed', { os: 'linux', dockerImage: 'harbour-tools' }],
  ['automation', 'Gauge-alarm', { enabled: 'true', triggers: 'webhook received', prompt: 'Read the gauge. Say how high the water stands.' }],
  ['automation', 'Monday-sweep', { triggers: 'schedule cron_fired (mondays: 0 6 * * 1)' }],
  ['scorer', 'Crossing-check', { passingScore: '0.8', labels: 'on time 1; late 0', rubric: 'On time means within five minutes.' }],
  ['scorer', 'Whole-trip', { scopeMode: 'task', passingScore: '1', labels: 'pass 1; fail 0', rubric: 'The boat came back.' }],
  ['benchmark', 'Rough-sea'],
  ['start', 'Start'],
  ['stage', 'Boarding', { prompt: 'Count who comes aboard.' }],
  ['end', 'End'],
]
/** The workflow; then from the first automation to the start, with words, and to the runner, from the second to the stage, from the first scorer to the foreman and the worker, and from the benchmark to the stage. */
const FERRY_LINES: Array<[number, number, string?]> = [[9, 10], [10, 11], [10, 2], [4, 9, 'when it rings'], [4, 3], [5, 10], [6, 1], [6, 2], [8, 10]]
const FERRY_FILES: Array<[path: string, text: string]> = [
  ['factory.yaml', 'schemaVersion: "0.1"\nname: Ferry desk\nrepositories: []\nworkerDefaults:\n  model: fable-large\nblueprint:\n  worker: Dock-lead\n  start:\n    to: Boarding\n  stages:\n    Boarding:\n      worker: Deck-hand\n      prompt: Count who comes aboard.\n      to: end\n'],
  ['workers/Dock-lead/worker.md', '---\nworkerRole: foreman\n---\n'],
  ['workers/Deck-hand/worker.md', '---\n---\n'],
  ['runners/Pier-shed.yaml', 'platform:\n  os: linux\n  linux:\n    dockerImage: harbour-tools\n'],
  ['automations/Gauge-alarm/automation.md', '---\nenabled: true\nrunner: Pier-shed\ntriggers:\n  - provider: webhook\n    event: received\n---\nRead the gauge. Say how high the water stands.\n'],
  ['automations/Monday-sweep/automation.md', '---\nstage: Boarding\ntriggers:\n  - provider: schedule\n    event: cron_fired\n    schedule:\n      name: mondays\n      cron: "0 6 * * 1"\n---\n'],
  ['scorers/Crossing-check/scorer.md', '---\nname: Crossing-check\npassingScore: 0.8\nworkers:\n  - Dock-lead\n  - Deck-hand\nlabels:\n  - value: on time\n    score: 1\n  - value: late\n    score: 0\n---\nOn time means within five minutes.\n'],
  ['scorers/Whole-trip/scorer.md', '---\nname: Whole-trip\nscopeMode: task\npassingScore: 1\nlabels:\n  - value: pass\n    score: 1\n  - value: fail\n    score: 0\n---\nThe boat came back.\n'],
  ['benchmarks/Rough-sea/suite.yaml', 'name: Rough-sea\nstage: Boarding\n'],
]
const FERRY_PATHS = FERRY_FILES.map(([file]) => file)
/** A sentence names eight files and counts the rest. */
const FERRY_NAMED = `${FERRY_PATHS.slice(0, 8).join(', ')} and 1 more`
const FERRY_DRY_RUN = [
  'The factory folder of "Ferry desk", made from the drawing: 9 files, 986 bytes.',
  `Files: ${FERRY_NAMED}.`,
  'Not written: the words on 1 line to what is started or judged. Such a line says which, and no more.',
  'Not written: a repository. The drawing names none: add yours in factory.yaml.',
]

describe('superglass export <diagram> --what open-factory, of a factory with automations, scorers and a benchmark', () => {
  const exportedFerry = (workspace: string, ...more: string[]) => said(['export', FERRY, '--what', 'open-factory', '--dir', workspace, ...more], workspace)
  const ferry = (): Promise<string> => workspaceOf(drawn(FERRY_SHAPES, FERRY_LINES), {}, FERRY)

  it('says with --dry-run a file for each automation, scorer and benchmark, and makes no file anywhere', async () => {
    const workspace = await ferry()
    const before = await everyFile(workspace)
    expect(await exportedFerry(workspace, '--dry-run')).toEqual({ exit: EXIT.ok, out: FERRY_DRY_RUN.join('\n'), err: '' })
    expect(JSON.parse((await exportedFerry(workspace, '--dry-run', '--json')).out)).toMatchObject({
      files: FERRY_FILES.map(([file, text]) => ({ path: file, bytes: text.length })),
      bytes: 986,
      written: false,
      notWritten: [{ why: 'wordsFromPart', lines: 1 }, { why: 'noRepository' }],
    })
    expect(await everyFile(workspace)).toEqual(before)
  })

  it('writes with --out each file to the letter under the folder that was named, as text and as --json, and the folder is drawn again to the count', async () => {
    const workspace = await ferry()
    const before = await everyFile(workspace)
    expect(await exportedFerry(workspace, '--out', 'out/ferry')).toEqual({ exit: EXIT.ok, out: [...FERRY_DRY_RUN, `Wrote 9 files to out/ferry: ${FERRY_NAMED}.`].join('\n'), err: '' })
    expect(JSON.parse((await exportedFerry(workspace, '--out', 'out/second', '--json')).out)).toMatchObject({ files: FERRY_FILES.map(([file, text]) => ({ path: file, bytes: text.length })), written: true })
    const fresh = (await everyFile(workspace)).filter((one) => !before.includes(one))
    expect(fresh.filter((one) => one !== 'out' && !one.startsWith(`out${path.sep}ferry`) && !one.startsWith(`out${path.sep}second`))).toEqual([])
    expect(fresh.filter((one) => one.startsWith(`out${path.sep}ferry`) && (one.endsWith('.md') || one.endsWith('.yaml'))).map((one) => path.relative(path.join('out', 'ferry'), one).split(path.sep).join('/'))).toEqual([...FERRY_PATHS].sort())
    for (const [file, text] of FERRY_FILES) expect(await readFile(path.join(workspace, 'out', 'ferry', file), 'utf8'), file).toBe(text)
    const file = path.join(workspace, 'again.superglass.json')
    await said(['new', 'Again', '--from-open-factory', 'out/ferry', '--file', file], workspace)
    const again = JSON.parse(await readFile(file, 'utf8')) as ArchDocument
    expect([Object.keys(again.nodes).length, Object.keys(again.edges).length]).toEqual([FERRY_SHAPES.length, FERRY_LINES.length])
  })

  it('refuses a second run into the same folder (exit 4) and moves no byte of it, and refuses --replace before the disk is looked at', async () => {
    const workspace = await ferry()
    await exportedFerry(workspace, '--out', 'out/ferry')
    const stands = async (): Promise<Array<[string, number, number]>> => Promise.all((await everyFile(workspace)).map(async (one): Promise<[string, number, number]> => [one, (await stat(path.join(workspace, one))).size, (await stat(path.join(workspace, one))).mtimeMs]))
    const before = await stands()
    const again = await exportedFerry(workspace, '--out', 'out/ferry')
    expect([again.exit, again.out]).toEqual([EXIT.refused, ''])
    expect(again.err).toContain('Nothing was written: out/ferry is not empty.')
    const replace = await exportedFerry(workspace, '--out', 'out/other', '--replace')
    expect([replace.exit, replace.out, replace.err]).toEqual([EXIT.refused, '', 'superglass: --replace does not go with a factory that was drawn by hand: it is written into a new or an empty folder, and nothing is written over.'])
    expect(await stands()).toEqual(before)
  })

  it('answers an automation, a scorer and a benchmark that cannot be written with a line for each thing, the name of the shape first (exit 4)', async () => {
    const faulty: Shape[] = [FERRY_SHAPES[0], FERRY_SHAPES[1], ['automation', 'Gauge-alarm', { triggers: 'webhook' }], ['scorer', 'Crossing-check', { scopeMode: 'task', passingScore: '8', labels: 'on time 1; late 0', rubric: 'On time means within five minutes.' }], ['benchmark', 'Rough-sea']]
    const workspace = await workspaceOf(drawn(faulty, [[2, 1]]), {}, FERRY)
    const before = await everyFile(workspace)
    expect(await exportedFerry(workspace, '--out', 'out/ferry')).toEqual({
      exit: EXIT.refused,
      out: [
        'Nothing is written: 3 things in the drawing stand in the way.',
        '  Crossing-check: passingScore is no number from 0 to 1. Type one in digits, such as 0.8.',
        '  Gauge-alarm: triggers does not read. Type each as: github issue_labeled; schedule cron_fired (0 9 * * 1)',
        '  Rough-sea: nothing says what it judges. Draw a line to a worker or to a stage, or say scopeMode.',
      ].join('\n'),
      err: '',
    })
    expect(JSON.parse((await exportedFerry(workspace, '--dry-run', '--json')).out).things.map((one: { kind: string; shape: string; fact?: string }) => [one.kind, one.shape, one.fact])).toEqual([
      ['notNumberToOne', 'Crossing-check', 'passingScore'],
      ['triggersNotRead', 'Gauge-alarm', 'triggers'],
      ['judgesNothing', 'Rough-sea', undefined],
    ])
    expect(await everyFile(workspace)).toEqual(before)
  })

  it('docs/open-factory.md shows the dry run of that drawing and the file of one of its scorers, to the letter', async () => {
    const page = await readFile(fileURLToPath(new URL('../docs/open-factory.md', import.meta.url)), 'utf8')
    expect(page).toContain(`$ superglass export ${FERRY} --what open-factory --dry-run\n${FERRY_DRY_RUN.join('\n')}\n\`\`\``)
    expect(page).toContain(`\`scorers/Crossing-check/scorer.md\`:\n\n\`\`\`text\n${FERRY_FILES[6][1]}\`\`\``)
  })
})
