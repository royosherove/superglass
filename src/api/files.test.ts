import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { dataUrl } from '../files/base64'
import { FILE_LIMITS } from '../files/limits'
import { entry, factsOf } from '../files/table'
import { named, namedTableOf, tableOf } from '../files/tableTestkit'
import { fileWords, sizeWords } from '../files/words'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { judgeSentFile } from './files'
import { applyOps } from './ops'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 8])
const photo = entry('photo.png', factsOf(PNG))
const card = { hash: 'ab'.repeat(32), bytes: 5_150_938, type: 'image/png', name: 'Team photo.png', known: false }

describe('judgeSentFile: the one judge of a file an operation sends', () => {
  it('takes an id of the document’s table as it is', () => {
    const files = { f1: photo }
    expect(judgeSentFile('f1', files)).toEqual({ ok: true, files, id: 'f1' })
  })

  it('refuses a card that would be one entry more than a full table holds, by the name of its file, and takes the card of a file it holds', () => {
    const full = tableOf(FILE_LIMITS.entries)
    expect(judgeSentFile(card, full)).toEqual({ ok: false, refusal: fileWords.tableFullNamed('Team photo.png') })
    expect(judgeSentFile({ ...card, hash: full.f7.hash }, full)).toEqual({ ok: true, files: full, id: 'f7' })
  })

  it('refuses an id the table has not, and names the ids it has', () => {
    expect(judgeSentFile('f9', { f1: photo })).toEqual({ ok: false, refusal: fileWords.sentNoSuchEntry('f9', ['f1']) })
    expect(judgeSentFile('f1', undefined)).toEqual({ ok: false, refusal: fileWords.sentNoSuchEntry('f1', []) })
  })

  it('makes the entry of a card an upload answered, with no bytes and nothing the card did not say', () => {
    expect(judgeSentFile(card, { f1: photo })).toEqual({ ok: true, id: 'f2', files: { f1: photo, f2: { name: 'Team photo.png', type: 'image/png', bytes: card.bytes, hash: card.hash } } })
  })

  it('finds the entry the same bytes have already, and adds none', () => {
    const files = { f3: photo }
    expect(judgeSentFile({ ...photo, name: 'again.png' }, files)).toEqual({ ok: true, files, id: 'f3' })
  })

  it.each([
    ['a hash that is a path', { ...card, hash: '../../demo.superglass.json' }],
    ['no size', { hash: card.hash, type: 'image/png', name: 'x' }],
    ['a list', [card]],
    ['a number', 7],
  ])('refuses %s as no card', (_what, sent) => {
    expect(judgeSentFile(sent, undefined)).toEqual({ ok: false, refusal: fileWords.sentNoCard })
  })

  it('writes the true type, size and hash over what a card with bytes inside claims', () => {
    const judged = judgeSentFile({ ...card, type: 'application/pdf', data: dataUrl('application/pdf', PNG) }, undefined)
    expect(judged).toEqual({ ok: true, id: 'f1', files: { f1: entry('Team photo.png', factsOf(PNG), { data: dataUrl('image/png', PNG) }) } })
  })

  it('holds bytes inside a card to the bounds of a drawing that keeps its files itself', () => {
    const large = new Uint8Array(FILE_LIMITS.inside + 1)
    expect(judgeSentFile({ name: 'spec.pdf', data: dataUrl('application/octet-stream', large) }, undefined)).toEqual({ ok: false, refusal: fileWords.tooLargeInside('spec.pdf', large.length) })
    const full = { f1: entry('held.bin', { type: 'application/octet-stream', bytes: FILE_LIMITS.insideAll, hash: 'cd'.repeat(32) }, { data: 'data:application/octet-stream;base64,' }) }
    expect(judgeSentFile({ name: 'small.png', data: dataUrl('image/png', PNG) }, full)).toEqual({ ok: false, refusal: fileWords.insideFullNamed('small.png') })
  })
})

describe('addShape with "file"', () => {
  const add = (more: object) => applyOps(createDocument('Ops'), [{ op: 'addShape', id: 'photo', label: 'Team photo', ...more }])

  it('adds a picture shape that names the entry the card makes in the document’s table', () => {
    const { doc: document } = add({ kind: 'image', file: card })
    expect(document.files).toEqual({ f1: { name: 'Team photo.png', type: 'image/png', bytes: card.bytes, hash: card.hash } })
    expect(document.nodes.photo).toMatchObject({ kind: 'image', label: 'Team photo', file: 'f1' })
    expect(document.nodes.photo.imageSrc).toBeUndefined()
  })

  it('uses the same file again by its id, and by its card, without a second entry', () => {
    const { doc: document } = applyOps(createDocument('Ops'), [
      { op: 'addShape', id: 'one', kind: 'image', file: card },
      { op: 'addShape', id: 'two', kind: 'image', file: 'f1' },
      { op: 'addShape', id: 'three', kind: 'image', file: { ...card, name: 'another name.png' } },
    ])
    expect(Object.keys(document.files ?? {})).toEqual(['f1'])
    expect(['one', 'two', 'three'].map((id) => document.nodes[id].file)).toEqual(['f1', 'f1', 'f1'])
  })

  it.each([
    ['on a shape that is no picture shape', { kind: 'box', file: card }, fileWords.sentForPicture],
    ['with no kind', { file: card }, fileWords.sentForPicture],
    ['beside "image"', { kind: 'image', file: card, image: 'data:image/png;base64,iVBORw0KGgo=' }, fileWords.sentTwice],
    ['that names no entry', { kind: 'image', file: 'f9' }, fileWords.sentNoSuchEntry('f9', [])],
    ['that is no card', { kind: 'image', file: { name: 'x' } }, fileWords.sentNoCard],
  ])('refuses a file %s, in a sentence, and adds nothing', (_what, more, sentence) => {
    expect(() => add(more)).toThrow(sentence)
  })

  it('leaves a document that sends no file with no table', () => {
    expect(add({ kind: 'box' }).doc.files).toBeUndefined()
  })
})

describe('addShape with a card, where the document\'s table is full', () => {
  const AFTER = `f${FILE_LIMITS.entries + 1}`
  /** A document whose full table has every entry named inside it, but for these. */
  const full = (unnamed: readonly string[] = []): ArchDocument => ({ ...createDocument('Ops'), ...namedTableOf(FILE_LIMITS.entries, unnamed) })
  const adds = (id: string, hash: string = card.hash) => ({ op: 'addShape', id, kind: 'image', file: { ...card, hash } })

  it('is refused with the table\'s sentence where every entry is named', () => {
    expect(() => applyOps(full(), [adds('photo')])).toThrow(fileWords.tableFullNamed(card.name))
  })

  it('lays the card in the room of an entry that nothing names, and lets go of no other', () => {
    const { doc: document } = applyOps(full(['f7']), [adds('photo')])
    expect(document.nodes.photo.file).toBe(AFTER)
    expect(document.files?.f7).toBeUndefined()
    expect(Object.keys(document.files ?? {})).toHaveLength(FILE_LIMITS.entries)
  })

  it('reckons anew for each card of one batch: two cards in the room of two entries both stand, each named by its shape', () => {
    const { doc: document } = applyOps(full(['f7', 'f8']), [adds('one', 'a1'.repeat(32)), adds('two', 'a2'.repeat(32))])
    expect([document.nodes.one.file, document.nodes.two.file]).toEqual([AFTER, `f${FILE_LIMITS.entries + 2}`])
    expect([document.files?.[AFTER].hash, document.files?.[`f${FILE_LIMITS.entries + 2}`].hash]).toEqual(['a1'.repeat(32), 'a2'.repeat(32)])
  })

  it('makes room in the very batch that removes a card: the entry of the shape removed first is let go for the card that follows', () => {
    const document = full(['f7'])
    document.nodes.old = { ...createNode({ id: 'old', kind: 'image', layerId: document.groundLayerId }), file: 'f7' }
    expect(() => applyOps(document, [adds('photo')])).toThrow(fileWords.tableFullNamed(card.name))
    const { doc: after } = applyOps(document, [{ op: 'removeShape', shape: 'old' }, adds('photo')])
    expect(after.nodes.photo.file).toBe(AFTER)
    expect(after.files?.f7).toBeUndefined()
  })

  it('reckons anew for a card that follows a removal in its batch: a card, a shape removed, a second card, each at a full table, and each card has an id and an entry of its own', () => {
    const document = full(['f7', 'f9'])
    document.nodes.old = { ...createNode({ id: 'old', kind: 'image', layerId: document.groundLayerId }), file: 'f9' }
    const { doc: after } = applyOps(document, [adds('one', 'a1'.repeat(32)), { op: 'removeShape', shape: 'old' }, adds('two', 'a2'.repeat(32))])
    expect([after.nodes.one.file, after.nodes.two.file]).toEqual([AFTER, `f${FILE_LIMITS.entries + 2}`])
    expect([after.files?.[AFTER].hash, after.files?.[`f${FILE_LIMITS.entries + 2}`].hash]).toEqual(['a1'.repeat(32), 'a2'.repeat(32)])
    expect([after.files?.f7, after.files?.f9]).toEqual([undefined, undefined])
  })

  it('uses by its card a file whose entry nothing names: the entry is named again and nothing is let go', () => {
    const document = full(['f7', 'f8'])
    const { doc: after } = applyOps(document, [adds('again', document.files!.f7.hash)])
    expect(after.nodes.again.file).toBe('f7')
    expect(after.files).toEqual(document.files)
  })

  describe('says in its answer how many files left the drawing to make room for the card, and nothing else of them', () => {
    /** What the answer of such a batch warns of where nothing goes: the table has room for the card. */
    const saidWithRoom = (): string[] => applyOps({ ...createDocument('Ops'), ...namedTableOf(FILE_LIMITS.entries - 1) }, [adds('photo')]).warnings

    it('one file', () => {
      expect(applyOps(full(['f7']), [adds('photo')]).warnings).toEqual([`ops[0] (addShape): ${fileWords.madeRoom(1)}`, ...saidWithRoom()])
    })

    it('three files', () => {
      expect(applyOps(full(['f7', 'f8', 'f9']), [adds('photo')]).warnings).toEqual([`ops[0] (addShape): ${fileWords.madeRoom(3)}`, ...saidWithRoom()])
    })

    it('in these words, whole: the count of one and of several, and that Undo brings them back', () => {
      expect(applyOps(full(['f7']), [adds('photo')]).warnings[0]).toBe("ops[0] (addShape): To make room for this file, 1 file that no shape names any more left the drawing's files. Undo brings it back.")
      expect(applyOps(full(['f7', 'f8', 'f9']), [adds('photo')]).warnings[0]).toBe("ops[0] (addShape): To make room for this file, 3 files that no shape names any more left the drawing's files. Undo brings them back.")
    })

    it('and no word of it where nothing went: the card names again a file whose entry nothing names', () => {
      const document = full(['f7', 'f8'])
      expect(applyOps(document, [adds('again', document.files!.f7.hash)]).warnings).toEqual(saidWithRoom())
    })
  })
})

describe('addShape with a card whose bytes are inside it, where the document keeps all that it may', () => {
  const held = entry('held.bin', { type: 'application/octet-stream', bytes: FILE_LIMITS.insideAll, hash: 'cd'.repeat(32) }, { data: 'data:application/octet-stream;base64,' })
  const keeps = (unnamed: readonly string[]): ArchDocument => ({ ...createDocument('Ops'), ...named({ f1: held }, unnamed) })
  const adds = { op: 'addShape', id: 'small', kind: 'image', file: { name: 'small.png', data: dataUrl('image/png', PNG) } }

  it('is refused with the sentence of the bound where the bytes that the document keeps are named', () => {
    expect(() => applyOps(keeps([]), [adds])).toThrow(fileWords.insideFullNamed('small.png'))
  })

  it('is refused with that sentence as the picture of a shape too, a card of 2 MB: the document stays as it was', () => {
    const bytes = new Uint8Array(FILE_LIMITS.inside)
    bytes.set(PNG)
    const document = keeps([])
    document.nodes.shelf = createNode({ id: 'shelf', kind: 'box', layerId: document.groundLayerId, x: 0, z: 0 })
    const before = structuredClone(document)
    const wears = { op: 'updateShape', shape: 'shelf', style: { picture: { name: 'wide.png', data: dataUrl('image/png', bytes) } } }
    expect(() => applyOps(document, [wears])).toThrow(fileWords.insideFullNamed('wide.png'))
    expect(document).toEqual(before)
  })

  it('lays the card in the room of the bytes that nothing names, under an id above theirs', () => {
    const { doc: document } = applyOps(keeps(['f1']), [adds])
    expect(document.nodes.small.file).toBe('f2')
    expect(document.files).toEqual({ f2: entry('small.png', factsOf(PNG), { data: dataUrl('image/png', PNG) }) })
  })

  it('says in its answer that a file left the drawing to make room, as at a full table', () => {
    expect(applyOps(keeps(['f1']), [adds]).warnings).toContain(`ops[0] (addShape): ${fileWords.madeRoom(1)}`)
  })
})

describe('what the page of the API says of the room that is made for a file, held', () => {
  it('names both bounds as the code holds them, and says of the files that left what the answer says: how many, and that undo brings them back', () => {
    const page = readFileSync(new URL('../../docs/api.md', import.meta.url), 'utf8').replace(/\s+/g, ' ')
    const sentence = `Where an \`addShape\` lays its \`file\` in a drawing that has no room for it (${FILE_LIMITS.entries.toLocaleString('en-US')} files, or ${sizeWords(FILE_LIMITS.insideAll)} of files kept inside the drawing), they say how many files that no shape names any more left the drawing to make room for it: their count and nothing else of them; undo brings them back.`
    expect(page).toContain(sentence)
    const said = fileWords.madeRoom(3)
    const parts: Array<[named: string, shown: RegExp]> = [
      ['how many files that no shape names any more left the drawing', /, 3 files that no shape names any more left the drawing's files\./],
      ['to make room for it', /^To make room for this file, /],
      ['undo brings them back', /Undo brings them back\.$/],
    ]
    for (const [named, shown] of parts) {
      expect(sentence).toContain(named)
      expect(said, named).toMatch(shown)
    }
  })
})
