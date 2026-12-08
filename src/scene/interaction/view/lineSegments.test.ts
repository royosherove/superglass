import { describe, expect, it } from 'vitest'
import { segmentsOf } from './lineSegments'

describe('segmentsOf', () => {
  const square = [0, 0, 0, 10, 0, 0, 10, 0, 10, 0, 0, 10]

  it('turns a polyline into one segment per leg', () => {
    expect([...segmentsOf([0, 1, 2, 3, 4, 5], false)]).toEqual([0, 1, 2, 3, 4, 5])
    expect(segmentsOf(square, false)).toHaveLength(3 * 6)
  })

  it('closes the loop when asked', () => {
    const closed = segmentsOf(square, true)
    expect(closed).toHaveLength(4 * 6)
    // The last segment runs from the last point back to the first.
    expect([...closed.slice(18)]).toEqual([0, 0, 10, 0, 0, 0])
  })

  it('gives nothing for fewer than two points, and does not close a single leg onto itself', () => {
    expect(segmentsOf([], false)).toHaveLength(0)
    expect(segmentsOf([1, 2, 3], true)).toHaveLength(0)
    expect(segmentsOf([0, 0, 0, 1, 1, 1], true)).toHaveLength(6)
  })
})
