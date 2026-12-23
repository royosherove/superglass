import { describe, expect, it } from 'vitest'
import type { FileTable } from '../files/table'
import { DEFAULT_NODE_STYLE, DEFAULT_SETTINGS } from './defaults'
import { PICTURE_TILE, PICTURE_WORDS, canvasPictureFill, drawsPictureOnTop, canvasPictureId, readShapePictureWords, shapeFacePicture, shapePictureFill, shapePictureId, shapePictureLanded, wearsPicture, withCanvasPicture, withShapePicture } from './pictureFill'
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

describe('readShapePictureWords: the two words of a style that came from outside', () => {
  const marks = (...points: number[]) => String.fromCodePoint(...points)

  it('reads an id and a width within the bounds as they stand', () => {
    expect(readShapePictureWords({ picture: 'f6', pictureTile: 75.5 })).toEqual({ picture: 'f6', pictureTile: 75.5 })
    expect(readShapePictureWords({ picture: 'f6', pictureTile: PICTURE_TILE.least })).toEqual({ picture: 'f6', pictureTile: PICTURE_TILE.least })
    expect(readShapePictureWords({ picture: 'f6', pictureTile: PICTURE_TILE.most })).toEqual({ picture: 'f6', pictureTile: PICTURE_TILE.most })
  })

  it('reads an id of 80 letters and none of 81', () => {
    expect(readShapePictureWords({ picture: 'k'.repeat(80) })).toEqual({ picture: 'k'.repeat(80) })
    expect(readShapePictureWords({ picture: 'k'.repeat(81), pictureTile: 75 })).toEqual({})
  })

  it.each([['a number', 6], ['an object', { id: 'f6' }], ['a list', ['f6']], ['an empty text', ''], ['nothing', undefined], ['null', null]])('reads no picture, and no width beside it, from an id that is %s', (_what, id) => {
    expect(readShapePictureWords({ picture: id, pictureTile: 75 })).toEqual({})
  })

  it.each([['4', 4], ['100,001', 100_001], ['a text', '40'], ['not a number', Number.NaN], ['1e308', 1e308], ['minus nought', -0], ['null', null]])('keeps the picture alone where the width is %s: nothing is clamped and the usual width is not written', (_what, side) => {
    expect(readShapePictureWords({ picture: 'f6', pictureTile: side })).toEqual({ picture: 'f6' })
  })

  it('reads an id as it stands, whatever it names: the table of the landing is asked of it', () => {
    const odd = [`${marks(95, 95)}proto${marks(95, 95)}`, 'constructor', `f6${marks(10)}`]
    expect(odd.map((id) => readShapePictureWords({ picture: id }).picture)).toEqual(odd)
  })
})

describe('shapePictureLanded: the style of a copy in the drawing it lands in', () => {
  const style = (more: Partial<NodeStyle>): NodeStyle => ({ ...DEFAULT_NODE_STYLE, fill: '#445566', ...more })

  it('wears the id that the picture has there, with the width it said', () => {
    expect(shapePictureLanded(style({ picture: 'f6', pictureTile: 75 }), () => 'f41')).toEqual(style({ picture: 'f41', pictureTile: 75 }))
    expect(shapePictureLanded(style({ picture: 'f6' }), () => 'f41')).toEqual(style({ picture: 'f41' }))
  })

  it('loses both words and keeps its fill where the picture is not there', () => {
    const landed = shapePictureLanded(style({ picture: 'f6', pictureTile: 75 }), () => undefined)
    expect(landed).toEqual(style({}))
    expect(Object.keys(landed)).not.toContain('picture')
    expect(Object.keys(landed)).not.toContain('pictureTile')
  })

  it('asks with the id as the style names it, and changes nothing of the style it was given', () => {
    const asked: string[] = []
    const given = style({ picture: 'f6', pictureTile: 75 })
    shapePictureLanded(given, (id) => {
      asked.push(id)
      return undefined
    })
    expect(asked).toEqual(['f6'])
    expect(given).toEqual(style({ picture: 'f6', pictureTile: 75 }))
  })

  it('answers the same style where it says nothing of a picture, and asks nothing', () => {
    const plain = style({})
    expect(shapePictureLanded(plain, () => 'f41')).toBe(plain)
  })

  it('reads a style that stands in memory as the text of a copy is read: no width out of its bounds, none beside no picture', () => {
    expect(shapePictureLanded(style({ picture: 'f6', pictureTile: 4 }), (id) => id)).toEqual(style({ picture: 'f6' }))
    expect(shapePictureLanded(style({ pictureTile: 75 }), () => 'f41')).toEqual(style({}))
  })
})

describe('withCanvasPicture: the two words of the canvas, laid and taken off', () => {
  const { picture, tile } = PICTURE_WORDS.canvas

  it('lays the id and writes the usual width where the drawing said none', () => {
    expect(withCanvasPicture(settings({}), 'f1')).toEqual(settings({ backgroundPicture: 'f1', backgroundPictureTile: PICTURE_TILE.usual }))
  })

  it('keeps the width that stood where a picture is chosen in place of another', () => {
    const stood = settings({ backgroundPicture: 'f1', backgroundPictureTile: 64 })
    expect(withCanvasPicture(stood, 'f7')).toEqual(settings({ backgroundPicture: 'f7', backgroundPictureTile: 64 }))
  })

  it('writes a width that is said within its bounds, at both of them too', () => {
    for (const said of [PICTURE_TILE.least, 72.5, PICTURE_TILE.most]) expect(withCanvasPicture(settings({}), 'f1', said).backgroundPictureTile).toBe(said)
  })

  it.each([PICTURE_TILE.least - 1, PICTURE_TILE.most + 1, Number.NaN, -0, 1e308])('writes no width of %d: the width that stood stays, or the usual where none stood', (said) => {
    expect(withCanvasPicture(settings({ backgroundPicture: 'f1', backgroundPictureTile: 64 }), 'f1', said).backgroundPictureTile).toBe(64)
    expect(withCanvasPicture(settings({}), 'f1', said).backgroundPictureTile).toBe(PICTURE_TILE.usual)
    expect(withCanvasPicture(settings({ backgroundPicture: 'f1', backgroundPictureTile: 4 }), 'f1', said).backgroundPictureTile).toBe(PICTURE_TILE.usual)
  })

  it('takes both words off: neither is a key, and no other setting moves', () => {
    const bare = withCanvasPicture(settings({ backgroundPicture: 'f1', backgroundPictureTile: 64, gridSize: 25 }), undefined)
    expect(Object.keys(bare)).not.toContain(picture)
    expect(Object.keys(bare)).not.toContain(tile)
    expect(bare).toEqual(settings({ gridSize: 25 }))
  })

  it('takes a width off that stood beside no picture', () => {
    expect(Object.keys(withCanvasPicture(settings({ backgroundPictureTile: 64 }), undefined))).not.toContain(tile)
  })

  it('answers the very settings where they say that already: a writer then makes no step', () => {
    const wearing = settings({ backgroundPicture: 'f1', backgroundPictureTile: 64 })
    const bare = settings({})
    expect(withCanvasPicture(wearing, 'f1')).toBe(wearing)
    expect(withCanvasPicture(wearing, 'f1', 64)).toBe(wearing)
    expect(withCanvasPicture(wearing, 'f1', 4)).toBe(wearing)
    expect(withCanvasPicture(bare, undefined)).toBe(bare)
  })

  it('changes nothing of the settings that it was given', () => {
    const given = settings({ backgroundPicture: 'f1', backgroundPictureTile: 64 })
    const before = JSON.stringify(given)
    withCanvasPicture(given, undefined)
    withCanvasPicture(given, 'f7', 90)
    expect(JSON.stringify(given)).toBe(before)
  })
})

describe('shapeFacePicture: the picture that a shape draws on its top, or a zone on its floor, on the stage', () => {
  /** A shape of a kind that says the picture of the table and a tile of 60. */
  const wearing = (kind: ShapeKind, more: Partial<NodeStyle> = {}) => ({ kind, ...shape({ picture: 'f1', pictureTile: 60, ...more }) })

  it.each<ShapeKind>(['box', 'roundedBox', 'ellipse', 'hexagon', 'diamond', 'parallelogram'])('a %s draws the picture that its style names', (kind) => {
    expect(shapeFacePicture(doc, wearing(kind))).toEqual({ id: 'f1', entry: FILES.f1, tile: 60 })
  })

  it('a zone draws the picture that its style names: the entry and the width of a tile', () => {
    expect(shapeFacePicture(doc, wearing('zone'))).toEqual({ id: 'f1', entry: FILES.f1, tile: 60 })
    expect(shapeFacePicture(doc, { kind: 'zone', ...shape({ picture: 'f1' }) })).toStrictEqual({ id: 'f1', entry: FILES.f1 })
  })

  it.each<ShapeKind>(['art', 'image', 'text', 'cylinder', 'cloud', 'person', 'note'])('a %s keeps the word and draws none', (kind) => {
    const worn = wearing(kind)
    expect(shapeFacePicture(doc, worn)).toBeUndefined()
    expect(worn.style.picture).toBe('f1')
  })

  it('draws none where the style names no picture, an entry that is not there, or a file that is no picture', () => {
    expect(shapeFacePicture(doc, { kind: 'box', ...shape({}) })).toBeUndefined()
    expect(shapeFacePicture(doc, wearing('box', { picture: 'f9' }))).toBeUndefined()
    expect(shapeFacePicture(doc, wearing('box', { picture: 'f2' }))).toBeUndefined()
    expect(shapeFacePicture(doc, wearing('zone', { picture: 'f9' }))).toBeUndefined()
    expect(shapeFacePicture(doc, wearing('zone', { picture: 'f2' }))).toBeUndefined()
  })

  it('is what wearsPicture names: a shape of such a kind that names a picture draws it, and no other does', () => {
    for (const kind of ['box', 'roundedBox', 'ellipse', 'hexagon', 'diamond', 'parallelogram', 'zone', 'cylinder', 'art', 'image', 'text', 'cloud', 'person', 'note'] as const) {
      expect(shapeFacePicture(doc, { kind, ...shape({ picture: 'f1' }) }) !== undefined, kind).toBe(wearsPicture(kind))
    }
  })
})

describe('drawsPictureOnTop: the kinds of shape that a person is offered a picture for', () => {
  it.each<[ShapeKind, boolean]>([
    ['box', true],
    ['roundedBox', true],
    ['ellipse', true],
    ['hexagon', true],
    ['diamond', true],
    ['parallelogram', true],
    ['zone', false],
    ['cylinder', false],
    ['art', false],
    ['image', false],
    ['text', false],
  ])('%s: %s', (kind, draws) => {
    expect(drawsPictureOnTop(kind)).toBe(draws)
  })

  it('names a kind that the stage draws a picture on, and not the zone, which draws one on its floor', () => {
    for (const kind of ['box', 'cylinder'] as const) {
      expect(shapeFacePicture(doc, { kind, ...shape({ picture: 'f1' }) }) !== undefined, kind).toBe(drawsPictureOnTop(kind))
    }
    expect([drawsPictureOnTop('zone'), wearsPicture('zone')]).toEqual([false, true])
  })
})

describe('withShapePicture: the two words of a shape, laid and taken off', () => {
  const { picture, tile } = PICTURE_WORDS.shape
  const style = (more: Partial<NodeStyle>): NodeStyle => shape(more).style

  it('lays the id and writes the usual width where the shape said none', () => {
    expect(withShapePicture(style({}), 'f1')).toEqual(style({ picture: 'f1', pictureTile: PICTURE_TILE.usual }))
  })

  it('keeps the width that stood where a picture is chosen in place of another', () => {
    expect(withShapePicture(style({ picture: 'f1', pictureTile: 64 }), 'f7')).toEqual(style({ picture: 'f7', pictureTile: 64 }))
  })

  it('writes a width beside a picture that stood with none', () => {
    expect(withShapePicture(style({ picture: 'f1' }), 'f1')).toEqual(style({ picture: 'f1', pictureTile: PICTURE_TILE.usual }))
  })

  it('writes a width that is said within its bounds, at both of them too', () => {
    for (const said of [PICTURE_TILE.least, 72.5, PICTURE_TILE.most]) expect(withShapePicture(style({}), 'f1', said).pictureTile).toBe(said)
  })

  it.each([PICTURE_TILE.least - 1, PICTURE_TILE.most + 1, Number.NaN, '60' as unknown as number])('writes no width of %s: the width that stood stays, or the usual where none stood', (said) => {
    expect(withShapePicture(style({ picture: 'f1', pictureTile: 64 }), 'f1', said).pictureTile).toBe(64)
    expect(withShapePicture(style({}), 'f1', said).pictureTile).toBe(PICTURE_TILE.usual)
  })

  it('takes both words off: neither is a key, and no other word of the style moves', () => {
    const bare = withShapePicture(style({ picture: 'f1', pictureTile: 64, fill: '#204060', opacity: 0.5 }), undefined)
    expect(Object.keys(bare)).not.toContain(picture)
    expect(Object.keys(bare)).not.toContain(tile)
    expect(bare).toEqual(style({ fill: '#204060', opacity: 0.5 }))
  })

  it('takes a width off that stood beside no picture', () => {
    expect(Object.keys(withShapePicture(style({ pictureTile: 64 }), undefined))).not.toContain(tile)
  })

  it('answers the very style where it says that already: a writer then makes no step', () => {
    const wearing = style({ picture: 'f1', pictureTile: 64 })
    const bare = style({})
    expect(withShapePicture(wearing, 'f1')).toBe(wearing)
    expect(withShapePicture(wearing, 'f1', 64)).toBe(wearing)
    expect(withShapePicture(wearing, 'f1', 4)).toBe(wearing)
    expect(withShapePicture(bare, undefined)).toBe(bare)
  })

  it('changes nothing of the style that it was given, and writes no fill', () => {
    const given = style({ picture: 'f1', pictureTile: 64, fill: '#204060' })
    const before = JSON.stringify(given)
    expect(withShapePicture(given, 'f7', 90).fill).toBe('#204060')
    withShapePicture(given, undefined)
    expect(JSON.stringify(given)).toBe(before)
  })
})
