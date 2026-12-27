import { describe, expect, it } from 'vitest'
import { notRead } from '../art/imageText'
import { pngHead } from '../art/testing/madePhotos'
import { dataUrl } from '../files/base64'
import { entry, factsOf } from '../files/table'
import type { FileTable } from '../files/table'
import { FILE_LIMITS } from '../files/limits'
import { canvasPictureSent, fileWords, shapePictureSent } from '../files/words'
import { createDocument, createNode } from '../model/defaults'
import { PICTURE_TILE, PICTURE_WORDS, wearsPicture } from '../model/pictureFill'
import { SHAPE_KINDS } from '../model/shapeFilter'
import type { ArchDocument, NodeStyle, ShapeKind } from '../model/types'
import { Fields } from './fields'
import type { SentPicture } from './files'
import { applyOps } from './ops'
import { pictureOnShapes } from './pictureOnShapes'
import { refusal } from './testing/refusal'

/**
 * A picture on shapes by operation: `picture` and `pictureTile` in the style of addShape, updateShape and
 * updateWhere. The drawing is a tannery with one shape of every kind, each under the id of its kind.
 */

const { picture: PICTURE, tile: TILE } = PICTURE_WORDS.shape
const hide = entry('Hide.png', factsOf(pngHead(64, 64)))
const bark = entry('Bark.png', factsOf(pngHead(48, 48)))
const ledger = entry('Ledger.pdf', { type: 'application/pdf', bytes: 700, hash: '3b'.repeat(32) })
const FILES: FileTable = { f1: hide, f2: bark, f3: ledger }
const WEAR = SHAPE_KINDS.filter(wearsPicture)
const DRAW_NONE = SHAPE_KINDS.filter((kind) => !wearsPicture(kind))
/** A card that carries its bytes. */
const carried = (name: string, side = 40) => ({ name, data: dataUrl('image/png', pngHead(side, side)) })
const lettersOf = (...points: number[]): string => String.fromCodePoint(...points)

function tannery(style: (kind: ShapeKind, index: number) => Partial<NodeStyle> = () => ({}), kinds: readonly ShapeKind[] = SHAPE_KINDS): ArchDocument {
  const doc = createDocument('Tannery')
  doc.files = FILES
  kinds.forEach((kind, index) => {
    doc.nodes[kind] = createNode({ id: kind, kind, layerId: doc.groundLayerId, label: `The ${kind}`, style: style(kind, index) })
  })
  return doc
}
const wearing = (id: string, width: (index: number) => number = () => 40) => (_kind: ShapeKind, index: number): Partial<NodeStyle> => ({ picture: id, pictureTile: width(index) })
const wordsOf = (doc: ArchDocument, ids: readonly string[] = WEAR): Array<[unknown, unknown]> => ids.map((id) => [doc.nodes[id].style.picture, doc.nodes[id].style.pictureTile])
const each = <Value>(value: Value, of: readonly unknown[] = WEAR): Value[] => of.map(() => value)
const update = (doc: ArchDocument, style: object, shapes: readonly string[] | 'all' = WEAR) => applyOps(doc, [{ op: 'updateShape', shapes, style }])
const rule = (doc: ArchDocument, style: object, shapes: object = {}) => applyOps(doc, [{ op: 'updateWhere', shapes, set: { style } }])
/** The same drawing with the two words of every named shape as they are given: every other word of it is as it was. */
function withWords(doc: ArchDocument, words: (id: string) => Partial<NodeStyle>, ids: readonly string[] = WEAR): ArchDocument {
  const next = structuredClone(doc)
  for (const id of ids) {
    const { picture: _picture, pictureTile: _tile, ...rest } = next.nodes[id].style
    next.nodes[id].style = { ...rest, ...words(id) }
  }
  return next
}
/** The sentence of a refusal without its head, and that the drawing which was sent stands as it was. */
function refused(doc: ArchDocument, op: object): string {
  const before = JSON.stringify(doc)
  const sentence = refusal(doc, op).replace(/^ops\[0\] \([a-zA-Z]+\): /, '')
  expect(JSON.stringify(doc)).toBe(before)
  return sentence
}

describe('updateShape lays a picture on the shapes that it names', () => {
  it('lays the id and the usual width on one shape of every kind that wears a picture, and moves no other word of the drawing', () => {
    const before = tannery()
    const { doc, results } = update(before, { [PICTURE]: 'f1' })
    expect(doc).toEqual(withWords(update(before, {}).doc, () => ({ picture: 'f1', pictureTile: PICTURE_TILE.usual })))
    expect(results[0].ids).toEqual(WEAR)
    expect(results[0].say).toBe(`${WEAR.length} shapes wear the picture "Hide.png" (file "f1"), one tile 40 units wide.`)
  })

  it.each([5, 40.5, 100_000])('writes a said width of %d as it was sent', (width) => {
    expect(wordsOf(update(tannery(), { [PICTURE]: 'f2', [TILE]: width }).doc)).toEqual(each(['f2', width]))
  })

  it('keeps the width that stood on each shape under a second picture, and says so', () => {
    const { doc, results } = update(tannery(wearing('f1', (index) => 12 + index)), { [PICTURE]: 'f2' })
    expect(wordsOf(doc)).toEqual(WEAR.map((kind) => ['f2', 12 + SHAPE_KINDS.indexOf(kind)]))
    expect(results[0].say).toBe(`${WEAR.length} shapes wear the picture "Bark.png" (file "f2"), each at the tile width it had.`)
  })

  it('changes the width alone and keeps the picture', () => {
    const { doc, results } = update(tannery(wearing('f1')), { [TILE]: 64 })
    expect(wordsOf(doc)).toEqual(each(['f1', 64]))
    expect(results[0].say).toBe(`One tile of the picture is now 64 units wide on ${WEAR.length} shapes.`)
  })

  it('takes both words off with null, from a shape of any kind', () => {
    const before = tannery(wearing('f1'))
    const { doc, results } = update(before, { [PICTURE]: null }, SHAPE_KINDS)
    expect(doc).toEqual(withWords(update(before, {}, SHAPE_KINDS).doc, () => ({}), SHAPE_KINDS))
    expect(SHAPE_KINDS.filter((kind) => PICTURE in doc.nodes[kind].style || TILE in doc.nodes[kind].style)).toEqual([])
    expect(results[0].say).toBe(`The picture is taken off ${SHAPE_KINDS.length} shapes: they show their fill.`)
  })

  it('says one shape in the singular', () => {
    expect(update(tannery(), { [PICTURE]: 'f1', [TILE]: 30 }, ['box']).results[0].say).toBe('1 shape wears the picture "Hide.png" (file "f1"), one tile 30 units wide.')
    expect(update(tannery(wearing('f1')), { [PICTURE]: null }, ['box']).results[0].say).toBe('The picture is taken off 1 shape: it shows its fill.')
  })
})

describe('addShape lays a picture on a new shape', () => {
  it.each(['box', 'zone'] as const)('on a new %s, behind what the operation says first', (kind) => {
    const { doc, results } = applyOps(tannery(), [{ op: 'addShape', kind, id: 'vat', label: 'Vat', style: { [PICTURE]: 'f2', [TILE]: 25 } }])
    expect([doc.nodes.vat.style.picture, doc.nodes.vat.style.pictureTile]).toEqual(['f2', 25])
    expect(results[0].say).toBe('1 shape wears the picture "Bark.png" (file "f2"), one tile 25 units wide.')
  })
})

describe('the answer of a picture on shapes', () => {
  it('a rule passes over the shapes that draw none, counts them, and lays every other field of its set on all', () => {
    const { doc, results } = rule(tannery(), { [PICTURE]: 'f1', opacity: 0.5 })
    expect(wordsOf(doc)).toEqual(each(['f1', 40]))
    expect(wordsOf(doc, DRAW_NONE)).toEqual(each([undefined, undefined], DRAW_NONE))
    expect(SHAPE_KINDS.map((kind) => doc.nodes[kind].style.opacity)).toEqual(each(0.5, SHAPE_KINDS))
    expect(results[0].say).toBe(`${WEAR.length} shapes wear the picture "Hide.png" (file "f1"), one tile 40 units wide. ${DRAW_NONE.length} shapes were passed over: they draw no picture.`)
    expect(results[0].say).not.toContain('\n')
  })

  it('says that nothing changed where every shape wears that picture at that width, and leaves the drawing as it was', () => {
    const before = tannery(wearing('f1'), WEAR)
    const { doc, results } = update(before, { [PICTURE]: 'f1', [TILE]: 40 })
    expect(doc).toEqual(before)
    expect(results[0].say).toBe(`Nothing changed: ${WEAR.length} shapes wear the picture "Hide.png" (file "f1"), one tile 40 units wide already.`)
    expect(update(before, { [TILE]: 40 }).results[0].say).toBe(`Nothing changed: one tile of the picture is 40 units wide on ${WEAR.length} shapes already.`)
  })

  it('says that nothing changed where null meets no picture', () => {
    const before = tannery()
    const { doc, results } = update(before, { [PICTURE]: null })
    expect(doc).toEqual(before)
    expect(results[0].say).toBe('No shape had a picture: nothing changed.')
  })

  it('counts the shapes that keep a gradient under the picture', () => {
    const { results } = applyOps(tannery(), [
      { op: 'updateShape', shape: 'box', style: { fillFrom: '#204060', fillTo: '#d0a040' } },
      { op: 'updateShape', shapes: ['box', 'ellipse'], style: { [PICTURE]: 'f1' } },
    ])
    expect(results[1].say).toBe('2 shapes wear the picture "Hide.png" (file "f1"), one tile 40 units wide. 1 shape keeps a gradient, which is not drawn under a picture.')
  })

  it('says a width alone by a rule on the shapes that have a picture, and counts the others', () => {
    const { doc, results } = rule(tannery((kind) => (kind === 'box' || kind === 'zone' ? { picture: 'f2', pictureTile: 20 } : {})), { [TILE]: 90 })
    expect(wordsOf(doc, ['box', 'zone'])).toEqual(each(['f2', 90], [0, 1]))
    expect(results[0].say).toBe(`One tile of the picture is now 90 units wide on 2 shapes. ${SHAPE_KINDS.length - 2} shapes were passed over: they wear no picture.`)
  })

  it('says the name of a file cut to sixty letters and written out, and stays within 400 letters at the largest counts', () => {
    const name = `${lettersOf(0x202e)}tan${lettersOf(0x07)}"${'y'.repeat(195)}.png`
    const say = update(tannery(), { [PICTURE]: { ...carried(name) } }).results[0].say ?? ''
    expect(say).not.toMatch(new RegExp(`[${lettersOf(0x202e)}${lettersOf(0x07)}]`))
    expect(say).not.toContain('y'.repeat(61))
    expect(say.length).toBeLessThanOrEqual(400)
    const most = { wear: 20_000, written: 20_000, passedOver: 20_000, gradients: 20_000 }
    expect(shapePictureSent.laid('f2000', 'y'.repeat(200), undefined, most).length).toBeLessThanOrEqual(400)
    expect(shapePictureSent.tileLaid(100_000, most).length).toBeLessThanOrEqual(400)
  })
})

describe('what an operation refuses of a picture on shapes', () => {
  const one = (style: object) => ({ op: 'updateShape', shape: 'box', style })
  const field = `style.${PICTURE}`
  const tile = `style.${TILE}`

  it('an id that the table has not, and the id of a file that is no picture', () => {
    expect(refused(tannery(), one({ [PICTURE]: 'f9' }))).toBe(canvasPictureSent.noSuchEntry(field, 'f9', ['f1', 'f2', 'f3']))
    expect(refused(tannery(), one({ [PICTURE]: 'f3' }))).toBe(canvasPictureSent.noPictureId(field, 'f3', 'Ledger.pdf'))
    for (const chain of ['constructor', 'toString', `${'_'.repeat(2)}proto${'_'.repeat(2)}`]) expect(refused(tannery(), one({ [PICTURE]: chain }))).toBe(canvasPictureSent.noSuchEntry(field, chain, ['f1', 'f2', 'f3']))
  })

  it.each([[7], [['f1']], [true]])('%j in the place of the picture', (sent) => {
    expect(refused(tannery(), one({ [PICTURE]: sent }))).toBe(canvasPictureSent.noCard(field, sent))
  })

  it('a card whose bytes are no picture, whatever type it claims', () => {
    const page = { name: 'Recipe.png', type: 'image/png', data: dataUrl('image/png', new TextEncoder().encode('<html>tan</html>')) }
    expect(refused(tannery(), one({ [PICTURE]: page }))).toBe(canvasPictureSent.noPictureCard(field, 'Recipe.png'))
  })

  it('a card that carries one byte more than 2 MB, by the standing sentence of a file kept inside', { timeout: 300_000 }, () => {
    const more = new Uint8Array(FILE_LIMITS.inside + 1)
    more.set(pngHead(40, 40))
    expect(refused(tannery(), one({ [PICTURE]: { name: 'Heavy.png', data: dataUrl('image/png', more) } }))).toBe(fileWords.tooLargeInside('Heavy.png', more.length))
  })

  it('a card of a picture of more pixels than a picture may have, by the standing sentence', () => {
    expect(refused(tannery(), one({ [PICTURE]: carried('Wide.png', 12_000) }))).toBe(notRead(`"${field}"`, 'too-many-pixels'))
  })

  it.each([[4], [100_001], ['wide']])('a width of %j', (width) => {
    const sentence = refused(tannery(wearing('f1')), one({ [TILE]: width }))
    expect(sentence).toContain(`"${tile}"`)
    expect(sentence).not.toBe('not refused')
  })

  it('a width as null, a width beside null, and a width alone on a named shape that has no picture', () => {
    expect(refused(tannery(wearing('f1')), one({ [TILE]: null }))).toBe(shapePictureSent.tileNull(tile, PICTURE_TILE))
    expect(refused(tannery(wearing('f1')), one({ [PICTURE]: null, [TILE]: 30 }))).toBe(canvasPictureSent.tileBesideNone(tile, 30, field))
    expect(refused(tannery(), one({ [TILE]: 30 }))).toBe(shapePictureSent.tileAlone(tile, 30, 'box', field))
    expect(refused(tannery(), one({ [TILE]: 30 }))).toBe(`"${tile}" 30 has no picture to repeat: "box" has none. Send "${field}" with it: the id of a picture among this document's files, or the card an upload answered.`)
  })

  it.each(DRAW_NONE)('updateShape that names a shape of kind %s, with its kind in the sentence', (kind) => {
    expect(refused(tannery(), { op: 'updateShape', shape: kind, style: { [PICTURE]: 'f1' } })).toBe(shapePictureSent.drawsNone(field, kind, kind))
    expect(refused(tannery(), { op: 'updateShape', shapes: ['box', kind], style: { [PICTURE]: 'f1' } })).toBe(shapePictureSent.drawsNone(field, kind, kind))
  })

  it('addShape of a text with a picture, in one sentence that names the field, the shape and its kind', () => {
    expect(refused(tannery(), { op: 'addShape', kind: 'text', id: 'sign', label: 'Sign', style: { [PICTURE]: 'f1' } })).toBe(
      `"${field}" was sent for "sign", a shape of kind "text", which draws no picture: a plain shape or a zone wears one. Leave "${field}" out, or name plain shapes and zones alone.`,
    )
  })

  it('a rule names the field by its place in the set', () => {
    expect(refusal(tannery(), { op: 'updateWhere', shapes: {}, set: { style: { [PICTURE]: 'f9' } } })).toContain(`"set.style.${PICTURE}" names "f9"`)
  })
})

describe('one operation judges its picture once and lays one entry', () => {
  it('one asker that reads the style of five diagrams and lays 28 zones asks the judge once', () => {
    const doc = tannery()
    let judgings = 0
    const judge = (): SentPicture => {
      judgings += 1
      return { id: 'f1', name: 'Hide.png', files: doc.files }
    }
    const fail = (message: string): never => {
      throw new Error(message)
    }
    const asker = pictureOnShapes({ doc, fail, warn: () => undefined }, false, judge)
    for (let diagram = 0; diagram < 5; diagram += 1) asker.read(new Fields({ [PICTURE]: 'f1' }, fail, 'set.style.'))
    const zones = Array.from({ length: 28 }, (_, index) => createNode({ id: `z${index}`, kind: 'zone', layerId: doc.groundLayerId }))
    for (const zone of zones) asker.lay(zone)
    expect(judgings).toBe(1)
    expect(zones.map((zone) => zone.style.picture)).toEqual(each('f1', zones))
    expect(asker.said()).toBe('28 shapes wear the picture "Hide.png" (file "f1"), one tile 40 units wide.')
  })

  it('a card on many zones by a rule is one entry, and the same bytes in a second operation find it', () => {
    const doc = tannery()
    for (let index = 0; index < 28; index += 1) doc.nodes[`z${index}`] = createNode({ id: `z${index}`, kind: 'zone', layerId: doc.groundLayerId, label: `Pit ${index}` })
    const card = carried('Oak.png')
    const after = applyOps(doc, [
      { op: 'updateWhere', shapes: { kind: 'zone' }, set: { style: { [PICTURE]: card } } },
      { op: 'updateShape', shape: 'box', style: { [PICTURE]: card } },
    ]).doc
    expect(Object.keys(after.files ?? {})).toEqual(['f1', 'f2', 'f3', 'f4'])
    expect(after.nodes.z27.style.picture).toBe('f4')
    expect(after.nodes.box.style.picture).toBe('f4')
  })

  it('set and taken off in one batch: no word stands and the entry of the card stays', () => {
    const after = applyOps(tannery(), [
      { op: 'updateShape', shape: 'box', style: { [PICTURE]: carried('Oak.png') } },
      { op: 'updateShape', shape: 'box', style: { [PICTURE]: null } },
    ]).doc
    expect(PICTURE in after.nodes.box.style || TILE in after.nodes.box.style).toBe(false)
    expect(Object.keys(after.files ?? {})).toEqual(['f1', 'f2', 'f3', 'f4'])
  })

  it('a new card by a rule that matches nothing, or shapes that draw none alone, makes no entry and changes nothing', () => {
    const before = tannery()
    const nothing = rule(before, { [PICTURE]: carried('Oak.png') }, { label: 'No such vat' })
    expect(nothing.doc).toEqual(before)
    expect(nothing.results[0].say).toBe('Nothing changed: no shape took the picture "Oak.png" (file "f4").')
    const none = rule(before, { [PICTURE]: carried('Oak.png') }, { kind: 'text' })
    expect(none.doc).toEqual(before)
    expect(none.results[0].say).toBe('Nothing changed: no shape took the picture "Oak.png" (file "f4"). 1 shape was passed over: it draws no picture.')
  })
})

describe('what stood before a picture could be sent stays', () => {
  const WORDS = { picture: 'f1', pictureTile: 35 }
  const OPS: ReadonlyArray<[string, object]> = [
    ['the fill', { op: 'updateShape', shape: 'box', style: { fill: '#335577' } }],
    ['the label', { op: 'updateShape', shape: 'box', label: 'Lime pit' }],
    ['the size', { op: 'updateShape', shape: 'box', size: { width: 180 } }],
    ['a state by a rule', { op: 'updateWhere', shapes: { kind: 'box' }, set: { state: 'done' } }],
    ['a new shape with an empty style', { op: 'addShape', kind: 'box', id: 'rack', label: 'Rack', style: {} }],
  ]

  it.each(OPS)('%s: answered and written as on the same drawing without the picture, and the box keeps both words', (_name, op) => {
    const drawing = tannery()
    const plain = applyOps(drawing, [op])
    const kept = applyOps(withWords(drawing, () => WORDS, ['box']), [op])
    expect(kept.results).toEqual(plain.results)
    expect(kept.doc).toEqual(withWords(plain.doc, () => WORDS, ['box']))
  })

  it('a shape of a kind that draws none keeps a word that its file laid, and loses it by null', () => {
    const laid = tannery((kind) => (kind === 'text' ? { picture: 'f2', pictureTile: 50 } : {}))
    expect(wordsOf(update(laid, { opacity: 0.4 }, ['text']).doc, ['text'])).toEqual([['f2', 50]])
    expect(wordsOf(update(laid, { [PICTURE]: null }, ['text']).doc, ['text'])).toEqual([[undefined, undefined]])
  })
})
