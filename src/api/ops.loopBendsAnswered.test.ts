import { describe, expect, it } from 'vitest'
import { layoutHomeLoops } from '../geometry/homeLoopLayout'
import { trueHomeLoopBends } from '../model/homeLoop'
import { checkDocument } from './check'
import { mill, millAfter, millLoop } from './testing/millLoop'

/** What updateLoop answers of the points that it laid, and a point that lies further out than any hand lays one. */

/** Every number that a value holds, however deep. */
function numbersOf(value: unknown): number[] {
  if (typeof value === 'number') return [value]
  return typeof value === 'object' && value !== null ? Object.values(value).flatMap(numbersOf) : []
}

describe('the points of a loop in an answer', () => {
  it('says the points of each side for which the operation sent a field, and a side that is plain again', () => {
    const bent = millAfter(mill(), { outBends: [{ at: 0.6, by: 3 }, { at: 0.3141592653589793, by: 1.5 }], backBends: [{ at: 0.5, by: 0.25 }] })
    expect(bent.results[0].say).toBe('Updated the loop (h_mill): outBends [{"at":0.3142,"by":1.5},{"at":0.6,"by":3}], backBends [{"at":0.5,"by":0.25}].')
    expect(millAfter(bent.doc, { outBends: null, color: '#ff8fb1' }).results[0].say).toBe('Updated the loop (h_mill): colour #ff8fb1, no outBends.')
    expect(millAfter(bent.doc, { backBends: [] }).results[0].say).toBe('Updated the loop (h_mill): no backBends.')
    expect(millAfter(bent.doc, { wide: 0.4 }).results[0].say).toBe('Updated the loop (h_mill): wide 0.4.')
  })
})

describe('a "by" that no hand lays', () => {
  it('an operation adds no bound of its own: the laid line of such a loop is made of finite numbers, and the check of the drawing answers', () => {
    const { doc } = millAfter(mill(), { outBends: [{ at: 0.5, by: 1e308 }] })
    expect(millLoop(doc).outBends).toEqual([{ at: 0.5, by: 1e308 }])
    expect(trueHomeLoopBends(millLoop(doc).outBends)).toHaveLength(1)
    const laid = [...layoutHomeLoops(doc).values()]
    expect(laid).toHaveLength(1)
    expect(numbersOf(laid).length).toBeGreaterThan(20)
    expect(numbersOf(laid).filter((number) => !Number.isFinite(number))).toEqual([])
    expect(Array.isArray(checkDocument(doc))).toBe(true)
  })
})
