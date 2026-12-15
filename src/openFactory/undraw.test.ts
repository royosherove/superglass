import { beforeEach, describe, expect, it, vi } from 'vitest'
import { drawnKeepingItsFolder, factoryDrawing } from '../api/openFactory'
import { keepFolder } from '../model/factoryFolder'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { factoryOf, READABLE } from '../testing/factoryFolders'
import { asOpened, openedFiles } from '../testing/keptFolders'
import { readYaml } from '../yaml/read'
import { drawFactory } from './draw'
import { STAGES_INSIDE } from './fields'
import { isKeptPath } from './keptPath'
import type { OpenedFile } from './model'
import { folderOfDrawing } from './undraw'

vi.mock('../yaml/read', async (original) => {
  const actual = await original<typeof import('../yaml/read')>()
  return { ...actual, readYaml: vi.fn(actual.readYaml) }
})

/**
 * The folder of a drawing as the drawing says it now: a fact that was changed in the drawing is one changed
 * value of the file that holds it, and what the folder does not take is named.
 */

const file = (path: string, text: string): OpenedFile => ({ path, bytes: new TextEncoder().encode(text) })
const decoder = new TextDecoder('utf-8', { ignoreBOM: true })
const textOf = (files: readonly OpenedFile[], path: string): string => decoder.decode(files.find((one) => one.path === path)?.bytes)

/** The drawing that the command makes of these files, saved and read again. */
function drawingOf(name: string, files: readonly OpenedFile[] = openedFiles(name)): ArchDocument {
  const factory = factoryOf(files)
  const drawing = factoryDrawing(factory)
  if ('tooLarge' in drawing) throw new Error(`${name} is too large to draw`)
  return parseDocument(serializeDocument(drawnKeepingItsFolder(name, drawing, factory).doc)).doc
}

const idOf = (doc: ArchDocument, label: string): string => Object.values(doc.nodes).find((node) => node.label === label)!.id

/** Changes facts of the shape with that name; a fact that is given as undefined is taken away. */
function setFacts(doc: ArchDocument, label: string, facts: Record<string, string | undefined>): void {
  const node = doc.nodes[idOf(doc, label)]
  const now: Record<string, string> = { ...node.factory?.facts }
  for (const [name, value] of Object.entries(facts)) {
    if (value === undefined) delete now[name]
    else now[name] = value
  }
  node.factory = { ...node.factory, facts: now }
}

const NOTHING = { changed: [], notWritten: [], differs: { newShapes: 0, goneShapes: 0, changedLines: 0 } }
const differing = (doc: ArchDocument) => {
  const { changed, notWritten, differs } = folderOfDrawing(doc)
  return { changed, notWritten, differs }
}

/** A small factory with the forms that are not written: a value longer than a drawing shows, and a text of several lines. */
const MILL: OpenedFile[] = [
  file('factory.yaml', 'schemaVersion: "0.1"\nname: mill\nworkerDefaults:\n  model: auto # the default\nblueprint:\n  start:\n    to: press\n  stages:\n    press:\n      worker: miller\n      to: end\n'),
  file('workers/miller/worker.md', `---\nworkerRole: press\nmodel: ${'m'.repeat(400)}\nharness:\n  type: |\n    two\n    lines\n---\nPress the sheets.\n---\nmodel: stays\n`),
  file('runners/box.yaml', 'platform:\n  os: linux\n  arch: "x86_64"\n'),
]

describe('a drawing in which nothing was changed', () => {
  it.each(READABLE)('differs in nothing from what the kept files of "%s" draw, and its files come back as they were read', (name) => {
    const now = folderOfDrawing(drawingOf(name))
    expect({ changed: now.changed, notWritten: now.notWritten, differs: now.differs }).toEqual(NOTHING)
    expect(asOpened(now.files)).toEqual(asOpened(openedFiles(name)))
  })

  it('answers the kept files as they were read where they are not read as a factory, and nothing of a drawing that keeps none', () => {
    const broken = [file('factory.yaml', 'name: &anchor mill\n'), file('runners/box.yaml', 'platform:\n  os: linux\n')]
    const doc = drawingOf('mill', MILL)
    doc.factoryFolder = keepFolder(broken)
    setFacts(doc, 'box', { os: 'windows' })
    const now = folderOfDrawing(doc)
    expect(asOpened(now.files)).toEqual(asOpened(broken))
    expect({ name: now.name, changed: now.changed, notWritten: now.notWritten, differs: now.differs }).toEqual({ name: undefined, ...NOTHING })
    delete doc.factoryFolder
    expect(folderOfDrawing(doc)).toEqual({ files: [], ...NOTHING })
  })
})

describe('a fact that was changed in the drawing', () => {
  it('is one changed value of the file of its shape, and every other byte of that file stays', () => {
    const doc = drawingOf('ticket-line')
    setFacts(doc, 'reviewer', { model: 'large' })
    const now = folderOfDrawing(doc)
    expect({ changed: now.changed, notWritten: now.notWritten, differs: now.differs }).toEqual({ ...NOTHING, changed: [{ path: 'workers/reviewer/worker.md', values: 1 }] })
    const before = textOf(openedFiles('ticket-line'), 'workers/reviewer/worker.md')
    expect(before).toContain('\nmodel: auto\n---\nYou are the reviewer')
    expect(textOf(now.files, 'workers/reviewer/worker.md')).toBe(before.replace('\nmodel: auto\n', '\nmodel: large\n'))
    const others = (files: readonly OpenedFile[]) => asOpened(files.filter((one) => one.path !== 'workers/reviewer/worker.md'))
    expect(others(now.files)).toEqual(others(openedFiles('ticket-line')))
    expect(now.files.map((one) => one.path)).toEqual(openedFiles('ticket-line').map((one) => one.path))
  })

  it('is written in a file that begins with a byte order mark, which stays', () => {
    const doc = drawingOf('odd')
    setFacts(doc, 'mill-door', { authMode: 'token', enabled: 'true' })
    const now = folderOfDrawing(doc)
    expect(now.changed).toEqual([{ path: 'webhooks/mill-door.yaml', values: 2 }])
    expect(textOf(now.files, 'webhooks/mill-door.yaml')).toBe('\ufeffauthMode: token\nsecretName: MILL_DOOR_SECRET\nenabled: true\n')
  })

  it('is written under its keys, keeps the marks and the comment of its line, and never reaches the text after the settings', () => {
    const doc = drawingOf('mill', MILL)
    setFacts(doc, 'mill', { 'workerDefaults.model': 'large: v2' })
    setFacts(doc, 'box', { os: 'windows', arch: 'arm64' })
    setFacts(doc, 'miller', { workerRole: 'grind' })
    const now = folderOfDrawing(doc)
    expect(now.changed).toEqual([{ path: 'factory.yaml', values: 1 }, { path: 'workers/miller/worker.md', values: 1 }, { path: 'runners/box.yaml', values: 2 }])
    expect(now.notWritten).toEqual([])
    expect(textOf(now.files, 'factory.yaml')).toBe(textOf(MILL, 'factory.yaml').replace('model: auto # the default', 'model: "large: v2" # the default'))
    expect(textOf(now.files, 'runners/box.yaml')).toBe('platform:\n  os: windows\n  arch: "arm64"\n')
    expect(textOf(now.files, 'workers/miller/worker.md')).toBe(textOf(MILL, 'workers/miller/worker.md').replace('workerRole: press', 'workerRole: grind'))
  })
})

describe('what the drawing says and the folder does not take is named, and stops nothing else', () => {
  const KEY = `${'AKIA'}${'ABCDEFGHIJKLMNOP'}`

  it('names each fact that is not written with its shape, its file and why, and writes the fact beside it', () => {
    const doc = drawingOf('mill', MILL)
    setFacts(doc, 'miller', { model: 'small', 'harness.model': 'large', 'harness.type': 'plain', workerRole: undefined, colour: 'green' })
    setFacts(doc, 'press', { [STAGES_INSIDE]: '4', model: 'small' })
    setFacts(doc, 'box', { os: 'two\nlines', arch: 'arm64' })
    const now = folderOfDrawing(doc)
    expect(now.notWritten).toEqual([
      { why: 'takenAway', shape: 'miller', fact: 'workerRole', file: 'workers/miller/worker.md' },
      { why: 'shownInPart', shape: 'miller', fact: 'model', file: 'workers/miller/worker.md' },
      { why: 'noKey', shape: 'miller', fact: 'harness.model', file: 'workers/miller/worker.md' },
      { why: 'notOneLine', shape: 'miller', fact: 'harness.type', file: 'workers/miller/worker.md' },
      { why: 'noPlace', shape: 'miller', fact: 'colour' },
      { why: 'noPlace', shape: 'press', fact: STAGES_INSIDE },
      { why: 'noPlace', shape: 'press', fact: 'model' },
      { why: 'notOneLine', shape: 'box', fact: 'os', file: 'runners/box.yaml' },
    ])
    expect(now.changed).toEqual([{ path: 'runners/box.yaml', values: 1 }])
    expect(textOf(now.files, 'runners/box.yaml')).toBe('platform:\n  os: linux\n  arch: "arm64"\n')
    expect(textOf(now.files, 'workers/miller/worker.md')).toBe(textOf(MILL, 'workers/miller/worker.md'))
  })

  it('names a shape with another name, and no shape whose name the folder does not give', () => {
    const doc = drawingOf('mill', MILL)
    doc.nodes[idOf(doc, 'miller')].label = 'grinder'
    doc.nodes[idOf(doc, 'Start')].label = 'Begin'
    expect(differing(doc)).toEqual({ ...NOTHING, notWritten: [{ why: 'renamed', shape: 'grinder', was: 'miller' }] })
  })

  it('does not write the values of a file that would then look like it holds a secret, and names the file alone', () => {
    const doc = drawingOf('mill', MILL)
    setFacts(doc, 'box', { os: KEY })
    setFacts(doc, 'mill', { 'workerDefaults.model': 'large' })
    const now = folderOfDrawing(doc)
    expect(now.notWritten).toEqual([{ why: 'looksSecret', file: 'runners/box.yaml', values: 1 }])
    expect(now.changed).toEqual([{ path: 'factory.yaml', values: 1 }])
    expect(textOf(now.files, 'runners/box.yaml')).toBe(textOf(MILL, 'runners/box.yaml'))
    expect(JSON.stringify(now.notWritten)).not.toContain(KEY)
  })

  it('counts the shapes of a factory folder that are new or gone and the lines that were drawn, deleted or moved', () => {
    const doc = drawingOf('mill', MILL)
    const [miller, box, press] = ['miller', 'box', 'press'].map((label) => idOf(doc, label))
    const [first, second, third] = Object.keys(doc.edges)
    doc.nodes.extra = { ...doc.nodes[miller], id: 'extra' }
    doc.nodes.note = { ...doc.nodes[miller], id: 'note', concept: 'note' }
    delete doc.nodes[box]
    doc.nodes[press] = { ...doc.nodes[press], concept: doc.nodes[miller].concept }
    doc.edges.drawn = { ...doc.edges[first], id: 'drawn' }
    doc.edges[second] = { ...doc.edges[second], target: { ...doc.edges[second].target, nodeId: 'extra' } }
    delete doc.edges[third]
    expect(differing(doc)).toEqual({ ...NOTHING, differs: { newShapes: 2, goneShapes: 2, changedLines: 3 } })
  })
})

describe('a drawing of somebody else', () => {
  const HOSTILE = ['..', 'a/b', 'x:y', '.git', '__proto__', 'constructor', 'n'.repeat(300), 'turns\u202ethe line', 'two\nlines', '']

  it('never moves a file and hands out each kept path once, whatever the shapes are called and whatever their facts are named', () => {
    for (const word of HOSTILE) {
      const doc = drawingOf('mill', MILL)
      for (const node of Object.values(doc.nodes)) {
        node.label = word
        node.factory = { ...node.factory, facts: { ...node.factory?.facts, [word]: word, os: word, 'workerDefaults.model': word } }
      }
      const now = folderOfDrawing(doc)
      expect(now.files.map((one) => one.path), word).toEqual(MILL.map((one) => one.path))
      expect(now.files.every((one) => isKeptPath(one.path)), word).toBe(true)
      expect(now.changed.every(({ path }) => MILL.some((one) => one.path === path)), word).toBe(true)
    }
  })

  describe('at the bounds of a drawing', () => {
    const workers = 399
    const stages = 98
    const files = [
      file('factory.yaml', `name: wide\nblueprint:\n  start:\n    to: s0\n  stages:\n${Array.from({ length: stages }, (_, at) => `    s${at}:\n      to: end\n`).join('')}`),
      ...Array.from({ length: workers }, (_, at) => file(`workers/w${at}/worker.md`, `---\nmodel: auto\n---\nWork.\n`)),
    ]
    const shapes = drawFactory(factoryOf(files)).ops.flatMap((op) => (op.op === 'addShape' ? [op] : []))
    const nodes = Object.fromEntries(shapes.map((op) => [op.id, { id: op.id, concept: op.concept, label: `renamed ${op.id}`, factory: { facts: { ...op.factory?.facts, model: 'changed' } } }]))
    const doc = { factoryFolder: keepFolder(files), nodes, edges: {} } as unknown as ArchDocument

    beforeEach(() => {
      vi.mocked(readYaml).mockClear()
    })

    it('reads each kept file once, and each changed file twice more with one short probe for its value: 500 shapes renamed, 400 files', () => {
      expect([files.length, shapes.length]).toEqual([400, 500])
      const now = folderOfDrawing(doc)
      expect(now.changed).toHaveLength(workers)
      expect(now.changed.every(({ values }) => values === 1)).toBe(true)
      expect(textOf(now.files, 'workers/w7/worker.md')).toBe('---\nmodel: changed\n---\nWork.\n')
      expect(now.notWritten.filter((one) => one.why === 'renamed')).toHaveLength(workers + stages + 1)
      expect(vi.mocked(readYaml).mock.calls.length).toBeLessThanOrEqual(files.length + 3 * workers)
    })
  })
})
