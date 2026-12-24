import { describe, expect, it } from 'vitest'
import { FILE_LIMITS } from '../files/limits'
import { entry } from '../files/table'
import type { FileTable } from '../files/table'
import { fileWords } from '../files/words'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { bodyModel } from '../solid/body'
import { baseOf, boxOfModel } from '../solid/solid'
import { LEGO_PERSON } from '../solid/testing/figures'
import { keptFile } from './files'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/** What a made-up crane says of itself: taller than wide, wider than deep. */
const SOLID = { triangles: 36, box: [3, 2, 5] as [number, number, number], plain: true as const }
const BASE = baseOf(boxOfModel(SOLID))
/** The card of its small form in the store. */
const crane = { hash: 'e1'.repeat(32), bytes: 1284, type: 'application/octet-stream' as const, name: 'crane.stl.solid', solid: SOLID }
const craneEntry = entry(crane.name, crane, { solid: SOLID })
const photo = entry('yard.png', { type: 'image/png', bytes: 512, hash: 'a7'.repeat(32) })
const PICTURE = 'data:image/png;base64,iVBORw0KGgo='

/** A drawing that holds these files and no shape. */
function drawing(files?: FileTable): ArchDocument {
  const doc = createDocument('Yard')
  if (files) doc.files = files
  return doc
}

const add = (more: object, files?: FileTable) => applyOps(drawing(files), [{ op: 'addShape', id: 'crane', ...more }])

describe('addShape with "kind": "art" and the file of a 3D model', () => {
  it('stands one artwork shape by the entry that the card makes, on the base of the box of the model', () => {
    const { doc } = add({ kind: 'art', file: crane })
    expect(doc.files).toEqual({ f1: craneEntry })
    expect(Object.keys(doc.nodes)).toEqual(['crane'])
    expect(doc.nodes.crane).toMatchObject({ kind: 'art', label: '', file: 'f1', size: BASE })
    expect(BASE).not.toEqual(add({ kind: 'box' }).doc.nodes.crane.size)
    expect(bodyModel(doc.nodes.crane, doc.files)).toBe(doc.files?.f1)
    expect(describeDocument(doc)).toContain('art, own 3D model]')
  })

  it('stands a second shape by the id of an entry that stands, and by its card again, with one entry', () => {
    const { doc } = applyOps(drawing({ f4: craneEntry }), [
      { op: 'addShape', id: 'one', kind: 'art', file: 'f4', label: 'Crane' },
      { op: 'addShape', id: 'two', kind: 'art', file: { ...crane, name: 'the same bytes.solid' } },
    ])
    expect(Object.keys(doc.files ?? {})).toEqual(['f4'])
    expect(['one', 'two'].map((id) => doc.nodes[id])).toMatchObject([
      { kind: 'art', label: 'Crane', file: 'f4', size: BASE },
      { kind: 'art', file: 'f4', size: BASE },
    ])
  })

  it.each([
    ['three sides as they were sent', { width: 10, depth: 20, height: 30 }, { width: 10, depth: 20, height: 30 }],
    ['one side as sent, and the model fitted evenly to it', { width: 60 }, { width: 60, depth: 100, height: 100 }],
    ['two sides as sent, and the model fitted evenly into them', { width: 300, height: 50 }, { width: 300, depth: 50, height: 50 }],
  ])('keeps %s', (_what, size, kept) => {
    expect(add({ kind: 'art', file: crane, size }).doc.nodes.crane.size).toEqual(kept)
  })

  it.each([
    ['the id of a picture', 'f1', fileWords.sentNoModelId('f1', 'yard.png')],
    ['a card that says no model', { ...crane, solid: undefined }, fileWords.sentNoModelCard(crane.name)],
    ['a card whose model has no triangle', { ...crane, solid: { ...SOLID, triangles: 0 } }, fileWords.sentNoModelCard(crane.name)],
    ['a card whose model has one triangle too many', { ...crane, solid: { ...SOLID, triangles: FILE_LIMITS.triangles + 1 } }, fileWords.sentNoModelCard(crane.name)],
    ['a card whose box has a side that is no number', { ...crane, solid: { ...SOLID, box: [3, 'two', 5] } }, fileWords.sentNoModelCard(crane.name)],
    ['a card whose box has a side past its bound', { ...crane, solid: { ...SOLID, box: [3, 2, 1e308] } }, fileWords.sentNoModelCard(crane.name)],
    ['a card whose box has four sides', { ...crane, solid: { ...SOLID, box: [3, 2, 5, 1] } }, fileWords.sentNoModelCard(crane.name)],
    ['a card that says a model over bytes that the drawing holds as a plain file', { ...crane, hash: photo.hash }, fileWords.sentHeldAsNoModel('f1', 'yard.png')],
  ])('refuses %s in one sentence, and lays nothing', (_what, file, sentence) => {
    expect(() => add({ kind: 'art', file }, { f1: photo })).toThrow(sentence)
    // The judge itself, on a drawing that it writes in: the table has the entries that it had.
    const doc = drawing({ f1: photo })
    const said: string[] = []
    const fail = (message: string): never => {
      throw new Error(message)
    }
    expect(() => keptFile({ doc, fail, warn: (line) => said.push(line) }, file, { kind: 'art' })).toThrow(sentence)
    expect([doc.files, said]).toEqual([{ f1: photo }, []])
  })

  it.each([
    ['"artSvg"', { artSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>' }, fileWords.sentTwoBodies('artSvg')],
    ['"parts"', { parts: LEGO_PERSON }, fileWords.sentTwoBodies('parts')],
    ['"image"', { image: PICTURE }, fileWords.sentTwoBodies('image')],
    ['a concept', { concept: 'person' }, fileWords.sentInPlaceOfConcept],
  ])('refuses the file of a model beside %s: a shape has one body', (_what, more, sentence) => {
    expect(() => add({ kind: 'art', file: crane, ...more })).toThrow(sentence)
  })

  it.each(['__proto__', 'constructor', 'toString'])('finds no entry by the name %s', (id) => {
    expect(() => add({ kind: 'art', file: id }, { f1: craneEntry })).toThrow(fileWords.sentNoSuchEntry(id, ['f1']))
  })

  it('shows the card of a model as a file card where the kind is "image", as it did', () => {
    const { doc } = add({ kind: 'image', file: crane })
    expect(doc.files).toEqual({ f1: craneEntry })
    expect(doc.nodes.crane).toMatchObject({ kind: 'image', file: 'f1' })
    expect(doc.nodes.crane.size).toEqual(add({ kind: 'image', file: photo }).doc.nodes.crane.size)
  })

  it('takes an artwork shape with a picture or with parts and no file, as it did', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>'
    expect(add({ kind: 'art', artSvg: svg }).doc.nodes.crane).toMatchObject({ kind: 'art', artSvg: expect.stringContaining('<rect') })
    expect(add({ parts: LEGO_PERSON }).doc.nodes.crane.kind).toBe('art')
    expect(() => add({ kind: 'art' })).toThrow('a shape of kind "art" needs its picture')
  })

  it('is the same shape with its file, and the same entry with its model, after the drawing was written and read', () => {
    const { doc } = add({ kind: 'art', file: crane, label: 'Crane' })
    const read = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(read.warnings).toEqual([])
    expect(read.doc.nodes.crane).toMatchObject({ kind: 'art', label: 'Crane', file: 'f1', size: BASE })
    expect(read.doc.files).toEqual({ f1: craneEntry })
  })

  it('leaves the drawing and its table as they stood where a later operation of the batch is refused', () => {
    const doc = drawing({ f1: photo })
    const before = serializeDocument(doc)
    const batch = [
      { op: 'addShape', id: 'crane', kind: 'art', file: crane },
      { op: 'addShape', id: 'second', kind: 'art', file: 'f1' },
    ]
    expect(() => applyOps(doc, batch)).toThrow(fileWords.sentNoModelId('f1', 'yard.png'))
    expect(serializeDocument(doc)).toBe(before)
    expect([Object.keys(doc.files ?? {}), Object.keys(doc.nodes)]).toEqual([['f1'], []])
  })
})
