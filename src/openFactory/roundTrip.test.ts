import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { drawnKeepingItsFolder, factoryDrawing, notKept } from '../api/openFactory'
import { parseDocument, serializeDocument } from '../model/validate'
import { factoryOf, READABLE } from '../testing/factoryFolders'
import { asOpened, openedFiles } from '../testing/keptFolders'
import { drawFactory } from './draw'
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
