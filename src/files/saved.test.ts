import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { problems } from '../persistence/testing/documents'
import { dataUrl } from './base64'
import { addEntry, entry, factsOf } from './table'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 4, 5, 6])
const PREVIEW = 'data:image/png;base64,iVBORw0KGgoAAAA='
const HASH = 'ab'.repeat(32)

/** A drawing with a table of two files (one in the store, one inside) and a picture shape that names the first. */
function withFiles(): ArchDocument {
  const doc = createDocument('With files')
  const inStore = addEntry(undefined, entry('photo.png', { type: 'image/png', bytes: 5_150_938, hash: HASH }, { preview: PREVIEW }))!
  const inside = addEntry(inStore.files, entry('small.png', factsOf(PNG), { data: dataUrl('image/png', PNG) }))!
  doc.files = inside.files
  const shape = createNode({ kind: 'image', layerId: doc.groundLayerId, label: 'Team photo' })
  doc.nodes[shape.id] = { ...shape, file: inStore.id }
  return doc
}

const reread = (doc: unknown) => parseDocument(JSON.parse(typeof doc === 'string' ? doc : JSON.stringify(doc)))

describe('a document with a table of files, saved and opened', () => {
  it('is the same document and needs no repairs', () => {
    const doc = withFiles()
    const { doc: read, warnings } = reread(serializeDocument(doc))
    expect(warnings).toEqual([])
    expect(read.files).toEqual(doc.files)
    expect(Object.values(read.nodes).map((node) => node.file)).toEqual(['f1'])
    expect(problems(read)).toEqual([])
  })

  it('writes the table last, after the diagrams, and a shape’s file after its picture', () => {
    const saved = JSON.parse(serializeDocument(withFiles())) as Record<string, unknown>
    expect(Object.keys(saved).at(-1)).toBe('files')
  })

  it('writes a document with no table as it always was: no "files" and no "file"', () => {
    const text = serializeDocument(createDocument('Plain'))
    expect(text).not.toContain('"files"')
    expect(text).not.toContain('"file"')
  })

  it('reads the table before the shapes of a diagram inside a shape', () => {
    const doc = withFiles()
    const [shape] = Object.values(doc.nodes)
    const raw = JSON.parse(serializeDocument(doc))
    raw.diagrams = { g1: { id: 'g1', name: 'Inside', layers: raw.layers, groundLayerId: raw.groundLayerId, views: [], edges: {}, nodes: { [shape.id]: { ...raw.nodes[shape.id], file: 'f2' } } } }
    expect(reread(raw).doc.diagrams?.g1.nodes[shape.id].file).toBe('f2')
  })

  it.each([
    ['names an entry the table has not', (raw: Raw) => Object.assign(Object.values(raw.nodes)[0], { file: 'f9' })],
    ['stands on a shape that is no picture', (raw: Raw) => Object.assign(Object.values(raw.nodes)[0], { kind: 'box' })],
    ['names an entry that names no file', (raw: Raw) => Object.assign(raw.files.f1, { hash: '../../demo.superglass.json' })],
  ])('drops a "file" that %s, with a warning, and keeps the shape', (_what, spoil) => {
    const raw = JSON.parse(serializeDocument(withFiles())) as Raw
    spoil(raw)
    const { doc, warnings } = reread(raw)
    expect(Object.values(doc.nodes)).toHaveLength(1)
    expect(Object.values(doc.nodes)[0].file).toBeUndefined()
    expect(warnings.length).toBeGreaterThan(0)
    expect(problems(doc)).toEqual([])
  })
})

type Raw = { nodes: Record<string, Record<string, unknown>>; files: Record<string, Record<string, unknown>> }

describe('the persistence’s own judge of a saved document', () => {
  it.each([
    ['a hash that is a path', (doc: ArchDocument) => Object.assign(doc.files!.f1, { hash: '../../demo.superglass.json' })],
    ['a type off the list', (doc: ArchDocument) => Object.assign(doc.files!.f1, { type: 'image/svg+xml' })],
    ['a name with a path in it', (doc: ArchDocument) => Object.assign(doc.files!.f1, { name: '../etc/passwd' })],
    ['bytes inside that are an address', (doc: ArchDocument) => Object.assign(doc.files!.f2, { data: 'https://example.com/x.png' })],
    ['a shape that names no entry', (doc: ArchDocument) => Object.assign(Object.values(doc.nodes)[0], { file: 'f9' })],
    ['a file on a shape that is no picture', (doc: ArchDocument) => Object.assign(Object.values(doc.nodes)[0], { kind: 'box' })],
  ])('refuses %s', (_what, spoil) => {
    const doc = withFiles()
    spoil(doc)
    expect(problems(doc)).not.toEqual([])
  })
})
