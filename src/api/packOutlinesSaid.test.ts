import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { takePackSetsHere } from '../extend/icons/packSetsHere'
import { createDocument } from '../model/defaults'
import { everyContent } from '../model/factory'
import type { ArchDocument, NodeItem } from '../model/types'
import { copiedShapeId } from '../packs/id'
import { keepShapesOfWorkspace } from '../packs/shapesHere'
import { applyOps, createFromOps } from './ops'
import { outlinedByBatch, outlinesSaid, withPackShapesLaid } from './packsForBatch'
import { readPack, readPackWithPictures, readShape } from './testing/laidPacksKit'

/**
 * What a batch says once of the shapes that it leaves as their outline though their pack brings a picture for
 * them: one sentence with their count, and nothing where it left none.
 */

const BINDERY = '/srv/bindery'
/** A shape of the made-up pack with a picture of its own beside its file, and one with none. */
const GUILLOTINE = copiedShapeId('bookbinder', 'guillotine')!
const BONEFOLDER = copiedShapeId('bookbinder', 'bonefolder')!
const PICTURE = '<svg viewBox="0 0 10 10"><rect width="5" height="5" fill="#112233"/></svg>'

const REST = 'an operation lays the picture of a pack only with addShape that sends no kind and no picture of its own, and only a picture that it reads as written in the artwork format. A person who adds'
const ONE = `1 shape of an installed pack stands as its outline, with the size, the colours, the label and the data flow of the pack, though its pack brings a picture for it: ${REST} the shape in the app gets its picture.`
const many = (count: string): string =>
  `${count} shapes of installed packs stand as their outline, with the size, the colours, the label and the data flow of the pack, though their packs bring pictures for them: ${REST} such a shape in the app gets its picture.`

const inBindery = (ops: unknown[], doc: ArchDocument = createDocument()) => applyOps(doc, ops, { packsOf: BINDERY })
const everyShape = (doc: ArchDocument): NodeItem[] => everyContent(doc).flatMap((content) => Object.values(content.nodes))
/** The warnings of an answer that speak of an installed pack. */
const ofPacks = (warnings: readonly string[]): string[] => warnings.filter((warning) => warning.includes('installed pack'))
/** A drawing with plain shapes of these labels, each under its label in small letters as its id. */
const plain = (...labels: string[]): ArchDocument => applyOps(createDocument(), labels.map((label) => ({ op: 'addShape', label, id: label.toLowerCase() }))).doc

const shapesOfThePack = [readShape('guillotine', { kind: 'diamond', label: 'Guillotine' }), readShape('bonefolder', { label: 'Bone folder' })]

beforeEach(() => {
  keepShapesOfWorkspace(BINDERY)([readPackWithPictures('bookbinder', 'The bookbinder', ['guillotine'], ...shapesOfThePack)])
  takePackSetsHere(() => null)
})

afterEach(() => takePackSetsHere(() => null))

describe('a batch that places shapes of an installed pack which have a picture of their own in the pack', () => {
  it('says once that one shape stands as its outline, where it places one', () => {
    const answer = inBindery([{ op: 'addShape', concept: GUILLOTINE }])
    expect(answer.warnings).toEqual([ONE])
    expect(everyShape(answer.doc).map(({ concept, kind, artSvg }) => [concept, kind, artSvg])).toEqual([[GUILLOTINE, 'diamond', undefined]])
  })

  it('says one sentence with the count of all, placed by addShape three times, by updateShape, by the set of updateWhere and by wrapShapes', () => {
    const answer = inBindery(
      [
        { op: 'addShape', concept: GUILLOTINE, label: 'First' },
        { op: 'addShape', concept: GUILLOTINE, label: 'Second' },
        { op: 'addShape', concept: GUILLOTINE, label: 'Third' },
        { op: 'updateShape', shape: 'pier', concept: GUILLOTINE },
        { op: 'updateWhere', shapes: { label: 'Quay' }, set: { concept: GUILLOTINE } },
        { op: 'wrapShapes', shapes: ['Jetty', 'Mole'], concept: GUILLOTINE, label: 'Crossing' },
      ],
      plain('Pier', 'Quay', 'Jetty', 'Mole'),
    )
    expect(ofPacks(answer.warnings)).toEqual([many('6')])
    expect(everyShape(answer.doc).filter((shape) => shape.concept === GUILLOTINE)).toHaveLength(6)
  })

  it('writes a count of thousands as the app writes one', () => {
    const drawing = plain('Pier')
    const thousand: ArchDocument = { ...drawing, nodes: Object.fromEntries(Array.from({ length: 1234 }, (_, nth) => [`g${nth}`, { ...drawing.nodes.pier, id: `g${nth}`, concept: GUILLOTINE }])) }
    expect(withPackShapesLaid(BINDERY, drawing, [GUILLOTINE], () => outlinesSaid(drawing, thousand))).toEqual([many('1,234')])
  })

  it('counts a shape that stands inside the diagram of a shape', () => {
    const answer = inBindery([{ op: 'addShape', concept: GUILLOTINE, label: 'Inner one' }, { op: 'addShape', concept: GUILLOTINE, label: 'Inner two' }, { op: 'wrapShapes', shapes: ['Inner one', 'Inner two'], label: 'Around' }])
    expect(Object.values(answer.doc.nodes).filter((shape) => shape.concept === GUILLOTINE)).toHaveLength(0)
    expect(ofPacks(answer.warnings)).toEqual([many('2')])
  })

  it('says it of a new drawing that is made with operations, and of a batch that is only tried: the drawing that was handed is not touched', () => {
    expect(ofPacks(createFromOps('Bench', [{ op: 'addShape', concept: GUILLOTINE }], { packsOf: BINDERY }).warnings)).toEqual([ONE])
    const drawing = plain('Pier')
    const before = JSON.stringify(drawing)
    expect(ofPacks(inBindery([{ op: 'addShape', concept: GUILLOTINE }], drawing).warnings)).toEqual([ONE])
    expect(JSON.stringify(drawing)).toBe(before)
  })

  it('counts the new shape alone where the drawing held such a shape before, and none where the batch names the id of a shape that bears it already', () => {
    const drawing = inBindery([{ op: 'addShape', concept: GUILLOTINE, id: 'old' }]).doc
    expect(ofPacks(inBindery([{ op: 'addShape', concept: GUILLOTINE, label: 'New' }], drawing).warnings)).toEqual([ONE])
    expect(ofPacks(inBindery([{ op: 'updateShape', shape: 'old', concept: GUILLOTINE }], drawing).warnings)).toEqual([])
  })
})

describe('a batch that leaves no such shape', () => {
  it('says nothing where it places a shape of the pack that has no picture, and answers as it does where no shape of the pack has one', () => {
    const ops = [{ op: 'addShape', concept: BONEFOLDER }, { op: 'addShape', label: 'Beside' }]
    const drawing = createDocument()
    const answer = inBindery(ops, drawing)
    expect(ofPacks(answer.warnings)).toEqual([])
    keepShapesOfWorkspace(BINDERY)([readPack('bookbinder', 'The bookbinder', ...shapesOfThePack)])
    expect(JSON.stringify(inBindery(ops, drawing))).toBe(JSON.stringify(answer))
  })

  it('says nothing and walks no shape where it names no id of a pack, on a drawing that holds such a shape placed before', () => {
    const drawing = inBindery([{ op: 'addShape', concept: GUILLOTINE, id: 'old' }]).doc
    const ops = [{ op: 'addShape', label: 'Beside' }, { op: 'connect', from: 'old', to: 'Beside' }]
    const answer = inBindery(ops, drawing)
    expect(ofPacks(answer.warnings)).toEqual([])
    let reads = 0
    const counting = new Proxy(answer.doc, { get: (doc, key, receiver) => ((reads += 1), Reflect.get(doc, key, receiver)) })
    expect(withPackShapesLaid(BINDERY, drawing, ops, () => outlinedByBatch(counting, counting))).toBe(0)
    expect(reads).toBe(0)
    // The same ask walks the drawing where the operations name the id.
    expect(withPackShapesLaid(BINDERY, drawing, [GUILLOTINE], () => outlinedByBatch(counting, counting))).toBe(0)
    expect(reads).toBeGreaterThan(0)
  })

  it('does not count a shape that it placed and removed again', () => {
    expect(ofPacks(inBindery([{ op: 'addShape', concept: GUILLOTINE, id: 'gone' }, { op: 'removeShape', shapes: ['gone'] }]).warnings)).toEqual([])
  })

  it('does not count a new shape that bears such an id and holds a picture of its own, and counts a picture shape that an operation turned into the shape of the pack: its picture went', () => {
    const placed = inBindery([{ op: 'addShape', concept: GUILLOTINE, id: 'drawn' }]).doc
    const pictured: ArchDocument = { ...placed, nodes: { drawn: { ...placed.nodes.drawn, artSvg: PICTURE } } }
    expect(withPackShapesLaid(BINDERY, createDocument(), [GUILLOTINE], () => [outlinedByBatch(createDocument(), placed), outlinedByBatch(createDocument(), pictured)])).toEqual([1, 0])
    const turned = inBindery([{ op: 'addShape', artSvg: PICTURE, id: 'sign' }, { op: 'updateShape', shape: 'sign', concept: GUILLOTINE }])
    expect(turned.doc.nodes.sign.artSvg).toBeUndefined()
    expect(ofPacks(turned.warnings)).toEqual([ONE])
    // No operation gives a shape that bears a concept a picture of its own: the second is refused.
    expect(() => inBindery([{ op: 'updateShape', shape: 'drawn', artSvg: PICTURE }], placed)).toThrow('"artSvg" changes the picture of a shape that is artwork')
  })

  it('does not count a shape that a person placed with the picture of the pack, nor a copy of it that an operation makes: the copy holds the picture', () => {
    const placed = inBindery([{ op: 'addShape', concept: GUILLOTINE, id: 'byhand' }]).doc
    const byHand: ArchDocument = { ...placed, nodes: { byhand: { ...placed.nodes.byhand, artSvg: PICTURE } } }
    const copied = inBindery([{ op: 'copyShapes', shapes: ['byhand'] }, { op: 'addShape', concept: BONEFOLDER }], byHand)
    expect(everyShape(copied.doc).filter((shape) => shape.concept === GUILLOTINE).map((shape) => shape.artSvg)).toEqual([PICTURE, PICTURE])
    expect(ofPacks(copied.warnings)).toEqual([])
  })

  it('answers 0 outside a batch, after a batch that was taken and after one that is refused at each of its operations in turn', () => {
    const taken = inBindery([{ op: 'addShape', concept: GUILLOTINE }, { op: 'addShape', concept: GUILLOTINE, label: 'Twin' }])
    expect(ofPacks(taken.warnings)).toEqual([many('2')])
    expect(outlinedByBatch(createDocument(), taken.doc)).toBe(0)
    const ops: unknown[] = [{ op: 'addShape', concept: GUILLOTINE, label: 'A' }, { op: 'addShape', concept: GUILLOTINE, label: 'B' }, { op: 'addShape', concept: GUILLOTINE, label: 'C' }]
    for (const at of ops.keys()) {
      expect(() => inBindery(ops.toSpliced(at, 0, { op: 'removeShape', shapes: ['no such shape'] }))).toThrow(`ops[${at}] (removeShape)`)
      expect(outlinedByBatch(createDocument(), taken.doc)).toBe(0)
      expect(outlinesSaid(createDocument(), taken.doc)).toEqual([])
    }
  })

  it('is told nothing of a picture where the asker works in no workspace or in another one: the id is refused', () => {
    expect(() => applyOps(createDocument(), [{ op: 'addShape', concept: GUILLOTINE }])).toThrow('no pack is read here')
    expect(() => applyOps(createDocument(), [{ op: 'addShape', concept: GUILLOTINE }], { packsOf: '/srv/elsewhere' })).toThrow('no pack is read here')
  })
})
