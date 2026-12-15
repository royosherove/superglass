import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { drawnKeepingItsFolder, factoryDrawing, notKept } from '../api/openFactory'
import { parseDocument, serializeDocument } from '../model/validate'
import { factoryOf, READABLE } from '../testing/factoryFolders'
import { asOpened, openedFiles } from '../testing/keptFolders'
import { drawFactory } from './draw'
import { FIELDS } from './fields'
import { isKeptPath } from './keptPath'
import { FACTORY_FOLDER_LIMITS } from './limits'
import type { OpenedFile } from './model'
import { readFactory } from './read'
import { looksSecret } from './secrets'
import { placeOf } from './tree'
import { factoryOfDrawing, folderOfDrawing } from './undraw'
import { writeFactory } from './write'

/**
 * A factory folder that is drawn, saved as a file, read again and handed out is the folder that was read, byte
 * for byte. Held for every made-up folder, and for every folder under the path that the variable
 * OPEN_FACTORY_EXAMPLES names: folders of somebody else, which are read here and never run or copied.
 */

/** The files that come back from the drawing of these files, or why the folder is not drawn. */
function roundTrip(name: string, files: readonly OpenedFile[]): OpenedFile[] | string {
  const secret = looksSecret(files)
  if (secret !== null) return `${secret.file}${secret.line === null ? '' : `, line ${secret.line}`} looks like it holds ${secret.looks}`
  const factory = readFactory(files)
  if ('refused' in factory) return `${factory.file} is not read (${factory.refused})`
  if (factory.unread.length > 0) return `${factory.unread.length} files are not read, the first ${factory.unread[0].file} (${factory.unread[0].refused})`
  if (notKept(factory).length > 0) return 'a file has a name that no drawing keeps'
  const drawing = factoryDrawing(factory)
  if ('tooLarge' in drawing) return `it needs ${drawing.shapes} shapes and ${drawing.lines} lines`
  const saved = serializeDocument(drawnKeepingItsFolder(name, drawing, factory).doc)
  const read = parseDocument(saved)
  expect(read.warnings.filter((warning) => warning.includes('factoryFolder'))).toEqual([])
  const again = factoryOfDrawing(read.doc)
  if (again === null || 'refused' in again) throw new Error(`the kept files of ${name} are not read again`)
  return writeFactory(again)
}

describe('a factory folder comes back from its drawing byte for byte', () => {
  it.each(READABLE)('the made-up folder "%s"', (name) => {
    const files = factoryOf(openedFiles(name)).files
    const back = roundTrip(name, files)
    expect(typeof back).toBe('object')
    expect(asOpened(back as OpenedFile[])).toEqual(asOpened(files))
  })

  /** The files of a folder on this disk that the spec names, within the bounds of a folder, factory.yaml first: plain files alone, and no link is followed. */
  function filesUnder(folder: string, at = ''): OpenedFile[] {
    const found = readdirSync(path.join(folder, at), { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : 1))
      .flatMap((entry): OpenedFile[] => {
        const here = at === '' ? entry.name : `${at}/${entry.name}`
        if (entry.isDirectory()) return entry.name.startsWith('.') ? [] : filesUnder(folder, here)
        return entry.isFile() && placeOf(here) !== null ? [{ path: here, bytes: readFileSync(path.join(folder, here)) }] : []
      })
    return at === '' ? [...found.filter((file) => file.path === 'factory.yaml'), ...found.filter((file) => file.path !== 'factory.yaml')] : found
  }

  const examples = process.env.OPEN_FACTORY_EXAMPLES ?? ''

  it.skipIf(examples === '')('every folder under the path that OPEN_FACTORY_EXAMPLES names (skipped: the variable names no path)', () => {
    const folders = readdirSync(examples, { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith('.')).map((entry) => entry.name).sort()
    const notDrawn: string[] = []
    let back = 0
    for (const name of folders) {
      const files = filesUnder(path.join(examples, name))
      const within = files.length <= FACTORY_FOLDER_LIMITS.files && files.every((file) => file.bytes.length <= FACTORY_FOLDER_LIMITS.fileBytes)
      const came = !files.some((file) => file.path === 'factory.yaml') ? 'it has no factory.yaml' : within ? roundTrip(name, files) : 'it is past the bounds of a folder'
      if (typeof came === 'string') notDrawn.push(`${name}: ${came}`)
      else {
        expect(asOpened(came), name).toEqual(asOpened(files))
        back += 1
      }
    }
    // A folder that the command does not draw is not held here; where none of the folders is drawn, the row says why each is not.
    expect(back, notDrawn.join('; ')).toBeGreaterThan(0)
  })
})

describe('a fact that is changed in the drawing comes back as that one value of its file', () => {
  const written = new Map<string, string[]>()

  /** Changes each fact of each shape of a made-up folder, one at a time, and answers the kinds of shape whose fact was written. */
  function kindsWritten(name: string, files: readonly OpenedFile[] = openedFiles(name)): string[] {
    const known = written.get(name)
    if (known !== undefined) return known
    const factory = factoryOf(files)
    const drawing = factoryDrawing(factory)
    if ('tooLarge' in drawing) throw new Error(`${name} is too large to draw`)
    const doc = parseDocument(serializeDocument(drawnKeepingItsFolder(name, drawing, factory).doc)).doc
    const kinds = new Set<string>()
    for (const op of drawing.ops) {
      if (op.op !== 'addShape' || op.id === undefined) continue
      const kind = op.id.split('-')[0]
      for (const fact of Object.keys(op.factory?.facts ?? {})) {
        // A foreman with another role is a worker: the folder would then draw another shape in its place.
        if (kind === 'foreman' && fact === 'workerRole') continue
        const facts = { ...op.factory?.facts, [fact]: 'changed' }
        const now = folderOfDrawing({ ...doc, nodes: { ...doc.nodes, [op.id]: { ...doc.nodes[op.id], factory: { ...doc.nodes[op.id].factory, facts } } } })
        if (now.changed.length === 0) {
          expect(now.notWritten, `${op.id} ${fact}`).toHaveLength(1)
          continue
        }
        expect(now.changed.map(({ values }) => values), `${op.id} ${fact}`).toEqual([1])
        expect(drawFactory(factoryOf(now.files)).ops, `${op.id} ${fact}`).toEqual(drawing.ops.map((one) => (one === op ? { ...op, factory: { ...op.factory, facts } } : one)))
        kinds.add(kind)
      }
    }
    written.set(name, [...kinds])
    return [...kinds]
  }

  it.each(READABLE)('the made-up folder "%s": the files as they would be written draw the drawing with that fact changed, and nothing else', (name) => {
    expect(kindsWritten(name).length).toBeGreaterThan(0)
  })

  it('holds in the made-up folders for a shape of six kinds, and for a foreman and a benchmark, whose facts none of them has, in files of this row', () => {
    expect([...new Set(READABLE.flatMap((name) => kindsWritten(name)))].sort()).toEqual(['automation', 'configuration', 'runner', 'scorer', 'webhook', 'worker'])
    const encoder = new TextEncoder()
    const files = Object.entries({
      'factory.yaml': 'schemaVersion: "0.1"\nname: mill\n',
      'workers/lead/worker.md': '---\nworkerRole: foreman\nmodel: auto\nharness:\n  type: example-harness\n  reasoningLevel: high\n---\nLead the mill.\n',
      'benchmarks/sheets/suite.yaml': 'scopeMode: task  # one task at a time\n',
    }).map(([path, text]) => ({ path, bytes: encoder.encode(text) }))
    expect(kindsWritten('a mill of this row', files).sort()).toEqual(['benchmark', 'configuration', 'foreman'])
  })
})

describe('a shape that is renamed in the drawing comes back under that name', () => {
  type Ops = ReturnType<typeof drawFactory>['ops']
  /** The kinds whose name is written: the first three in factory.yaml, the others as a folder or a file that moves. */
  const IN_FACTORY_FILE = ['configuration', 'stage', 'gate']
  const NAMED: ReadonlyArray<[kind: string, concept: string]> = ([...IN_FACTORY_FILE, 'runner', 'foreman', 'worker', 'automation', 'webhook', 'scorer', 'benchmark'] as const).map((kind) => [kind, FIELDS[kind as keyof typeof FIELDS].concept])
  /** The facts of a shape that say the name of a runner: they follow a runner's new name. */
  const NAME_A_RUNNER = ['runner', 'scorerDefaults.runner']

  /** A drawing by what a person sees of it: the kind, the name and the facts of each shape, and the kinds and the names at the two ends of each line. Ids and places are left out: a new name moves a shape in the order of its kind. */
  function seen(ops: Ops): { shapes: string[]; lines: string[] } {
    const shapes = new Map(ops.flatMap((op) => (op.op === 'addShape' && op.id !== undefined ? [[op.id, op] as const] : [])))
    const named = (id: string): string => `${shapes.get(id)?.concept} ${JSON.stringify(shapes.get(id)?.label)}`
    return {
      shapes: [...shapes.values()].map((op) => `${named(op.id!)} ${JSON.stringify(Object.entries(op.factory?.facts ?? {}).sort())}`).sort(),
      lines: ops.flatMap((op) => (op.op === 'connect' ? [`${named(op.from)} -> ${named(op.to)} ${op.factory?.role ?? ''}`] : [])).sort(),
    }
  }

  /** Renames every shape of a kind whose name is written, one at a time; answers the kinds that were renamed. */
  function kindsRenamed(name: string, files: readonly OpenedFile[] = openedFiles(name)): string[] {
    const factory = factoryOf(files)
    const drawing = drawFactory(factory)
    const doc = parseDocument(serializeDocument(drawnKeepingItsFolder(name, drawing, factory).doc)).doc
    const kinds = new Set<string>()
    for (const op of drawing.ops) {
      const kind = op.op === 'addShape' ? NAMED.find(([, concept]) => concept === op.concept)?.[0] : undefined
      if (op.op !== 'addShape' || op.id === undefined || op.label === undefined || kind === undefined) continue
      const label = `${op.label} two`
      const now = folderOfDrawing({ ...doc, nodes: { ...doc.nodes, [op.id]: { ...doc.nodes[op.id], label } } })
      expect({ moved: now.moved.length, notWritten: now.notWritten }, `${name} ${op.id}`).toEqual({ moved: IN_FACTORY_FILE.includes(kind) ? 0 : 1, notWritten: [] })
      expect(now.files.every((file) => isKeptPath(file.path)) && new Set(now.files.map((file) => file.path)).size === files.length, `${name} ${op.id}`).toBe(true)
      const follows = (facts: Record<string, string>): Record<string, string> => Object.fromEntries(Object.entries(facts).map(([fact, says]) => [fact, kind === 'runner' && NAME_A_RUNNER.includes(fact) && says === op.label ? label : says]))
      const expected = drawing.ops.map((one) => (one === op ? { ...op, label } : one.op === 'addShape' && one.factory?.facts ? { ...one, factory: { ...one.factory, facts: follows(one.factory.facts) } } : one))
      expect(seen(drawFactory(factoryOf(now.files)).ops), `${name} ${op.id}`).toEqual(seen(expected))
      kinds.add(kind)
    }
    return [...kinds]
  }

  const renamed = new Map(READABLE.map((name) => [name, [] as string[]]))

  it.each(READABLE)('the made-up folder "%s": the files as they would be written draw the drawing with that name changed, and nothing else', (name) => {
    renamed.set(name, kindsRenamed(name))
    expect(renamed.get(name)?.length).toBeGreaterThan(0)
  })

  it('holds in the made-up folders for a shape of every kind whose name is written', () => {
    expect([...new Set(READABLE.flatMap((name) => renamed.get(name) ?? kindsRenamed(name)))].sort()).toEqual(NAMED.map(([kind]) => kind).sort())
  })
})
