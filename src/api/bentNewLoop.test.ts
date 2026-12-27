import { describe, expect, it } from 'vitest'
import { homeLoopBends, homeLoopsOf } from '../model/homeLoop'
import type { ArchDocument, HomeLoop, HomeLoopBendPoint } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { applyOps } from './ops'
import { FIELD_EXAMPLES } from './testing/opExamples'
import { mill } from './testing/millLoop'

/** addLoop takes the points that bend its two sides, as updateLoop takes them: a loop is bent from its first operation. */

const AHEAD: HomeLoopBendPoint[] = [{ at: 0.62, by: 2.5 }, { at: 0.24, by: 0.4 }]
const HOMEWARD: HomeLoopBendPoint[] = [{ at: 0.5, by: 3 }]
const inOrder = (points: readonly HomeLoopBendPoint[]): HomeLoopBendPoint[] => [...points].sort((one, other) => one.at - other.at)

/** One drawing for every row: a batch changes no drawing that it is handed. */
const MILL = mill()
/** The loop from Loom out to Dock and back, which `mill` does not hold. */
const NEW = { op: 'addLoop', id: 'h_bay', home: 'loom', end: 'dock' }
const bay = (doc: ArchDocument): HomeLoop => homeLoopsOf(doc).find((loop) => loop.id === 'h_bay') as HomeLoop
const sides = (doc: ArchDocument) => ({ out: homeLoopBends(bay(doc), 'out'), back: homeLoopBends(bay(doc), 'back') })
const text = (doc: ArchDocument): string => serializeDocument(doc)
/** The same loop made plain and then bent by updateLoop. */
const inTwo = (fields: object, points: object): ArchDocument => applyOps(MILL, [{ ...NEW, ...fields }, { op: 'updateLoop', loop: 'h_bay', ...points }]).doc
const inOne = (fields: object): ArchDocument => applyOps(MILL, [{ ...NEW, ...fields }]).doc

describe('addLoop with the points of a side', () => {
  it.each([
    ['outBends', { outBends: AHEAD }, inOrder(AHEAD), []],
    ['backBends', { backBends: HOMEWARD }, [], HOMEWARD],
    ['both', { outBends: AHEAD, backBends: HOMEWARD }, inOrder(AHEAD), HOMEWARD],
    ['an empty list', { outBends: [], backBends: HOMEWARD }, [], HOMEWARD],
    ['null', { outBends: AHEAD, backBends: null }, inOrder(AHEAD), []],
    ['nothing but empty and null', { outBends: null, backBends: [] }, [], []],
  ])('%s: the loop says the points in the order of "at", and the other side stays plain', (_name, points, out, back) => {
    const doc = inOne(points)
    expect(sides(doc)).toEqual({ out, back })
    expect(text(inOne(points))).toBe(text(doc))
  })

  it.each([
    ['one side', {}, { outBends: AHEAD }],
    ['both sides', {}, { outBends: AHEAD, backBends: HOMEWARD }],
    ['a loop that passes a shape', { out: ['kiln'] }, { backBends: HOMEWARD }],
    ['wide, hidden and the two texts', { wide: 0.5, hidden: 'back', outLabel: 'sent', backLabel: 'home again' }, { outBends: AHEAD, backBends: HOMEWARD }],
    ['home and end by their labels', { home: 'Loom', end: 'Dock', color: '#ff8fb1' }, { outBends: HOMEWARD }],
  ])('%s: the file is, byte for byte, the file after addLoop and updateLoop', (_name, fields, points) => {
    const one = inOne({ ...fields, ...points })
    expect(text(one)).toBe(text(inTwo(fields, points)))
    expect(Object.keys(bay(one))).toEqual(Object.keys(bay(inTwo(fields, points))))
    const read = parseDocument(JSON.parse(text(one)))
    expect(read.warnings).toEqual([])
    expect(text(read.doc)).toBe(text(one))
  })

  it('the answer says the points as the answer of updateLoop leaves them said', () => {
    const { results } = applyOps(MILL, [{ ...NEW, outBends: AHEAD }])
    expect(results[0].say).toContain('outBends [{"at":0.24,"by":0.4},{"at":0.62,"by":2.5}]')
  })

  it('an addLoop that names no points writes the bytes that it wrote without the two fields', () => {
    const plain = (fields: object): string => text(applyOps(MILL, [{ ...NEW, ...fields }]).doc)
    for (const fields of [{}, { out: ['kiln'] }, { wide: 1, hidden: 'out', outLabel: 'sent' }]) {
      expect(plain({ ...fields, outBends: null, backBends: [] })).toBe(plain(fields))
      expect(Object.keys(bay(inOne(fields)))).not.toContain('outBends')
    }
  })

  it('the examples of addLoop enter each of the two lists', () => {
    const named = FIELD_EXAMPLES.addLoop.flatMap((example) => Object.keys(example))
    expect(named).toEqual(expect.arrayContaining(['outBends', 'backBends']))
  })

})
