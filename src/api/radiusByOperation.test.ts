import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { RADIUS_BOUNDS, radiusDrawn } from '../model/radiusWord'
import { SHAPE_KINDS } from '../model/shapeFilter'
import type { ArchDocument, ShapeKind } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { full } from '../persistence/testing/documents'
import { describeChanges } from './diff'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/**
 * An operation lays a corner radius on a shape and takes it off by one word of its style, `radius`: a number
 * over 0 up to the most that a file keeps; null or 0 takes it off. A file's reader bounds a number past the
 * most; an operation refuses it. Every kind keeps the word; the answer says where a kind draws no corner radius.
 */

type Op = Record<string, unknown>

/** A bakery: a box `oven`, a rounded box `tray`, an icon `till`, a zone `shop`, a sticky note `slip` and a text `board`. */
function bakery(): ArchDocument {
  return applyOps(createDocument('Bakery'), [
    { op: 'addShape', id: 'oven', kind: 'box', label: 'Oven' },
    { op: 'addShape', id: 'tray', kind: 'roundedBox', label: 'Tray' },
    { op: 'addShape', id: 'till', concept: 'queue', label: 'Till' },
    { op: 'addShape', id: 'shop', kind: 'zone', label: 'Shop' },
    { op: 'addShape', id: 'slip', kind: 'note', label: 'Slip' },
    { op: 'addShape', id: 'board', kind: 'text', label: 'Board' },
  ]).doc
}

/** A bakery of this many boxes more, `l0` and so on. */
function bakeryOf(loaves: number): ArchDocument {
  return applyOps(
    bakery(),
    Array.from({ length: loaves }, (_, at) => ({ op: 'addShape', id: `l${at}`, kind: 'box', label: `Loaf ${at}` })),
  ).doc
}

/** The rule that finds the loaves of `bakeryOf`. */
const LOAVES = { labelMatches: '^Loaf ' }

const run = (doc: ArchDocument, ...ops: Op[]) => applyOps(doc, ops)
const onShape = (doc: ArchDocument, radius: unknown, shape = 'oven') => run(doc, { op: 'updateShape', shape, style: { radius } })
const radiusOf = (doc: ArchDocument, id = 'oven'): unknown => doc.nodes[id].style.radius
const holdsWord = (doc: ArchDocument, id = 'oven'): boolean => 'radius' in doc.nodes[id].style
const bytes = (doc: ArchDocument): string => serializeDocument(doc)
const throughAFile = (doc: ArchDocument): ArchDocument => parseDocument(JSON.parse(bytes(doc))).doc

/** What a batch is refused with; nothing where it is taken. */
function refusal(doc: ArchDocument, ...ops: Op[]): string {
  try {
    applyOps(doc, ops)
  } catch (error) {
    return (error as Error).message
  }
  return ''
}

/** The clause that an answer gains for shapes that keep the word and draw no corner radius. */
const keptNotDrawn = (shapes: number): string =>
  `"radius" rounds the corners of a box, a rounded box and a zone: ${shapes} other ${shapes === 1 ? 'shape keeps' : 'shapes keep'} the word and ${shapes === 1 ? 'draws' : 'draw'} no corner radius.`

/** The lines that the second answer has and the first has not, each from the name of the field on. */
const gained = (before: string[], after: string[]): string[] => after.filter((line) => !before.includes(line)).map((line) => line.slice(line.indexOf('"radius"')))

/** The smallest number over 0, and the three that take a radius off. */
const LEAST_OVER_NOUGHT = Number.MIN_VALUE
const OFF = [null, 0, -0] as const

describe('updateShape on a box and on a rounded box', () => {
  it.each(['oven', 'tray'])('lays a radius on %s that a file keeps, and the answer gains no line', (shape) => {
    const { doc, warnings } = onShape(bakery(), 12, shape)
    expect(radiusOf(doc, shape)).toBe(12)
    expect(radiusOf(throughAFile(doc), shape)).toBe(12)
    expect(warnings).toEqual(run(bakery(), { op: 'updateShape', shape, style: {} }).warnings)
  })

  it('changes a radius that stands', () => {
    expect(radiusOf(onShape(onShape(bakery(), 12).doc, 30).doc)).toBe(30)
  })

  it.each([LEAST_OVER_NOUGHT, 0.5, RADIUS_BOUNDS.most])('keeps %s as it is', (radius) => {
    expect(radiusOf(onShape(bakery(), radius).doc)).toBe(radius)
  })

  it('leaves the other words of the style, and another word leaves the radius', () => {
    const round = onShape(bakery(), 12).doc
    const inked = run(round, { op: 'updateShape', shape: 'oven', style: { fill: '#224466', glow: 0.4 } }).doc
    expect(radiusOf(inked)).toBe(12)
    expect(onShape(inked, 30).doc.nodes.oven.style).toEqual({ ...inked.nodes.oven.style, radius: 30 })
  })
})

describe('null and 0 take a radius off', () => {
  it.each(OFF)('%s leaves no key and the file of before', (off) => {
    const plain = bakery()
    const { doc } = onShape(onShape(plain, 12).doc, off)
    expect(holdsWord(doc)).toBe(false)
    expect(bytes(doc)).toBe(bytes(plain))
  })

  it.each(OFF)('set and %s in one batch leave the document as it was to the byte', (off) => {
    const plain = bakery()
    const { doc } = run(plain, { op: 'updateShape', shape: 'oven', style: { radius: 12 } }, { op: 'updateShape', shape: 'oven', style: { radius: off } })
    expect(bytes(doc)).toBe(bytes(plain))
  })

  it.each(OFF)('%s where no radius stands changes nothing and is no refusal', (off) => {
    const plain = bakery()
    const { doc, warnings } = run(plain, { op: 'updateShape', shape: 'oven', style: { radius: off } }, { op: 'updateShape', shape: 'shop', style: { radius: off } })
    expect(bytes(doc)).toBe(bytes(plain))
    expect(warnings).toEqual([])
  })

  it.each(OFF)('%s on a new shape leaves no key', (off) => {
    const { doc, warnings } = run(bakery(), { op: 'addShape', id: 'fresh', kind: 'box', label: 'Fresh', style: { radius: off } })
    expect(holdsWord(doc, 'fresh')).toBe(false)
    expect(warnings).toEqual(run(bakery(), { op: 'addShape', id: 'fresh', kind: 'box', label: 'Fresh' }).warnings)
  })
})

describe('refused, and nothing is bounded', () => {
  const between = `between ${RADIUS_BOUNDS.least} and ${RADIUS_BOUNDS.most}`
  const BY_OPERATION: Array<[name: string, field: string, op: (radius: unknown) => Op]> = [
    ['addShape', 'style.radius', (radius) => ({ op: 'addShape', kind: 'box', label: 'Fresh', style: { radius } })],
    ['updateShape', 'style.radius', (radius) => ({ op: 'updateShape', shape: 'oven', style: { radius } })],
    ['updateWhere', 'set.style.radius', (radius) => ({ op: 'updateWhere', shapes: { kind: 'box' }, set: { style: { radius } } })],
  ]

  it.each([-0.01, RADIUS_BOUNDS.most + 1, 1e308, -LEAST_OVER_NOUGHT])('%s is out of bounds: the sentence names the field and the two bounds', (radius) => {
    for (const [name, field, op] of BY_OPERATION) expect(refusal(bakery(), op(radius))).toBe(`ops[0] (${name}): "${field}" must be ${between}, not ${radius}.`)
  })

  it.each([
    [Number.NaN, 'NaN'],
    [Number.POSITIVE_INFINITY, 'Infinity'],
    ['12', '"12"'],
    ['round', '"round"'],
    [true, 'true'],
    [[12], 'a list'],
    [{ much: 12 }, 'an object'],
  ])('%s is no number', (radius, shown) => {
    for (const [name, field, op] of BY_OPERATION) expect(refusal(bakery(), op(radius))).toBe(`ops[0] (${name}): "${field}" must be a number, not ${shown}.`)
  })

  it('a file with a number past the most is read and bounded, where an operation refuses', () => {
    const file = JSON.parse(bytes(onShape(bakery(), 12).doc))
    file.nodes.oven.style.radius = RADIUS_BOUNDS.most + 1
    expect(radiusOf(parseDocument(file).doc)).toBe(RADIUS_BOUNDS.most)
  })
})

describe('a kind that draws no corner radius', () => {
  /** A new shape of each kind: an icon stands for the kind that needs a picture. */
  const ofKind = (kind: ShapeKind): Op => (kind === 'art' ? { concept: 'queue' } : { kind })
  const made = (kind: ShapeKind, style: Op) => run(bakery(), { op: 'addShape', id: 'fresh', label: 'Fresh', ...ofKind(kind), style })

  it.each(SHAPE_KINDS)('addShape keeps the word on %s, and the answer gains the clause where the kind draws none', (kind) => {
    const { doc, warnings } = made(kind, { radius: 9 })
    const fresh = doc.nodes.fresh
    expect(fresh.style.radius).toBe(9)
    expect(gained(made(kind, {}).warnings, warnings)).toEqual(radiusDrawn(fresh.kind, fresh.size, fresh.style) === undefined ? [keptNotDrawn(1)] : [])
  })

  it('the clause names the three kinds that draw one, and no other kind does', () => {
    expect(SHAPE_KINDS.filter((kind) => radiusDrawn(kind, { width: 100, depth: 100 }, { radius: 9 }) !== undefined).sort()).toEqual(['box', 'roundedBox', 'zone'])
  })

  it('updateShape and updateWhere on a zone gain no clause, and a sticky note that is written beside it is counted alone', () => {
    const alone = run(bakery(), { op: 'updateShape', shape: 'shop', style: { radius: 9 } })
    expect(radiusOf(alone.doc, 'shop')).toBe(9)
    expect(gained([], alone.warnings)).toEqual([])
    const ruled = run(bakery(), { op: 'updateWhere', shapes: { kind: 'zone' }, set: { style: { radius: 9 } } })
    expect(radiusOf(ruled.doc, 'shop')).toBe(9)
    expect(gained([], ruled.warnings)).toEqual([])
    const { doc, warnings } = run(bakery(), { op: 'updateShape', shape: 'shop', style: { radius: 9 } }, { op: 'updateShape', shapes: ['slip', 'oven'], style: { radius: 9 } })
    expect([radiusOf(doc, 'shop'), radiusOf(doc, 'slip'), radiusOf(doc)]).toEqual([9, 9, 9])
    expect(gained([], warnings)).toEqual([keptNotDrawn(1)])
  })

  it('updateShape says the clause for a sticky note and counts a text in the same line', () => {
    const { warnings } = run(bakery(), { op: 'updateShape', shape: 'slip', style: { radius: 9 } }, { op: 'updateShape', shapes: ['board', 'oven'], style: { radius: 9 } })
    expect(gained([], warnings)).toEqual([keptNotDrawn(2)])
  })

  it('a box that becomes an ellipse keeps the word, and only an operation that writes the word says the clause', () => {
    const round = onShape(bakery(), 12).doc
    const turned = run(round, { op: 'updateShape', shape: 'oven', kind: 'ellipse' })
    expect(radiusOf(turned.doc)).toBe(12)
    expect(gained([], turned.warnings)).toEqual([])
    expect(gained([], run(round, { op: 'updateShape', shape: 'oven', kind: 'ellipse', style: { radius: 12 } }).warnings)).toEqual([keptNotDrawn(1)])
  })
})

describe('updateWhere', () => {
  it('lays a radius on many boxes and the answer gains no line', () => {
    const many = bakeryOf(12)
    const { doc, warnings } = run(many, { op: 'updateWhere', shapes: LOAVES, set: { style: { radius: 12 } } })
    expect(Object.values(doc.nodes).filter((node) => node.style.radius === 12)).toHaveLength(12)
    expect(warnings).toEqual([])
  })

  it.each(OFF)('%s takes it off them all and leaves the file of before', (off) => {
    const many = bakeryOf(12)
    const round = run(many, { op: 'updateWhere', shapes: LOAVES, set: { style: { radius: 12 } } }).doc
    expect(bytes(run(round, { op: 'updateWhere', shapes: LOAVES, set: { style: { radius: off } } }).doc)).toBe(bytes(many))
  })

  it('over every shape of the drawing counts in one line those that draw none', () => {
    const { doc, warnings } = run(bakeryOf(3), { op: 'updateWhere', shapes: {}, set: { style: { radius: 12 } } })
    expect(Object.values(doc.nodes).every((node) => node.style.radius === 12)).toBe(true)
    expect(gained([], warnings)).toEqual([keptNotDrawn(3)])
  })
})

describe('the outline', () => {
  const linesOf = (doc: ArchDocument): string[] => describeDocument(doc).split('\n').map((line) => line.trim())
  const lineOf = (doc: ArchDocument, id: string): string => linesOf(doc).find((line) => line.startsWith(`${id} `)) ?? ''
  const sayRadius = (doc: ArchDocument): number => linesOf(doc).filter((line) => /\bcorner radius \d/.test(line)).length

  it('says the words and the number on the line of a shape that says a radius, and nothing where none does', () => {
    const plain = bakery()
    const round = onShape(onShape(plain, 12).doc, 7.5, 'shop').doc
    expect(lineOf(round, 'oven')).toBe(`${lineOf(plain, 'oven')}, corner radius 12`)
    expect(lineOf(round, 'shop')).toBe(`${lineOf(plain, 'shop')}, corner radius 7.5`)
    expect([sayRadius(plain), sayRadius(round)]).toEqual([0, 2])
  })

  it('says a glow before it on the same line', () => {
    const plain = bakery()
    const lit = run(plain, { op: 'updateShape', shape: 'oven', style: { glow: 0.4, radius: 12 } }).doc
    expect(lineOf(lit, 'oven')).toBe(`${lineOf(plain, 'oven')}, glow 0.4, corner radius 12`)
  })

  it('says it for each of the seven shapes of the complete fixture that say one', () => {
    const { doc } = parseDocument(full())
    const everyShape = [doc, ...Object.values(doc.diagrams ?? {})].flatMap((content) => Object.values(content.nodes))
    expect(everyShape.filter((node) => node.style.radius !== undefined)).toHaveLength(7)
    expect(describeDocument(doc).match(/\bcorner radius \d/g)).toHaveLength(7)
  })
})

describe('the comparison of two versions', () => {
  it('gives one line for two drawings that differ in a radius alone, and says a radius that went', () => {
    const plain = bakery()
    const round = onShape(plain, 12).doc
    expect(describeChanges(plain, round)).toEqual(['changed the corner radius of oven "Oven" to 12'])
    expect(describeChanges(round, onShape(round, 30).doc)).toEqual(['changed the corner radius of oven "Oven" to 30'])
    expect(describeChanges(round, plain)).toEqual(['changed the corner radius of oven "Oven" to none'])
  })

  it('gives two lines for a radius and a glow', () => {
    const plain = bakery()
    const both = run(plain, { op: 'updateShape', shape: 'oven', style: { radius: 12, glow: 0.4 } }).doc
    expect(describeChanges(plain, both)).toEqual(['changed the glow of oven "Oven" to 0.4', 'changed the corner radius of oven "Oven" to 12'])
  })

  it('counts many', () => {
    const few = bakeryOf(12)
    const round = run(few, { op: 'updateWhere', shapes: LOAVES, set: { style: { radius: 12 } } }).doc
    expect(describeChanges(few, round)).toEqual(['changed the corner radius of 12 shapes to 12'])
  })
})

describe('a word that is not the field', () => {
  /** The names of the prototype chain are made from code points: no row types them raw. */
  const chained = [String.fromCodePoint(95, 95, 112, 114, 111, 116, 111, 95, 95), String.fromCodePoint(99, 111, 110, 115, 116, 114, 117, 99, 116, 111, 114)]

  it.each([...chained, 'Radius', 'cornerRadius'])('%s under style is refused as any unknown field', (word) => {
    const style = Object.fromEntries([[word, 12]])
    expect(refusal(bakery(), { op: 'updateShape', shape: 'oven', style })).toMatch(/unknown field/)
    expect(radiusOf(bakery())).toBeUndefined()
  })

  it('Radius with a capital letter is told the word that the field has', () => {
    expect(refusal(bakery(), { op: 'updateShape', shape: 'oven', style: { Radius: 12 } })).toMatch(/"radius"/)
  })
})
