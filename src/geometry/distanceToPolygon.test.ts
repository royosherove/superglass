import { describe, expect, it } from 'vitest'
import { distanceToPolygon } from './distanceToPolygon'

describe('distanceToPolygon', () => {
  const poly = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]

  it('is zero inside and on the outline', () => {
    expect(distanceToPolygon({ x: 5, y: 5 }, poly)).toBe(0)
    expect(distanceToPolygon({ x: 10, y: 5 }, poly)).toBe(0)
  })

  it('measures to the nearest edge or corner outside', () => {
    expect(distanceToPolygon({ x: 15, y: 5 }, poly)).toBe(5)
    expect(distanceToPolygon({ x: 13, y: 14 }, poly)).toBe(5)
  })

  it('handles a point, a segment and nothing', () => {
    expect(distanceToPolygon({ x: 3, y: 4 }, [{ x: 0, y: 0 }])).toBe(5)
    expect(distanceToPolygon({ x: 5, y: 3 }, [{ x: 0, y: 0 }, { x: 10, y: 0 }])).toBe(3)
    expect(distanceToPolygon({ x: 5, y: 3 }, [])).toBe(Infinity)
  })
})
