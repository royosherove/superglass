import { describe, expect, it } from 'vitest'
import { notRead } from '../art/imageText'
import { pngHead } from '../art/testing/madePhotos'
import { dataUrl } from '../files/base64'
import { FILE_LIMITS } from '../files/limits'
import { entry, factsOf } from '../files/table'
import type { FileTable } from '../files/table'
import { named, tableOf } from '../files/tableTestkit'
import { canvasPictureSent, fileWords } from '../files/words'
import { createDocument } from '../model/defaults'
import { PICTURE_TILE, PICTURE_WORDS, withCanvasPicture } from '../model/pictureFill'
import type { ArchDocument, DocSettings } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { LOOKS_ASKED } from '../look/kept'
import { applyOps } from './ops'

const { picture: PICTURE, tile: TILE } = PICTURE_WORDS.canvas
const floor = entry('Hall floor.png', factsOf(pngHead(64, 64)))
const moss = entry('Moss.png', factsOf(pngHead(48, 48)))
const sheet = entry('Price sheet.pdf', { type: 'application/pdf', bytes: 900, hash: '5c'.repeat(32) })
const FILES: FileTable = { f1: floor, f2: sheet, f3: moss }
/** The card that an upload answers for bytes that are in the store: nothing of them travels. */
const card = { hash: 'd4'.repeat(32), bytes: 71_300, type: 'image/webp', name: 'Quarry wall.webp' }
/** A card that carries its bytes. */
const carried = (bytes: Uint8Array, more: object = {}) => ({ name: 'Yard.png', data: dataUrl('image/png', bytes), ...more })
const lettersOf = (...points: number[]): string => String.fromCodePoint(...points)

const drawing = (files: FileTable | undefined = FILES, settings: (was: DocSettings) => DocSettings = (was) => was): ArchDocument => {
  const made = createDocument('Plant')
  return { ...made, ...(files && { files }), settings: settings(made.settings) }
}
const wearing = (id: string, tile?: number) => (was: DocSettings) => withCanvasPicture(was, id, tile)
const set = (doc: ArchDocument, ...fields: object[]) => applyOps(doc, fields.map((one) => ({ op: 'setSettings', ...one })))
const said = (doc: ArchDocument, fields: object): string | undefined => set(doc, fields).results[0].say
const words = (doc: ArchDocument): [unknown, unknown] => [doc.settings.backgroundPicture, doc.settings.backgroundPictureTile]
/** The sentence of a refusal, and that the drawing which was sent stands as it was. */
const refused = (doc: ArchDocument, fields: object): string => {
  const before = structuredClone(doc)
  let sentence = ''
  try {
    set(doc, fields)
  } catch (error) {
    sentence = (error as Error).message.replace(/^ops\[0\] \(setSettings\): /, '')
  }
  expect(doc).toEqual(before)
  return sentence
}

describe('setSettings lays the picture of the canvas', () => {
  it('lays an id of a picture of the table with the usual width, and says the id, the name of the file and the width', () => {
    const { doc, results } = set(drawing(), { [PICTURE]: 'f1' })
    expect(words(doc)).toEqual(['f1', PICTURE_TILE.usual])
    expect(results[0].say).toBe('The canvas picture is "Hall floor.png" (file "f1"), one tile 40 units wide.')
  })

  it('keeps the width that stood beside a picture where none is said, and writes a said width as it is', () => {
    expect(words(set(drawing(FILES, wearing('f1', 75)), { [PICTURE]: 'f3' }).doc)).toEqual(['f3', 75])
    for (const width of [5, 40.5, 100_000]) {
      const { doc, results } = set(drawing(FILES, wearing('f1', 75)), { [PICTURE]: 'f3', [TILE]: width })
      expect(words(doc)).toEqual(['f3', width])
      expect(results[0].say).toBe(canvasPictureSent.laid('f3', 'Moss.png', width))
    }
  })

  it('makes one entry of a card and says the id that it got; the card of bytes that the table holds finds their entry', () => {
    const made = set(drawing(), { [PICTURE]: card })
    expect(made.doc.files).toEqual({ ...FILES, f4: { name: card.name, type: card.type, bytes: card.bytes, hash: card.hash } })
    expect(words(made.doc)).toEqual(['f4', 40])
    expect(made.results[0].say).toBe(canvasPictureSent.laid('f4', card.name, 40))
    const found = set(drawing(), { [PICTURE]: { ...card, hash: moss.hash, bytes: moss.bytes, type: moss.type, name: 'again.png' } })
    expect(found.doc.files).toEqual(FILES)
    expect(found.results[0].say).toBe(canvasPictureSent.laid('f3', 'Moss.png', 40))
  })

  it('says the name of a stranger\'s file cut to sixty letters, written out, in marks that it cannot close', () => {
    const name = `Wall${lettersOf(0x22, 0x1b)}[2J${lettersOf(0x202e)}${'w'.repeat(190)}.png`
    const answer = said(drawing(), { [PICTURE]: { ...card, name } }) ?? ''
    expect(answer).toMatch(/^The canvas picture is "Wall\\"\[2J\\u202ew{51}…" \(file "f4"\), one tile 40 units wide\.$/)
  })

  it('takes the card as the command that adds a file prints it, with its words more', () => {
    expect(words(set(drawing(), { [PICTURE]: { ...card, known: false, where: 'workspace' } }).doc)).toEqual(['f4', 40])
  })

  it('writes the type, the size and the hash that the bytes of a card say over what the card claims', () => {
    const bytes = pngHead(32, 32)
    const { doc } = set(drawing(), { [PICTURE]: carried(bytes, { hash: 'ee'.repeat(32), bytes: 7, type: 'image/gif' }) })
    expect(doc.files?.f4).toEqual({ name: 'Yard.png', ...factsOf(bytes), data: dataUrl('image/png', bytes) })
  })

  it('takes a card that carries 2 MB and refuses one byte more by the sentence of a file kept inside', () => {
    const most = new Uint8Array(FILE_LIMITS.inside)
    most.set(pngHead(32, 32))
    expect(words(set(drawing(), { [PICTURE]: carried(most) }).doc)).toEqual(['f4', 40])
    const more = new Uint8Array(FILE_LIMITS.inside + 1)
    more.set(pngHead(32, 32))
    expect(refused(drawing(), { [PICTURE]: carried(more) })).toBe(fileWords.tooLargeInside('Yard.png', more.length))
  })
})

describe('setSettings changes the width of a tile and takes the picture off', () => {
  it('changes the width alone where a picture stands and keeps the picture', () => {
    const { doc, results } = set(drawing(FILES, wearing('f1', 75)), { [TILE]: 12.5 })
    expect(words(doc)).toEqual(['f1', 12.5])
    expect(results[0].say).toBe('One tile of the canvas picture is now 12.5 units wide.')
  })

  it('takes both words off by null, and says so where none stood', () => {
    const { doc, results } = set(drawing(FILES, wearing('f1', 75)), { [PICTURE]: null })
    expect(PICTURE in doc.settings || TILE in doc.settings).toBe(false)
    expect(results[0].say).toBe('The canvas picture is taken off: the canvas shows its colour.')
    const bare = drawing()
    const none = set(bare, { [PICTURE]: null })
    expect(none.doc.settings).toEqual(bare.settings)
    expect(none.results[0].say).toBe('The canvas had no picture: nothing changed.')
  })

  it('says nothing of the picture where neither field is sent', () => {
    expect(said(drawing(FILES, wearing('f1')), { showGrid: true })).toBeUndefined()
  })

  it('sets and takes off in one batch: no word stands and the entry of the card stays', () => {
    const { doc } = set(drawing(), { [PICTURE]: card }, { [PICTURE]: null })
    expect(PICTURE in doc.settings || TILE in doc.settings).toBe(false)
    expect(Object.keys(doc.files ?? {})).toEqual(['f1', 'f2', 'f3', 'f4'])
  })

  it('takes off what the writer of the hand laid, and the writer takes off what the operation laid: neither key is left', () => {
    const byHand = set(drawing(FILES, wearing('f3', 60)), { [PICTURE]: null }).doc.settings
    const byOperation = withCanvasPicture(set(drawing(), { [PICTURE]: 'f3', [TILE]: 60 }).doc.settings, undefined)
    for (const settings of [byHand, byOperation]) expect(Object.keys(settings).filter((key) => key === PICTURE || key === TILE)).toEqual([])
  })

  it('reads the same words again from the saved drawing, and the reader says nothing', () => {
    const { doc } = set(drawing(), { [PICTURE]: card, [TILE]: 250 })
    const read = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(read.warnings).toEqual([])
    expect(words(read.doc)).toEqual(['f4', 250])
    expect(read.doc.files).toEqual(doc.files)
  })
})

describe('setSettings lays the picture of the canvas beside its other fields', () => {
  it('lays a look and the picture in one operation, and a canvas colour that stays under the picture', () => {
    for (const palette of LOOKS_ASKED) {
      const { doc, results } = set(drawing(), { palette, [PICTURE]: 'f1', [TILE]: 90 })
      expect(words(doc), palette).toEqual(['f1', 90])
      expect(results[0].say, palette).toContain(canvasPictureSent.laid('f1', 'Hall floor.png', 90))
    }
    const coloured = set(drawing(), { background: '#204060', [PICTURE]: 'f1' }).doc.settings
    expect([coloured.background, coloured.backgroundPicture]).toEqual(['#204060', 'f1'])
  })

  it('leaves every other setting of the operation standing beside the picture', () => {
    const { doc } = set(drawing(), { [PICTURE]: 'f3', bundles: true, dimLevel: 0.4, shapeFontSize: 20, sim: { speed: 3 } })
    const { bundles, dimLevel, shapeFontSize, sim } = doc.settings
    expect([...words(doc), bundles, dimLevel, shapeFontSize, sim.speed]).toEqual(['f3', 40, true, 0.4, 20, 3])
  })
})

describe('setSettings and the room of a full table', () => {
  const full = (unnamed: readonly string[], canvas?: string): ArchDocument => ({
    ...drawing(undefined, canvas === undefined ? undefined : wearing(canvas)),
    ...named({ ...tableOf(FILE_LIMITS.entries), f7: floor }, unnamed),
  })

  it('refuses a card where every entry is named, the last of them by the canvas; after null the card is taken and the answer warns that 1 file left', () => {
    expect(refused(full(['f7'], 'f7'), { [PICTURE]: card })).toBe(fileWords.tableFullNamed(card.name))
    expect(refused(full([]), { [PICTURE]: card })).toBe(fileWords.tableFullNamed(card.name))
    const { doc, warnings } = set(full(['f7'], 'f7'), { [PICTURE]: null }, { [PICTURE]: card })
    expect(warnings[0]).toBe(`ops[1] (setSettings): ${fileWords.madeRoom(1)}`)
    expect(Object.keys(doc.files ?? {})).toHaveLength(FILE_LIMITS.entries)
    expect(doc.files?.f7).toBeUndefined()
  })

  it('makes room where entries are named by nothing and warns how many left', () => {
    const { doc, warnings } = set(full(['f8', 'f9', 'f10']), { [PICTURE]: card })
    expect(warnings[0]).toBe(`ops[0] (setSettings): ${fileWords.madeRoom(3)}`)
    expect(Object.keys(doc.files ?? {})).toHaveLength(FILE_LIMITS.entries - 2)
  })

  it('names a few ids of a table of 2,000 for an id that it has not, and counts the rest', () => {
    const sentence = refused(full([]), { [PICTURE]: 'f2001' })
    expect(sentence).toContain('("f1", "f2", "f3", "f4", "f5" and 1995 more)')
    expect(sentence.length).toBeLessThan(400)
  })
})

describe('setSettings refuses, in one sentence that names the field that was sent, and leaves the drawing as it was', () => {
  const html = Uint8Array.from('<!doctype html><html><body>x</body></html>', (letter) => letter.charCodeAt(0))
  const svg = Uint8Array.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>', (letter) => letter.charCodeAt(0))

  it('an id that names no picture, an id that the table has not, and whatever is neither an id nor a card', () => {
    expect(refused(drawing(), { [PICTURE]: 'f2' })).toBe('"backgroundPicture" names "f2" ("Price sheet.pdf"), which is no picture. Send the id or the card of a PNG, JPEG, GIF or WebP picture.')
    expect(refused(drawing(), { [PICTURE]: 'f9' })).toBe(canvasPictureSent.noSuchEntry(PICTURE, 'f9', ['f1', 'f2', 'f3']))
    expect(refused(drawing({}), { [PICTURE]: 'f1' })).toContain('(it has none)')
    for (const id of ['__proto__', 'constructor', 'toString']) expect(refused(drawing(), { [PICTURE]: id })).toBe(canvasPictureSent.noSuchEntry(PICTURE, id, ['f1', 'f2', 'f3']))
    for (const sent of [7, true, ['f1'], {}, { name: 'no file' }, { ...card, hash: 'short' }]) expect(refused(drawing(), { [PICTURE]: sent }), JSON.stringify(sent)).toBe(canvasPictureSent.noCard(PICTURE, sent))
    expect(refused(drawing(), { [PICTURE]: ['f1'] })).toMatch(/^"backgroundPicture" must be an id of this document's files, .* not a list\.$/)
  })

  it('an id of a stranger: cut short and written out, in marks that it cannot close', () => {
    const long = refused(drawing(), { [PICTURE]: 'k'.repeat(81) })
    expect(long).toContain(`names "${'k'.repeat(60)}…", which`)
    const broken = refused(drawing(), { [PICTURE]: `f1${lettersOf(0x22, 0x0a, 0x1b)}[2J` })
    for (const raw of [0x0a, 0x1b]) expect(broken).not.toContain(lettersOf(raw))
    expect(broken).toContain('names "f1\\"')
  })

  it('a card whose bytes say that they are no picture, whatever type the card claims', () => {
    for (const bytes of [html, svg]) expect(refused(drawing(), { [PICTURE]: carried(bytes, { type: 'image/png' }) })).toBe(canvasPictureSent.noPictureCard(PICTURE, 'Yard.png'))
    expect(refused(drawing(), { [PICTURE]: { ...card, type: 'application/pdf', name: 'Plan.pdf' } })).toBe('"backgroundPicture" is the card of "Plan.pdf", which is no picture. Send the id or the card of a PNG, JPEG, GIF or WebP picture.')
  })

  it('a card that carries a picture of more pixels than a picture may have, and takes the entry of such a picture that stood', () => {
    const vast = pngHead(12_000, 12_000)
    expect(refused(drawing(), { [PICTURE]: carried(vast) })).toBe(notRead('"backgroundPicture"', 'too-many-pixels'))
    const stood: FileTable = { ...FILES, f4: entry('Yard.png', factsOf(vast), { data: dataUrl('image/png', vast) }) }
    expect(words(set(drawing(stood), { [PICTURE]: carried(vast) }).doc)).toEqual(['f4', 40])
  })

  it('a width out of its bounds, or that is no number', () => {
    expect(refused(drawing(), { [PICTURE]: 'f1', [TILE]: 4 })).toBe('"backgroundPictureTile" must be between 5 and 100000, not 4.')
    for (const width of [100_001, 1e308, -0]) expect(refused(drawing(), { [PICTURE]: 'f1', [TILE]: width })).toBe(`"backgroundPictureTile" must be between 5 and 100000, not ${width}.`)
    for (const width of ['NaN', '40', [40]]) expect(refused(drawing(), { [PICTURE]: 'f1', [TILE]: width })).toMatch(/^"backgroundPictureTile" must be a number, not /)
  })

  it('a width of null, beside a picture or alone: the picture repeats', () => {
    const sentence = '"backgroundPictureTile" must be a number, not null: the canvas picture repeats, and one tile is 5 to 100,000 units wide. Leave "backgroundPictureTile" out to keep the width that stands.'
    for (const fields of [{ [PICTURE]: 'f1', [TILE]: null }, { [TILE]: null }, { [PICTURE]: null, [TILE]: null }]) expect(refused(drawing(FILES, wearing('f3')), fields)).toBe(sentence)
  })

  it('a width beside a picture of null, and a width alone where no picture stands', () => {
    expect(refused(drawing(FILES, wearing('f3')), { [PICTURE]: null, [TILE]: 60 })).toBe(
      '"backgroundPictureTile" 60 was sent beside "backgroundPicture" null: a width is kept only beside a picture. Send "backgroundPicture" null alone to take the picture off.',
    )
    expect(refused(drawing(), { [TILE]: 60 })).toBe(
      '"backgroundPictureTile" 60 has no picture to repeat: the canvas has none. Send "backgroundPicture" with it: the id of a picture among this document\'s files, or the card an upload answered.',
    )
  })

  it('"diagram" beside the picture, as beside every setting', () => {
    const inside = named(FILES)
    expect(refused({ ...drawing(), ...inside }, { diagram: Object.keys(inside.diagrams)[0], [PICTURE]: 'f1' })).toContain('remove "diagram"')
  })
})
