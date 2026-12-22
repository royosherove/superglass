import { describe, expect, it } from 'vitest'
import { FIXTURE_PHASES, phasesFixture } from '../model/phasesFixture'
import type { LaterShape } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { problems } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * Files in which a shape says its size from a later phase on. Each is JSON TEXT, so that a key such as
 * `__proto__` really is in the file. The shape is the one of the fixture that every phase draws.
 */

const text = JSON.stringify
const [, SECOND, THIRD] = Object.values(FIXTURE_PHASES)
const SHAPE = 'n_build'
const BASE = text(JSON.parse(serializeDocument(phasesFixture())))
const SOUND = parseDocument(BASE).doc
const OWN = SOUND.nodes[SHAPE].size
/** A size that the shape does not have, in each measure. */
const WIDE = OWN.width + 40
const DEEP = OWN.depth + 30
const TALL = OWN.height + 20
/** Markup, written by the numbers of its marks. */
const MARKUP = `${String.fromCodePoint(0x3c)}b onload=x${String.fromCodePoint(0x3e)}`

/** The text of the file in which the shape says this text under `later`. */
function file(later: string): string {
  const head = `"${SHAPE}":{`
  expect(BASE.split(head)).toHaveLength(2)
  return BASE.replace(head, `${head}"later":${later},`)
}

/** An entry of the second phase that writes this text as its size, alone or beside a place. */
const sized = (size: string, beside = ''): string => file(`[{"from":"${SECOND}",${beside}"size":${size}}]`)

const read = (written: string) => {
  const { doc, warnings } = parseDocument(written)
  expect(problems(doc)).toEqual([])
  return { later: doc.nodes[SHAPE].later, warnings, doc }
}

const ONE_SIZE = `Shape "${SHAPE}": 1 size from a phase on was not written as numbers, a width, a depth or a height, within the bounds of a shape; removed what was not.`
const unknown = (key: string): string => `Ignored the unknown property "${key}" on the size of a shape from a phase on.`

describe('a size from a later phase on, in a file', () => {
  it.each([
    ['all three measures', { width: WIDE, depth: DEEP, height: TALL }],
    ['a width alone', { width: WIDE }],
    ['a depth alone', { depth: DEEP }],
    ['a height alone', { height: TALL }],
    ['a height of nought', { height: 0 }],
    ['the bounds themselves', { width: 1, depth: 100_000, height: 100_000 }],
  ])('%s stands alone in an entry, with nothing to say, and comes back byte for byte through a save and a read', (_name, size) => {
    const { later, warnings, doc } = read(sized(text(size)))
    expect(warnings).toEqual([])
    expect(later).toEqual([{ from: SECOND, size }])
    const saved = serializeDocument(doc)
    const again = parseDocument(saved)
    expect(again.warnings).toEqual([])
    expect(serializeDocument(again.doc)).toBe(saved)
    // Every phase before it reads the size of the file.
    expect(doc.nodes[SHAPE].size).toEqual(OWN)
  })

  it('is written after the place, its measures as width, depth and height, however the file orders them', () => {
    const { later, doc } = read(file(`[{"size":{"height":${TALL},"depth":${DEEP},"width":${WIDE}},"position":{"z":7,"x":5},"from":"${SECOND}"}]`))
    expect(text(later)).toBe(text([{ from: SECOND, position: { x: 5, z: 7 }, size: { width: WIDE, depth: DEEP, height: TALL } }]))
    expect(text(parseDocument(serializeDocument(doc)).doc.nodes[SHAPE].later)).toBe(text(later))
  })

  const NO_SIZE: Array<[name: string, written: string]> = [
    ['a text', '"large"'],
    ['a text of markup', text(MARKUP)],
    ['a number', '9'],
    ['a list', `[${WIDE},${DEEP},${TALL}]`],
    ['null', 'null'],
    ['an object that names no measure', '{}'],
  ]

  it.each(NO_SIZE)('a size that is %s is said once and goes: alone the entry goes with it, beside a place the place stays', (_name, written) => {
    const alone = read(sized(written))
    expect([alone.later, alone.warnings]).toEqual([undefined, [ONE_SIZE]])
    const beside = read(sized(written, '"position":{"x":5,"z":7},'))
    expect([beside.later, beside.warnings]).toEqual([[{ from: SECOND, position: { x: 5, z: 7 } }], [ONE_SIZE]])
    expect(text(beside.warnings)).not.toContain('onload')
  })

  const NO_MEASURE: Array<[name: string, measure: 'width' | 'depth' | 'height', written: string]> = [
    ...(['width', 'depth'] as const).flatMap((measure): Array<[string, 'width' | 'depth', string]> => [
      [`a ${measure} that is a text`, measure, '"12"'],
      [`a ${measure} of nought`, measure, '0'],
      [`a ${measure} of minus nought`, measure, '-0'],
      [`a ${measure} of 1e308`, measure, '1e308'],
      [`a ${measure} of 100,001`, measure, '100001'],
      [`a ${measure} that is null`, measure, 'null'],
    ]),
    ['a height under nought', 'height', '-1'],
    ['a height of 100,001', 'height', '100001'],
    ['a height that is a list', 'height', '[3]'],
  ]

  it.each(NO_MEASURE)('%s falls with one sentence and is never mended; a measure beside it stays', (_name, measure, written) => {
    const alone = read(sized(`{"${measure}":${written}}`))
    expect([alone.later, alone.warnings]).toEqual([undefined, [ONE_SIZE]])
    const other = measure === 'depth' ? 'width' : 'depth'
    const beside = read(sized(`{"${measure}":${written},"${other}":77}`))
    expect([beside.later, beside.warnings]).toEqual([[{ from: SECOND, size: { [other]: 77 } }], [ONE_SIZE]])
  })

  it('a height of minus nought is read as nought, as the own height of a shape reads it, and is saved as 0', () => {
    const own = JSON.parse(BASE) as { nodes: Record<string, Raw> }
    own.nodes[SHAPE] = { ...own.nodes[SHAPE], size: { ...OWN, height: 5 } }
    const written = text(own).replace(`"${SHAPE}":{`, `"${SHAPE}":{"later":[{"from":"${SECOND}","size":{"height":-0}}],`)
    const { doc, warnings } = parseDocument(written)
    expect(warnings).toEqual([])
    expect(doc.nodes[SHAPE].later?.[0].size?.height).toBe(0)
    const saved = serializeDocument(doc)
    expect(parseDocument(saved).doc.nodes[SHAPE].later).toEqual([{ from: SECOND, size: { height: 0 } }])
    expect(serializeDocument(parseDocument(saved).doc)).toBe(saved)
  })

  it('several sizes that fall on one shape are said once, with their count', () => {
    const { later, warnings } = read(file(`[{"from":"${SECOND}","size":"large"},{"from":"${THIRD}","size":{"width":0,"depth":${DEEP}}}]`))
    expect(warnings).toEqual([`Shape "${SHAPE}": 2 sizes from a phase on were not written as numbers, a width, a depth or a height, within the bounds of a shape; removed what was not.`])
    expect(later).toEqual([{ from: THIRD, size: { depth: DEEP } }])
  })

  it('the keys __proto__ and constructor and a key that nobody knows inside a size are each said as an unknown key, and the size stands', () => {
    const { later, warnings } = read(sized(`{"width":${WIDE},"__proto__":{"width":3},"constructor":4,"girth":5}`))
    expect(warnings).toEqual([unknown('__proto__'), unknown('constructor'), unknown('girth')])
    expect(later).toEqual([{ from: SECOND, size: { width: WIDE } }])
    expect(Object.getPrototypeOf(later?.[0].size)).toBe(Object.prototype)
    const any: Raw = {}
    expect([any.width, any.depth, any.height, any.size]).toEqual([undefined, undefined, undefined, undefined])
  })

  it('a key of markup inside a size stands in its sentence only as a name in quotes', () => {
    const { warnings } = read(sized(`{"width":${WIDE},${text(MARKUP)}:1}`))
    expect(warnings).toEqual([unknown(MARKUP)])
  })

  it('a size on a zone goes with the sentence of a zone', () => {
    const drawing = JSON.parse(BASE) as { nodes: Record<string, Raw> }
    drawing.nodes[SHAPE] = { ...drawing.nodes[SHAPE], kind: 'zone', concept: undefined, later: [{ from: SECOND, size: { width: WIDE } }] }
    const { doc, warnings } = parseDocument(text(drawing))
    expect(warnings).toEqual([`Shape "${SHAPE}": a zone is the same in every phase; removed its change from a phase on.`])
    expect([doc.nodes[SHAPE].later, doc.nodes[SHAPE].size]).toEqual([undefined, SOUND.nodes[SHAPE].size])
  })

  it('the entry after the twelfth is not read: a size there is not kept, and one in the twelfth is', () => {
    const place: LaterShape = { from: SECOND, position: { x: 5, z: 7 } }
    const size: LaterShape = { from: SECOND, size: { width: WIDE } }
    expect(LIMITS.phases).toBe(12)
    const past = read(file(text([...Array.from({ length: 12 }, () => place), size])))
    expect(past.later).toEqual([place])
    expect(past.warnings[0]).toBe(`Shape "${SHAPE}": it had more than 12 changes from a phase on; read the first 12.`)
    const within = read(file(text([...Array.from({ length: 11 }, () => place), size])))
    expect(within.later).toEqual([{ ...place, ...size }])
  })
})
