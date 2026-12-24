import { describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import { FIXTURE_PHASES, phasesFixture } from '../model/phasesFixture'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { problems } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * Files in which a shape says its name from a later phase on. Each is JSON TEXT, so that a key such as
 * `__proto__` really is in the file. The shape is the one of the fixture that every phase draws.
 */

const text = JSON.stringify
const [, SECOND, THIRD] = Object.values(FIXTURE_PHASES)
const SHAPE = 'n_build'
const BASE = text(JSON.parse(serializeDocument(phasesFixture())))
const SOUND = parseDocument(BASE).doc
const OWN = SOUND.nodes[SHAPE].label
/** A name that the shape does not have, and that no sentence of the app holds. */
const NEW = 'Quokka ledger'
const mark = (...points: number[]): string => String.fromCodePoint(...points)
/** Markup, written by the numbers of its marks. */
const MARKUP = `${mark(0x3c)}b onload=x${mark(0x3e)}`

/** The text of the file in which the shape says this text under `later`. */
function file(later: string): string {
  const head = `"${SHAPE}":{`
  expect(BASE.split(head)).toHaveLength(2)
  return BASE.replace(head, `${head}"later":${later},`)
}

/** An entry of the second phase that writes this text as its name, alone or beside something else. */
const named = (name: string, beside = ''): string => file(`[{"from":"${SECOND}",${beside}"label":${name}}]`)

/** The file in which the shape is made this and says this under `later`. */
function fileOf(over: Raw, later: unknown): string {
  const drawing = JSON.parse(BASE) as { nodes: Record<string, Raw> }
  drawing.nodes[SHAPE] = { ...drawing.nodes[SHAPE], ...over, later }
  return text(drawing)
}

const read = (written: string) => {
  const { doc, warnings } = parseDocument(written)
  expect(problems(doc)).toEqual([])
  return { later: doc.nodes[SHAPE].later, warnings, doc }
}

const says = (sentence: string): string => `Shape "${SHAPE}": ${sentence}`
const ONE_NAME = says('1 name from a phase on was not written as a text of 10,000 characters at the most, free of control characters; removed it.')
const ONE_PLACE = says('1 place from a phase on was not written as two numbers, x and z, within the bounds of a drawing; removed it.')
const ONE_SIZE = says('1 size from a phase on was not written as numbers, a width, a depth or a height, within the bounds of a shape; removed what was not.')
const ON_A_NOTE = says('1 name from a phase on was on a sticky note, which has one text in every phase; removed it.')
const HAS_ALREADY = says('it is renamed from a phase on to the name that it has already; removed that name.')
const unknown = (key: string): string => `Ignored the unknown property "${key}" on a change of a shape from a phase on.`

describe('a name from a later phase on, in a file', () => {
  it.each([
    ['a name alone', NEW],
    ['an empty name', ''],
    ['a name of two lines', `${NEW}\nsecond line`],
    ['a name of markup', MARKUP],
    ['a name of 10,000 letters', 'n'.repeat(LIMITS.label)],
    ['a name with a line separator, which the own name of a shape keeps too', `${NEW}${mark(0x2028)}more`],
    ['a name with a mark that turns its direction, which the own name of a shape keeps too', `${mark(0x202e)}${NEW}`],
  ])('%s stands alone in an entry, with nothing to say, and comes back byte for byte through a save and a read', (_name, label) => {
    const { later, warnings, doc } = read(named(text(label)))
    expect(warnings).toEqual([])
    expect(later).toEqual([{ from: SECOND, label }])
    const saved = serializeDocument(doc)
    const again = parseDocument(saved)
    expect(again.warnings).toEqual([])
    expect(serializeDocument(again.doc)).toBe(saved)
    // Every phase before it reads the name of the file.
    expect(doc.nodes[SHAPE].label).toBe(OWN)
  })

  it('is written after the place and before the size, however the file orders the keys of an entry', () => {
    const { later, doc } = read(file(`[{"size":{"height":9},"label":${text(NEW)},"position":{"z":7,"x":5},"kind":"cylinder","from":"${SECOND}"}]`))
    expect(text(later)).toBe(text([{ from: SECOND, kind: 'cylinder', position: { x: 5, z: 7 }, label: NEW, size: { height: 9 } }]))
    expect(text(parseDocument(serializeDocument(doc)).doc.nodes[SHAPE].later)).toBe(text(later))
  })

  const NO_NAME: Array<[name: string, written: string]> = [
    ['a number', '9'],
    ['true', 'true'],
    ['a list', `[${text(NEW)}]`],
    ['an object', `{"text":${text(NEW)}}`],
    ['null', 'null'],
    ['10,001 letters', text('n'.repeat(LIMITS.label + 1))],
    ['a text with a bell in it', text(`${NEW}${mark(0x07)}`)],
    ['a text with a carriage return and a line feed', text(`${NEW}${mark(0x0d, 0x0a)}more`)],
  ]

  it.each(NO_NAME)('a name that is %s is said once and goes whole, never mended: alone the entry goes with it, beside a place the place stays', (_name, written) => {
    const alone = read(named(written))
    expect([alone.later, alone.warnings]).toEqual([undefined, [ONE_NAME]])
    const beside = read(named(written, '"position":{"x":5,"z":7},'))
    expect([beside.later, beside.warnings]).toEqual([[{ from: SECOND, position: { x: 5, z: 7 } }], [ONE_NAME]])
    for (const sentence of [...alone.warnings, ...beside.warnings]) expect(sentence).not.toMatch(/Quokka|nnnn/)
  })

  it.each(NO_NAME.slice(5))('a name that is %s is one that the own name of a shape would be mended from', (_name, written) => {
    const own = BASE.replace(`"label":${text(OWN)}`, `"label":${written}`)
    expect(own).not.toBe(BASE)
    expect(parseDocument(own).warnings).toHaveLength(1)
  })

  it('stays beside a place and beside a size that fell, each said once', () => {
    const { later, warnings } = read(named(text(NEW), '"position":{"x":"5","z":7},"size":{"width":0},'))
    expect(later).toEqual([{ from: SECOND, label: NEW }])
    expect(warnings).toEqual([ONE_PLACE, ONE_SIZE])
  })

  it('several names that fall on one shape are said once, with their count, and no word of the file is in the sentence', () => {
    const { later, warnings } = read(file(`[{"from":"${SECOND}","label":[${text(MARKUP)}]},{"from":"${THIRD}","label":7,"position":{"x":5,"z":7}}]`))
    expect(warnings).toEqual([says('2 names from a phase on were not written as texts of 10,000 characters at the most, free of control characters; removed them.')])
    expect(later).toEqual([{ from: THIRD, position: { x: 5, z: 7 } }])
  })

  it('reads the own keys of an entry alone: a name under __proto__ is no name, and the two keys are said as keys that nobody knows', () => {
    const inherited = read(file(`[{"from":"${SECOND}","__proto__":{"label":${text(NEW)}},"constructor":{"label":${text(NEW)}}}]`))
    expect(inherited.later).toBeUndefined()
    expect(inherited.warnings).toEqual([unknown('__proto__'), unknown('constructor'), says('1 change from a phase on said nothing that changes; removed it.')])
    const beside = read(named(text(NEW), '"__proto__":{"label":"other"},'))
    expect(beside.later).toEqual([{ from: SECOND, label: NEW }])
    expect(Object.getPrototypeOf(beside.later?.[0])).toBe(Object.prototype)
    expect(({} as Raw).label).toBeUndefined()
  })

  it('on a zone goes with a sentence of its own', () => {
    const { later, warnings, doc } = read(fileOf({ kind: 'zone', concept: undefined }, [{ from: SECOND, label: NEW }]))
    expect(warnings).toEqual([says('1 name from a phase on was on a zone, which has one name in every phase; removed it.')])
    expect([later, doc.nodes[SHAPE].label]).toEqual([undefined, OWN])
  })

  it('on a sticky note goes with a sentence of its own, said once with its count, and what else the entry says stands', () => {
    const note = { kind: 'note', concept: undefined }
    const quiet = parseDocument(fileOf(note, undefined)).warnings
    const one = read(fileOf(note, [{ from: SECOND, label: NEW, position: { x: 5, z: 7 } }]))
    expect(one.warnings).toEqual([...quiet, ON_A_NOTE])
    expect([one.later, one.doc.nodes[SHAPE].label]).toEqual([[{ from: SECOND, position: { x: 5, z: 7 } }], OWN])
    const two = read(fileOf(note, [{ from: SECOND, label: NEW }, { from: THIRD, label: 7, size: { height: 9 } }]))
    expect(two.warnings).toEqual([...quiet, says('2 names from a phase on were on a sticky note, which has one text in every phase; removed them.')])
    expect(two.later).toEqual([{ from: THIRD, size: { height: 9 } }])
    expect(serializeDocument(parseDocument(serializeDocument(one.doc)).doc)).toBe(serializeDocument(one.doc))
  })

  it('reads the first 12 entries of a list and no more: a name in the 13th is not read', () => {
    const entries = [...Array.from({ length: LIMITS.phases }, () => ({ from: 'p_none', position: { x: 5, z: 7 } })), { from: SECOND, label: NEW }]
    const { later, warnings } = read(file(text(entries)))
    expect(later).toBeUndefined()
    expect(warnings[0]).toBe(says(`it had more than ${LIMITS.phases} changes from a phase on; read the first ${LIMITS.phases}.`))
    expect(text(warnings)).not.toContain('Quokka')
  })
})

describe('a name from a later phase on, held against the shape just before', () => {
  it('that the shape has already goes with a sentence of a name, and a place beside it stays', () => {
    const { later, warnings } = read(named(text(OWN), '"position":{"x":5,"z":7},'))
    expect(warnings).toEqual([HAS_ALREADY])
    expect(later).toEqual([{ from: SECOND, position: { x: 5, z: 7 } }])
    const twice = read(file(`[{"from":"${SECOND}","label":${text(NEW)}},{"from":"${THIRD}","label":${text(NEW)}}]`))
    expect([twice.later, twice.warnings]).toEqual([[{ from: SECOND, label: NEW }], [HAS_ALREADY]])
  })

  it('beside another sort survives as written, and a name that the sort makes anyway goes with the sentence of a name', () => {
    const shape = phasesFixture().nodes[SHAPE]
    const nameOf = (concept: string | undefined): string => createNode({ kind: shape.kind, concept, layerId: shape.layerId }).label
    const bySort = { label: nameOf(shape.concept) }
    const own = read(fileOf(bySort, [{ from: SECOND, concept: 'database', label: NEW }]))
    expect([own.later, own.warnings]).toEqual([[{ from: SECOND, concept: 'database', label: NEW }], []])
    const made = read(fileOf(bySort, [{ from: SECOND, concept: 'database', label: nameOf('database') }]))
    expect([made.later, made.warnings]).toEqual([[{ from: SECOND, concept: 'database' }], [HAS_ALREADY]])
  })
})
