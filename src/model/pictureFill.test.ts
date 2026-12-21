import { describe, expect, it } from 'vitest'
import type { FileTable } from '../files/table'
import { DEFAULT_NODE_STYLE, DEFAULT_SETTINGS } from './defaults'
import { PICTURE_TILE, PICTURE_WORDS, canvasPictureFill, canvasPictureId, shapePictureFill, shapePictureId, wearsPicture } from './pictureFill'
import type { DocSettings, NodeStyle, ShapeKind } from './types'

const HASH = 'ab'.repeat(32)
const FILES: FileTable = {
  f1: { name: 'tile.png', type: 'image/png', bytes: 10, hash: HASH },
  f2: { name: 'plan.pdf', type: 'application/pdf', bytes: 10, hash: HASH.replace('a', 'c') },
}
const doc = { files: FILES }
const shape = (more: Partial<NodeStyle>) => ({ style: { ...DEFAULT_NODE_STYLE, ...more } })
const settings = (more: Partial<DocSettings>): DocSettings => ({ ...DEFAULT_SETTINGS, ...more })

describe('the bounds and the words of a picture fill', () => {
  it('holds a tile from 5 to 100,000 units wide, 40 where none is said', () => {
    expect(PICTURE_TILE).toEqual({ least: 5, most: 100_000, usual: 40 })
  })

  it('names two words on a style and two on the settings', () => {
    expect(PICTURE_WORDS).toEqual({ shape: { picture: 'picture', tile: 'pictureTile' }, canvas: { picture: 'backgroundPicture', tile: 'backgroundPictureTile' } })
  })
})

describe('shapePictureFill and canvasPictureFill: the picture that a seat wears', () => {
  it('answers the entry and the width of a tile of a shape', () => {
    expect(shapePictureFill(doc, shape({ picture: 'f1', pictureTile: 60 }))).toEqual({ id: 'f1', entry: FILES.f1, tile: 60 })
  })

  it('answers the entry and the width of a tile of the drawing', () => {
    expect(canvasPictureFill(doc, settings({ backgroundPicture: 'f1', backgroundPictureTile: 40 }))).toEqual({ id: 'f1', entry: FILES.f1, tile: 40 })
  })

  it('says no width where none is written: the key is absent', () => {
    expect(shapePictureFill(doc, shape({ picture: 'f1' }))).toStrictEqual({ id: 'f1', entry: FILES.f1 })
    expect(canvasPictureFill(doc, settings({ backgroundPicture: 'f1' }))).toStrictEqual({ id: 'f1', entry: FILES.f1 })
  })

  it.each([[5, true], [40.5, true], [100_000, true], [4, false], [100_001, false], [1e308, false], [-0, false], [Number.NaN, false], [Number.POSITIVE_INFINITY, false]])('a width of %s is said: %s', (tile, said) => {
    const answered = { id: 'f1', entry: FILES.f1 }
    expect(shapePictureFill(doc, shape({ picture: 'f1', pictureTile: tile }))).toStrictEqual(said ? { ...answered, tile } : answered)
    expect(canvasPictureFill(doc, settings({ backgroundPicture: 'f1', backgroundPictureTile: tile }))).toStrictEqual(said ? { ...answered, tile } : answered)
  })

  it.each([
    ['no word stands', {}],
    ['only a width stands', { pictureTile: 40 }],
    ['the word names no entry', { picture: 'f9' }],
    ['the word names a file that is no picture', { picture: 'f2' }],
    ['the word is a name that every object has', { picture: '__proto__' }],
    ['the word is a name that every object has', { picture: 'constructor' }],
  ])('answers nothing where %s', (_what, style) => {
    expect(shapePictureFill(doc, shape(style))).toBeUndefined()
  })

  it('answers nothing in a document with no table', () => {
    expect(shapePictureFill({}, shape({ picture: 'f1' }))).toBeUndefined()
    expect(canvasPictureFill({}, settings({ backgroundPicture: 'f1' }))).toBeUndefined()
  })

  it.each(['plain', '', false, 0, -1.5])('answers the picture of the drawing beside a word "style" that the settings keep without knowing it: %j', (style) => {
    const kept = { ...settings({ backgroundPicture: 'f1', backgroundPictureTile: 40 }), style }
    expect(canvasPictureFill(doc, kept)).toEqual({ id: 'f1', entry: FILES.f1, tile: 40 })
    expect(canvasPictureId(kept)).toBe('f1')
  })

  it('reads the words of a shape from its style alone, and those of the drawing from its settings alone', () => {
    const both = { ...settings({ backgroundPicture: 'f1' }), ...shape({ picture: 'f2' }) }
    expect(shapePictureId(both)).toBe('f2')
    expect(canvasPictureId(both)).toBe('f1')
  })
})

describe('shapePictureId and canvasPictureId: the id that a word names, whatever the table says of it', () => {
  it('reads the style of a shape and the settings of a drawing', () => {
    expect(shapePictureId(shape({ picture: 'f2' }))).toBe('f2')
    expect(canvasPictureId(settings({ backgroundPicture: 'f9' }))).toBe('f9')
    expect(shapePictureId(shape({}))).toBeUndefined()
    expect(canvasPictureId(settings({}))).toBeUndefined()
  })
})

describe('wearsPicture: which kinds of shape draw a picture', () => {
  const ALL: Record<ShapeKind, boolean> = {
    box: true, roundedBox: true, ellipse: true, hexagon: true, diamond: true, parallelogram: true, zone: true,
    cloud: false, cylinder: false, pipe: false, person: false, actor: false, note: false, text: false, image: false, art: false,
  }

  it.each(Object.entries(ALL) as [ShapeKind, boolean][])('%s: %s', (kind, wears) => {
    expect(wearsPicture(kind)).toBe(wears)
  })
})
