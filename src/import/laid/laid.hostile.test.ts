import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pointInFootprint } from '../../model/geometry'
import { parseDocument } from '../../model/validate'
import { IMPORT_LIMITS } from '../limits'
import { laidOut } from './index'
import type { Drawn } from './index'
import { box, chain, fan, joins, tower } from './testing/drawn'

// Every document, shape and connector that is made is counted; what is made is the real thing.
const made = vi.hoisted(() => ({ count: 0 }))
vi.mock('../../model/defaults', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../model/defaults')>()
  const counted = <A extends unknown[], R>(make: (...given: A) => R) => (...given: A): R => {
    made.count++
    return make(...given)
  }
  return { ...real, createDocument: counted(real.createDocument), createNode: counted(real.createNode), createEdge: counted(real.createEdge) }
})

const MOST = IMPORT_LIMITS.laidOfEach
const loose = (count: number): Drawn => ({ ...chain(count), connectors: [] })
const zonesOf = (...around: unknown[]): Drawn['zones'] => around.map((zone, at) => ({ label: `Zone ${at + 1}`, ...(zone !== undefined && { zone: zone as number }) }))
const readBack = (doc: unknown) => parseDocument(JSON.parse(JSON.stringify(doc))).repairs

describe('a drawing that no diagram is made of', () => {
  beforeEach(() => {
    made.count = 0
  })

  it('is refused with its counts where it has one shape more than are laid out, before anything is made', () => {
    expect(laidOut('plan.mmd', loose(MOST + 1))).toEqual({ refused: { kind: 'tooMany', shapes: MOST + 1, connectors: 0, most: MOST } })
    expect(laidOut('plan.mmd', { ...loose(MOST), zones: zonesOf(undefined) })).toEqual({ refused: { kind: 'tooMany', shapes: MOST + 1, connectors: 0, most: MOST } })
    expect(made.count).toBe(0)
  })

  it('is refused with its counts where it has one connector more than are laid out, before anything is made', () => {
    const drawn: Drawn = { ...loose(2), connectors: Array.from({ length: MOST + 1 }, () => joins(0, 1)) }
    expect(laidOut('plan.mmd', drawn)).toEqual({ refused: { kind: 'tooMany', shapes: 2, connectors: MOST + 1, most: MOST } })
    expect(made.count).toBe(0)
  })

  it('is opened at the bound itself: as many shapes and as many connectors as are laid out', () => {
    const whole = chain(MOST)
    const out = laidOut('plan.mmd', { ...whole, connectors: [...whole.connectors, joins(MOST - 1, 0)] })
    if ('refused' in out) throw new Error(out.refused.kind)
    expect([Object.keys(out.doc.nodes).length, Object.keys(out.doc.edges).length]).toEqual([MOST, MOST])
    expect(readBack(out.doc)).toBe(0)
  })

  it.each([
    ['itself', zonesOf(0)],
    ['a later zone', zonesOf(1, undefined)],
    ['a zone that names it back', zonesOf(1, 0)],
    ['a place past the list', zonesOf(undefined, 7)],
    ['a place before the list', zonesOf(undefined, -1)],
    ['half a place', zonesOf(undefined, 0.5)],
    ['no number', zonesOf(undefined, Number.NaN)],
    ['a number as text', zonesOf(undefined, '0')],
  ])('is refused as damaged where a zone names %s, and nothing is followed or made', (_, zones) => {
    expect(laidOut('plan.mmd', { ...loose(2), zones })).toEqual({ refused: { kind: 'damaged' } })
    expect(made.count).toBe(0)
  })

  it('is refused as damaged where a shape names no zone of the list', () => {
    for (const zone of [0, 3, -1, 1.5]) {
      expect(laidOut('plan.mmd', { ...loose(1), shapes: [box('Lost', zone)], zones: zone === 3 ? zonesOf(undefined) : [] })).toEqual({ refused: { kind: 'damaged' } })
    }
    expect(made.count).toBe(0)
  })

  it('is refused as damaged where a shape of the list is a zone by its kind: a zone stands in the list of zones', () => {
    expect(laidOut('plan.mmd', { ...loose(1), shapes: [{ kind: 'zone', label: 'No shape' }] })).toEqual({ refused: { kind: 'damaged' } })
    expect(made.count).toBe(0)
  })

  it('is refused as damaged where a shape names a word that is no concept or the concept of a zone, and where a zone names a concept that is no zone', () => {
    const words = ['no-such-shape', '', 'constructor', 'toString', '__proto__', 7, null, { id: 'c4-person' }] as string[]
    for (const concept of [...words, 'c4-boundary', 'c4-deployment-node']) {
      expect(laidOut('plan.puml', { ...loose(1), shapes: [{ kind: 'box', label: 'No shape', concept }] })).toEqual({ refused: { kind: 'damaged' } })
    }
    for (const concept of [...words, 'c4-person', 'c4-container']) {
      expect(laidOut('plan.puml', { ...loose(1), zones: [{ label: 'No zone', concept }] })).toEqual({ refused: { kind: 'damaged' } })
    }
    expect(made.count).toBe(0)
  })

  it('is refused as damaged where a connector ends on nothing of the lists', () => {
    for (const end of [{ shape: 2 }, { shape: -1 }, { shape: 0.5 }, { zone: 0 }, { zone: Number.NaN }]) {
      expect(laidOut('plan.mmd', { ...loose(2), connectors: [{ from: { shape: 0 }, to: end }] })).toEqual({ refused: { kind: 'damaged' } })
      expect(laidOut('plan.mmd', { ...loose(2), connectors: [{ from: end, to: { shape: 1 } }] })).toEqual({ refused: { kind: 'damaged' } })
    }
    expect(made.count).toBe(0)
  })

  it('is refused as too deep where zones stand one deeper in one another than a diagram keeps, and opened at that depth', () => {
    expect(laidOut('plan.mmd', tower(IMPORT_LIMITS.zonesDeep + 1))).toEqual({ refused: { kind: 'tooDeep' } })
    expect(made.count).toBe(0)
    const out = laidOut('plan.mmd', tower(IMPORT_LIMITS.zonesDeep))
    if ('refused' in out) throw new Error(out.refused.kind)
    for (let at = 0; at < IMPORT_LIMITS.zonesDeep; at++) expect(pointInFootprint(out.doc.nodes[`z${at + 1}`], out.doc.nodes[`n${at + 1}`].position)).toBe(true)
    expect(readBack(out.doc)).toBe(0)
  })

  it('is refused as too wide where neither the flow nor equal cells fit a file', () => {
    expect(laidOut('plan.mmd', fan(800, IMPORT_LIMITS.zonesDeep))).toEqual({ refused: { kind: 'tooWide' } })
  })
})

describe('what a diagram keeps of the words of a drawing', () => {
  it('cuts a label that is longer than a diagram keeps, of a shape, a zone and a connector, never through one sign', () => {
    const most = IMPORT_LIMITS.labelCharacters
    const face = String.fromCodePoint(0x1f600)
    const long = 'x'.repeat(most + 50)
    const out = laidOut('plan.mmd', {
      shapes: [box('x'.repeat(most - 1) + face + 'tail'), box(long)],
      zones: [{ label: long }],
      connectors: [{ ...joins(0, 1), label: long }],
      direction: 'right',
    })
    if ('refused' in out) throw new Error(out.refused.kind)
    expect(out.doc.nodes.n1.label).toBe('x'.repeat(most - 1))
    expect([out.doc.nodes.n2.label.length, out.doc.nodes.z1.label.length, out.doc.edges.e1.label.length]).toEqual([most, most, most])
    expect(readBack(out.doc)).toBe(0)
  })

  it('keeps a million characters of all the labels of a drawing together, shapes first: a later label is empty, and each cut is counted', () => {
    const full = 'x'.repeat(IMPORT_LIMITS.labelCharacters)
    const whole = IMPORT_LIMITS.labelCharactersInAll / IMPORT_LIMITS.labelCharacters
    const out = laidOut('plan.mmd', { shapes: [box('A'), box('B')], zones: [], connectors: Array.from({ length: whole + 5 }, () => ({ ...joins(0, 1), label: full })), direction: 'right' })
    if ('refused' in out) throw new Error(out.refused.kind)
    const labels = Object.values(out.doc.edges).map((edge) => edge.label.length)
    expect(labels.reduce((sum, length) => sum + length, 0) + 2).toBe(IMPORT_LIMITS.labelCharactersInAll)
    expect(labels.slice(-5)).toEqual([0, 0, 0, 0, 0])
    expect(out.leftOut).toEqual([{ kind: 'notRead', count: 6 }])
    expect(readBack(out.doc)).toBe(0)
  })

  it('hands on a label with none of the marks that a label of the model loses, uncounted', () => {
    const marked = `North${String.fromCodePoint(0x1b, 0x9b, 0xe0041)}wind`
    const out = laidOut('plan.mmd', { shapes: [box(marked), box('B')], zones: [{ label: marked }], connectors: [{ ...joins(0, 1), label: marked }], direction: 'right' })
    if ('refused' in out) throw new Error(out.refused.kind)
    expect([out.doc.nodes.n1.label, out.doc.nodes.z1.label, out.doc.edges.e1.label]).toEqual(['Northwind', 'Northwind', 'Northwind'])
    expect(out.leftOut).toEqual([])
    expect(readBack(out.doc)).toBe(0)
  })

  it.each([
    ['the folders of a path', ['', 'srv', 'drawings', 'plan.mmd'].join('/'), 'plan'],
    ['the folders of a path of another system', ['srv', 'drawings', 'plan.mmd'].join(String.fromCodePoint(92)), 'plan'],
    ['line breaks and signs that are not drawn', ['our', 'plan', 'of', 'today'].join(String.fromCodePoint(10, 0, 9, 127)) + '.d2', 'our plan of today'],
    ['more characters than a name may have', `${'n'.repeat(300)}.gv`, 'n'.repeat(IMPORT_LIMITS.name)],
    ['a control after DEL and a tag letter, which a name of the model loses', `North${String.fromCodePoint(0x9b, 0xe0041)}wind.mmd`, 'Northwind'],
    ['half a letter where the name is cut', `${'n'.repeat(IMPORT_LIMITS.name - 1)}${String.fromCodePoint(0x1f600)}.gv`, 'n'.repeat(IMPORT_LIMITS.name - 1)],
    ['a name of an ending alone', '.puml', 'Untitled diagram'],
    ['no name', '', 'Untitled diagram'],
  ])('names the diagram without %s', (_, fileName, name) => {
    const out = laidOut(fileName, chain(2))
    if ('refused' in out) throw new Error(out.refused.kind)
    expect(out.doc.name).toBe(name)
    expect(readBack(out.doc)).toBe(0)
  })
})
