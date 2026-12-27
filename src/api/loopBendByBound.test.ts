import { describe, expect, it } from 'vitest'
import { HOME_LOOP_BEND_BY_MOST, homeLoopsOf, putHomeLoop } from '../model/homeLoop'
import type { ArchDocument, HomeLoopBendPoint } from '../model/types'
import { serializeDocument, WORLD } from '../model/validate'
import { applyOps } from './ops'
import { describeDocument } from './outline'
import { MILL_LOOP, mill, millAfter, millLoop } from './testing/millLoop'
import { refusal } from './testing/refusal'

/** How far out addLoop and updateLoop lay a point of a side of a loop: `by` up to its bound, and what they answer above it. */

const MILL = mill()
const NEW_ID = 'h_bay'
const DOORS: [string, object][] = [
  ['addLoop', { op: 'addLoop', id: NEW_ID, home: 'loom', end: 'dock' }],
  ['updateLoop', { op: 'updateLoop', loop: MILL_LOOP }],
]
/** The next number that a file can say above the bound. */
const NEXT_ABOVE = 1000000.0000000001
/** A number as a text of 308 digits says it. */
const OF_308_DIGITS = JSON.parse('7'.repeat(308)) as number
const ABOVE: [string, number, string][] = [
  ['the next number above the bound', NEXT_ABOVE, '1000000.0000000001'],
  ['a number of 308 digits', OF_308_DIGITS, '7.777777777777778e+307'],
  ['the largest number', Number.MAX_VALUE, '1.7976931348623157e+308'],
]
/** A point as a file of text gives it. */
const written = (json: string): unknown => JSON.parse(json)
const loopOf = (doc: ArchDocument, id: string) => homeLoopsOf(doc).find((loop) => loop.id === id)
/** The points that the outline says for the way out of the one loop of the mill, read as an agent reads them. */
function saidOut(doc: ArchDocument): HomeLoopBendPoint[] {
  const list = /, outBends (\[[^\]]*\])/.exec(describeDocument(doc))?.[1]
  return list === undefined ? [] : (JSON.parse(list) as HomeLoopBendPoint[])
}

describe('the bound of "by"', () => {
  it('is the bound of a coordinate', () => {
    expect(HOME_LOOP_BEND_BY_MOST).toBe(WORLD)
  })

  it.each(DOORS)('%s takes a point at the bound and keeps it to the digit', (name, op) => {
    const { doc } = applyOps(MILL, [{ ...op, backBends: [{ at: 0.5, by: HOME_LOOP_BEND_BY_MOST }] }])
    expect(loopOf(doc, name === 'addLoop' ? NEW_ID : MILL_LOOP)?.backBends).toEqual([{ at: 0.5, by: 1_000_000 }])
  })

  describe.each(DOORS)('%s refuses', (name, op) => {
    it.each(ABOVE)('%s in one line that names the entry, and nothing changes', (_, by, shown) => {
      const before = serializeDocument(MILL)
      const sentence = refusal(MILL, { ...op, outBends: [{ at: 0.3, by: 2 }, { at: 0.6, by }] })
      expect(sentence).toBe(`ops[0] (${name}): "outBends[1].by" must be at most 1,000,000, not ${shown}.`)
      expect(sentence.length).toBeLessThanOrEqual(160)
      expect(sentence).not.toMatch(/[\r\n]/)
      expect(serializeDocument(MILL)).toBe(before)
    })
  })

  it('of two entries at fault, one above the bound and a later one off the side, the one off the side is named: the rule of a point is asked first', () => {
    expect(refusal(MILL, { op: 'updateLoop', loop: MILL_LOOP, outBends: [{ at: 0.3, by: 2_000_000 }, { at: 0.9, by: 2 }] })).toBe('ops[0] (updateLoop): "outBends[1].at" must be from 0.1465 to 0.8535, not 0.9.')
  })

  it('a point above the bound that says a third property is named by its "by"', () => {
    expect(refusal(MILL, { op: 'updateLoop', loop: MILL_LOOP, outBends: [written('{"at":0.5,"by":2000000,"colour":"red"}')] })).toBe('ops[0] (updateLoop): "outBends[0].by" must be at most 1,000,000, not 2000000.')
  })
})

describe('the points of a side read from the outline and sent back', () => {
  it('a point at the bound is said whole, and the list with one point more is taken', () => {
    const { doc } = millAfter(mill(), { outBends: [{ at: 0.5, by: HOME_LOOP_BEND_BY_MOST }] })
    expect(saidOut(doc)).toEqual([{ at: 0.5, by: 1_000_000 }])
    expect(millLoop(millAfter(doc, { outBends: [...saidOut(doc), { at: 0.8, by: 2 }] }).doc).outBends).toEqual([{ at: 0.5, by: 1_000_000 }, { at: 0.8, by: 2 }])
  })

  it('where the drawing in memory holds a point above the bound, the list is refused by that point, the drawing stays, and another field of the loop is still taken', () => {
    const far = { ...mill() }
    putHomeLoop(far, { ...millLoop(far), outBends: [{ at: 0.5, by: 1_885_606.77 }] })
    const before = serializeDocument(far)
    expect(refusal(far, { op: 'updateLoop', loop: MILL_LOOP, outBends: [...saidOut(far), { at: 0.8, by: 2 }] })).toBe('ops[0] (updateLoop): "outBends[0].by" must be at most 1,000,000, not 1885606.77.')
    expect(serializeDocument(far)).toBe(before)
    expect(millLoop(millAfter(far, { wide: 0.4 }).doc).outBends).toEqual([{ at: 0.5, by: 1_885_606.77 }])
  })
})
