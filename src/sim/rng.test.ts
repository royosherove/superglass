import { describe, expect, it } from 'vitest'
import { Rng, weightedIndex } from './rng'

function take(rng: Rng, n: number): number[] {
  return Array.from({ length: n }, () => rng.next())
}

describe('Rng', () => {
  it('replays the same sequence for the same seed', () => {
    expect(take(new Rng(42), 50)).toEqual(take(new Rng(42), 50))
  })

  it('gives unrelated sequences for neighbouring seeds', () => {
    const a = take(new Rng(1), 20)
    const b = take(new Rng(2), 20)
    expect(a).not.toEqual(b)
    expect(a.filter((v, i) => v === b[i])).toHaveLength(0)
  })

  it('tells fractional seeds apart and survives garbage seeds', () => {
    expect(take(new Rng(1.5), 5)).not.toEqual(take(new Rng(1), 5))
    expect(take(new Rng(Number.NaN), 5)).toEqual(take(new Rng(0), 5))
    expect(take(new Rng(Number.POSITIVE_INFINITY), 5)).toEqual(take(new Rng(0), 5))
  })

  it('stays inside [0, 1) and is roughly uniform', () => {
    const rng = new Rng(7)
    const buckets = Array.from({ length: 10 }, () => 0)
    let sum = 0
    const n = 20000
    for (let i = 0; i < n; i++) {
      const v = rng.next()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
      buckets[Math.floor(v * 10)]++
      sum += v
    }
    expect(sum / n).toBeCloseTo(0.5, 1)
    for (const count of buckets) expect(Math.abs(count - n / 10)).toBeLessThan(n * 0.015)
  })

  it('restarts from a new seed with reseed', () => {
    const rng = new Rng(3)
    take(rng, 10)
    rng.reseed(9)
    expect(take(rng, 10)).toEqual(take(new Rng(9), 10))
  })

  it('draws ranges inside their bounds', () => {
    const rng = new Rng(5)
    for (let i = 0; i < 500; i++) {
      const v = rng.range(-3, 8)
      expect(v).toBeGreaterThanOrEqual(-3)
      expect(v).toBeLessThan(8)
    }
  })
})

describe('weightedIndex', () => {
  it('maps u onto the cumulative weights', () => {
    const weights = [1, 3]
    expect(weightedIndex(weights, 0)).toBe(0)
    expect(weightedIndex(weights, 0.249)).toBe(0)
    expect(weightedIndex(weights, 0.251)).toBe(1)
    expect(weightedIndex(weights, 0.999)).toBe(1)
  })

  it('never picks an entry with no weight', () => {
    const weights = [0, 2, 0, 1, 0]
    for (let i = 0; i < 100; i++) expect([1, 3]).toContain(weightedIndex(weights, i / 100))
    expect(weightedIndex(weights, 0.999999)).toBe(3)
  })

  it('treats negative and non-finite weights as zero', () => {
    const weights = [-5, Number.NaN, 1, Number.POSITIVE_INFINITY]
    for (let i = 0; i < 50; i++) expect(weightedIndex(weights, i / 50)).toBe(2)
  })

  it('falls back to a uniform choice when every weight is zero', () => {
    const weights = [0, 0, 0, 0]
    expect(weightedIndex(weights, 0)).toBe(0)
    expect(weightedIndex(weights, 0.3)).toBe(1)
    expect(weightedIndex(weights, 0.6)).toBe(2)
    expect(weightedIndex(weights, 0.99)).toBe(3)
  })

  it('handles the trivial cases', () => {
    expect(weightedIndex([], 0.5)).toBe(0)
    expect(weightedIndex([4], 0.9)).toBe(0)
  })
})
