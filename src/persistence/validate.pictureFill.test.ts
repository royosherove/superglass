import { describe, expect, it } from 'vitest'
import { FILE_LIMITS } from '../files/limits'
import { usedFiles, withRoom } from '../files/refs'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { PICTURE_TILE } from '../model/pictureFill'
import { clone, expectSound, handwritten } from './testing/documents'
import type { Raw } from './testing/documents'

/** The four words of a picture fill in a file: `picture` and `pictureTile` on a style, `backgroundPicture` and `backgroundPictureTile` on the settings. */

const HASH = 'ab'.repeat(32)
const FILES = {
  f1: { name: 'tile.png', type: 'image/png', bytes: 10, hash: HASH },
  f2: { name: 'plan.pdf', type: 'application/pdf', bytes: 10, hash: HASH.replace('a', 'c') },
}

/** A sound drawing of two shapes over a table of one picture and one other file, as a file holds it. */
function sound(): Raw {
  return JSON.parse(serializeDocument(parseDocument(handwritten({ files: clone(FILES) })).doc)) as Raw
}

/** The first shape of a drawing as a file holds it. */
const firstOf = (file: Raw): Raw => (file.nodes as Record<string, Raw>).a

/** That drawing with these words on the style of its first shape and on its settings. */
function wearing(style: Raw, settings: Raw = {}, more: Raw = {}): Raw {
  const file = { ...sound(), ...more }
  Object.assign(firstOf(file).style as Raw, style)
  Object.assign(file.settings as Raw, settings)
  return file
}

const styleOf = (file: unknown): Raw => parseDocument(file).doc.nodes.a.style as unknown as Raw
const settingsOf = (file: unknown): Raw => parseDocument(file).doc.settings as unknown as Raw
const lastTwo = (object: unknown): string[] => Object.keys(object as Raw).slice(-2)

describe('a file keeps the four words of a picture fill', () => {
  const all = (): Raw => wearing({ picture: 'f1', pictureTile: 60 }, { backgroundPicture: 'f1', backgroundPictureTile: 40.5 })

  it('gives them back byte for byte, last in their object and by name: where a build that does not know them writes them', () => {
    const text = serializeDocument(parseDocument(all()).doc)
    expect(serializeDocument(parseDocument(text).doc)).toBe(text)
    const written = JSON.parse(text) as { nodes: { a: { style: Raw } }; settings: Raw }
    expect(lastTwo(written.nodes.a.style)).toEqual(['picture', 'pictureTile'])
    expect(written.nodes.a.style).toMatchObject({ picture: 'f1', pictureTile: 60 })
    expect(lastTwo(written.settings)).toEqual(['backgroundPicture', 'backgroundPictureTile'])
    expect(written.settings).toMatchObject({ backgroundPicture: 'f1', backgroundPictureTile: 40.5 })
  })

  it('knows them: a reading repairs nothing and notes none as kept without being known', () => {
    const read = expectSound(all())
    expect(read.warnings).toEqual([])
    expect(read.kept).toEqual([])
  })

  it('keeps a picture that says no width, and writes no width for it', () => {
    const read = expectSound(wearing({ picture: 'f1' }, { backgroundPicture: 'f1' }))
    expect(read.warnings).toEqual([])
    expect(Object.hasOwn(read.doc.nodes.a.style, 'pictureTile')).toBe(false)
    expect(Object.hasOwn(read.doc.settings, 'backgroundPictureTile')).toBe(false)
  })

  it('keeps them on a shape of a diagram inside', () => {
    const file = sound()
    const first = firstOf(file)
    const inner = { ...clone(first), id: 'inner', style: { ...(first.style as Raw), picture: 'f1', pictureTile: 80 } }
    file.diagrams = { g: { id: 'g', name: 'Inside', layers: clone(file.layers), groundLayerId: file.groundLayerId, views: [], nodes: { inner }, edges: {} } }
    first.explodesTo = 'g'
    const read = expectSound(file)
    expect(read.warnings).toEqual([])
    expect(read.doc.diagrams?.g.nodes.inner.style).toMatchObject({ picture: 'f1', pictureTile: 80 })
  })

  it('keeps them on a style that is settled: an artwork shape whose artwork this build has not', () => {
    const file = sound()
    const first = firstOf(file)
    Object.assign(first, { kind: 'art', art: 'no-such-theme/no-such-artwork', concept: 'service' })
    Object.assign(first.style as Raw, { picture: 'f1', pictureTile: 60 })
    const read = parseDocument(file)
    expect(read.warnings).toHaveLength(1)
    expect(read.warnings[0]).toContain('basic shape')
    expect(read.doc.nodes.a.style).toMatchObject({ picture: 'f1', pictureTile: 60 })
  })

  it('keeps one entry for 20,000 shapes that it fills: none is repaired and the table never lets the entry go', () => {
    const file = sound()
    const first = firstOf(file)
    file.nodes = Object.fromEntries(Array.from({ length: LIMITS.nodes }, (_, n) => [`s${n}`, { ...first, id: `s${n}`, style: { ...(first.style as Raw), picture: 'f1', pictureTile: 40 } }]))
    const read = parseDocument(file)
    expect(read.repairs).toBe(0)
    expect(Object.values(read.doc.nodes).filter((node) => node.style.picture === 'f1')).toHaveLength(20_000)
    expect([...usedFiles(read.doc)]).toEqual(['f1'])
    expect(withRoom(read.doc)).toEqual({ f1: FILES.f1 })
  })

  it.each([['a text', 'plain'], ['an empty text', ''], ['false', false], ['0', 0], ['a negative number', -1.5]])(
    'counts the picture of the canvas beside settings that keep a word "style" of their own (%s): a full table keeps its entry when room is made, and the next reading has the word',
    (_what, style) => {
      const full = Object.fromEntries(Array.from({ length: FILE_LIMITS.entries }, (_, at) => [`f${at + 1}`, { ...FILES.f1, name: `tile ${at + 1}.png`, hash: at.toString(16).padStart(64, '0') }]))
      const read = expectSound(wearing({}, { style, backgroundPicture: 'f7', backgroundPictureTile: 64 }, { files: full }))
      expect(read.warnings).toEqual([])
      expect(read.doc.settings).toMatchObject({ style, backgroundPicture: 'f7' })
      expect([...usedFiles(read.doc)]).toEqual(['f7'])
      const room = withRoom(read.doc)
      expect(Object.keys(room ?? {})).toEqual(['f7'])
      const again = expectSound(JSON.parse(serializeDocument({ ...read.doc, files: room })))
      expect(again.warnings).toEqual([])
      expect(again.doc.settings).toMatchObject({ style, backgroundPicture: 'f7', backgroundPictureTile: 64 })
    },
  )

  it('writes none of them where none is set', () => {
    expect(serializeDocument(parseDocument(sound()).doc)).not.toMatch(/[pP]icture/)
  })
})

describe('a word that names no picture of the table is ignored and said', () => {
  const LINE_BREAK = String.fromCodePoint(102, 49, 10, 102, 50)
  const LONG = 'a'.repeat(81)

  it.each([
    ['an id that the table has not', 'f9', 'names "f9", which is not in the document\'s files; ignored.'],
    ['a file that is no picture', 'f2', 'names "f2", which is no picture (PNG, JPEG, GIF or WebP); ignored.'],
    ['a name that every object has', '__proto__', 'was "__proto__", not an id; ignored.'],
    ['81 letters', LONG, `was "${'a'.repeat(40)}…", not an id; ignored.`],
    ['an id with a line break', LINE_BREAK, 'was "f1 f2", not an id; ignored.'],
    ['a number', 12, 'was 12, not an id; ignored.'],
    ['the object form', { file: 'f1' }, 'was an object, not an id; ignored.'],
  ])('%s', (_what, value, said) => {
    const onShape = parseDocument(wearing({ picture: value }))
    expect(onShape.warnings).toEqual([`Shape "a": "style.picture" ${said}`])
    expect(Object.hasOwn(onShape.doc.nodes.a.style, 'picture')).toBe(false)
    const onCanvas = parseDocument(wearing({}, { backgroundPicture: value }))
    expect(onCanvas.warnings).toEqual([`Settings: "backgroundPicture" ${said}`])
    expect(Object.hasOwn(onCanvas.doc.settings, 'backgroundPicture')).toBe(false)
  })

  it('says so in a drawing with no table', () => {
    const read = parseDocument(wearing({ picture: 'f1' }, {}, { files: undefined }))
    expect(read.warnings).toEqual(['Shape "a": "style.picture" names "f1", which is not in the document\'s files; ignored.'])
  })

  it('says at most the bound of sentences for 3,000 shapes that name no entry, and counts every one', () => {
    const file = sound()
    const first = firstOf(file)
    file.nodes = Object.fromEntries(Array.from({ length: 3000 }, (_, n) => [`s${n}`, { ...first, id: `s${n}`, style: { ...(first.style as Raw), picture: 'f9' } }]))
    const read = parseDocument(file)
    expect(read.warnings).toHaveLength(LIMITS.warnings)
    expect(read.repairs).toBe(3000)
  })
})

describe('the width of a tile is kept within its bounds and only beside its picture', () => {
  it.each([PICTURE_TILE.least, 40.5, PICTURE_TILE.most])('keeps %s', (tile) => {
    expect(styleOf(wearing({ picture: 'f1', pictureTile: tile })).pictureTile).toBe(tile)
    expect(settingsOf(wearing({}, { backgroundPicture: 'f1', backgroundPictureTile: tile })).backgroundPictureTile).toBe(tile)
  })

  it.each([
    [4, '4'],
    [100_001, '100001'],
    [1e308, '1e+308'],
    [-0, '0'],
    [Number.NaN, 'NaN'],
    ['40', '"40"'],
    [true, 'true'],
    [[40], 'a list'],
  ])('leaves out %s and says so: the picture stays', (tile, written) => {
    const onShape = parseDocument(wearing({ picture: 'f1', pictureTile: tile }))
    expect(onShape.warnings).toEqual([`Shape "a": "style.pictureTile" was ${written}, not a number from 5 to 100000; ignored.`])
    const style = onShape.doc.nodes.a.style
    expect([style.picture, Object.hasOwn(style, 'pictureTile')]).toEqual(['f1', false])
    const onCanvas = parseDocument(wearing({}, { backgroundPicture: 'f1', backgroundPictureTile: tile }))
    expect(onCanvas.warnings).toEqual([`Settings: "backgroundPictureTile" was ${written}, not a number from 5 to 100000; ignored.`])
    expect([onCanvas.doc.settings.backgroundPicture, Object.hasOwn(onCanvas.doc.settings, 'backgroundPictureTile')]).toEqual(['f1', false])
  })

  it('leaves out a width with no picture and says so', () => {
    const onShape = parseDocument(wearing({ pictureTile: 40 }))
    expect(onShape.warnings).toEqual(['Shape "a": "style.pictureTile" is kept only beside "style.picture"; ignored.'])
    expect(Object.hasOwn(onShape.doc.nodes.a.style, 'pictureTile')).toBe(false)
    const onCanvas = parseDocument(wearing({}, { backgroundPictureTile: 40 }))
    expect(onCanvas.warnings).toEqual(['Settings: "backgroundPictureTile" is kept only beside "backgroundPicture"; ignored.'])
    expect(Object.hasOwn(onCanvas.doc.settings, 'backgroundPictureTile')).toBe(false)
  })

  it('leaves out a width whose picture was ignored, and says both', () => {
    const read = parseDocument(wearing({ picture: 'f9', pictureTile: 40 }))
    expect(read.warnings).toEqual([
      'Shape "a": "style.picture" names "f9", which is not in the document\'s files; ignored.',
      'Shape "a": "style.pictureTile" is kept only beside "style.picture"; ignored.',
    ])
  })
})

describe('the object form of a picture fill is an unknown property', () => {
  it('is dropped from a style and from the settings, each said once', () => {
    const read = parseDocument(wearing({ tile: { file: 'f1' } }, { backgroundImage: { file: 'f1' } }))
    expect(read.warnings).toEqual(['Ignored the unknown property "tile" on the style of a shape.', 'Ignored the unknown property "backgroundImage" on the settings.'])
    expect(Object.hasOwn(read.doc.nodes.a.style, 'tile')).toBe(false)
    expect(Object.hasOwn(read.doc.settings, 'backgroundImage')).toBe(false)
  })
})
