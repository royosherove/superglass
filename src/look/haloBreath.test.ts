import { describe, expect, it } from 'vitest'
import { BREATH_LOW, BREATH_MS, breathShare } from './haloBreath'

/** A sum of milliseconds from a seed, the same at every run: up to about four days of steps, with a fraction. */
function sums(count: number): number[] {
  let seed = 20261225
  return Array.from({ length: count }, () => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return (seed / 2147483648) * 345_600_000
  })
}

describe('the share of its strength at which a halo that breathes is drawn', () => {
  it('breathes once in two to four seconds, down to a quarter to a half of its strength', () => {
    expect(BREATH_MS).toBeGreaterThanOrEqual(2000)
    expect(BREATH_MS).toBeLessThanOrEqual(4000)
    expect(BREATH_LOW).toBeGreaterThanOrEqual(0.25)
    expect(BREATH_LOW).toBeLessThanOrEqual(0.5)
  })

  it('is 1 to the bit where no step was ever taken, and again after each whole breath', () => {
    expect(Object.is(breathShare(0), 1)).toBe(true)
    for (const breaths of [1, 2, 7, 28_800]) expect(Object.is(breathShare(breaths * BREATH_MS), 1)).toBe(true)
  })

  it('is the low share at half a breath', () => {
    expect(breathShare(BREATH_MS / 2)).toBeCloseTo(BREATH_LOW, 12)
    expect(breathShare(BREATH_MS * 41.5)).toBeCloseTo(BREATH_LOW, 9)
  })

  it('goes down through the first half of a breath and comes back through the second, by a smooth wave', () => {
    const at = (part: number) => breathShare(BREATH_MS * part)
    expect([at(0.1), at(0.25), at(0.4)]).toEqual([at(0.9), at(0.75), at(0.6)].map((share) => expect.closeTo(share, 12)))
    expect(at(0.1)).toBeGreaterThan(at(0.25))
    expect(at(0.25)).toBeGreaterThan(at(0.4))
    expect(at(0.25)).toBeCloseTo((1 + BREATH_LOW) / 2, 12)
  })

  it('is finite and from the low share to 1 for 10,000 seeded sums and for a sum of a day of steps', () => {
    for (const sum of [...sums(10_000), 86_400_000, 86_400_000 + BREATH_MS / 2, Number.MAX_SAFE_INTEGER, 1e308]) {
      const share = breathShare(sum)
      expect(Number.isFinite(share)).toBe(true)
      expect(share).toBeGreaterThanOrEqual(BREATH_LOW)
      expect(share).toBeLessThanOrEqual(1)
    }
  })

  it.each([
    ['no number', Number.NaN],
    ['without end', Number.POSITIVE_INFINITY],
    ['without end under nought', Number.NEGATIVE_INFINITY],
    ['under nought', -1500],
    ['a text', 'soon' as unknown as number],
    ['nothing', undefined as unknown as number],
  ])('is 1 for a sum that is %s', (_, sum) => {
    expect(breathShare(sum)).toBe(1)
  })
})
