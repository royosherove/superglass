import { describe, expect, it } from 'vitest'
import { largestOf, linearScale, roundAbove } from './scale'

const MINUTE = 60
const HOUR = 3600
const DAY = 86_400

describe('roundAbove', () => {
  it('gives a whole count at or above the largest value', () => {
    expect(roundAbove(0.4, 'count')).toBe(1)
    expect(roundAbove(1, 'count')).toBe(1)
    expect(roundAbove(1.2, 'count')).toBe(2)
    expect(roundAbove(2.2, 'count')).toBe(3)
    expect(roundAbove(7, 'count')).toBe(8)
    expect(roundAbove(8.01, 'count')).toBe(10)
    expect(roundAbove(11, 'count')).toBe(15)
    expect(roundAbove(146, 'count')).toBe(150)
    expect(roundAbove(150, 'count')).toBe(150)
    expect(roundAbove(211, 'count')).toBe(250)
    expect(roundAbove(437, 'count')).toBe(500)
    expect(roundAbove(1_500_000, 'count')).toBe(1_500_000)
  })

  it('counts by default', () => {
    expect(roundAbove(146)).toBe(150)
  })

  it('gives a time that is round in its own unit', () => {
    expect(roundAbove(0.3, 'time')).toBe(0.5)
    expect(roundAbove(0.7, 'time')).toBe(1)
    expect(roundAbove(18, 'time')).toBe(20)
    expect(roundAbove(42, 'time')).toBe(45)
    expect(roundAbove(61, 'time')).toBe(2 * MINUTE)
    expect(roundAbove(17 * MINUTE, 'time')).toBe(20 * MINUTE)
    // Never "100 min": past three quarters of an hour comes the hour.
    expect(roundAbove(50 * MINUTE, 'time')).toBe(HOUR)
    expect(roundAbove(100 * MINUTE, 'time')).toBe(2 * HOUR)
    expect(roundAbove(7 * HOUR, 'time')).toBe(8 * HOUR)
    expect(roundAbove(19 * HOUR, 'time')).toBe(DAY)
    expect(roundAbove(32 * HOUR, 'time')).toBe(2 * DAY)
    expect(roundAbove(2.4 * DAY, 'time')).toBe(3 * DAY)
    expect(roundAbove(11 * DAY, 'time')).toBe(14 * DAY)
    expect(roundAbove(29 * DAY, 'time')).toBe(30 * DAY)
    expect(roundAbove(300 * DAY, 'time')).toBe(300 * DAY)
  })

  it('gives a sum that is round, down to a cent', () => {
    expect(roundAbove(0.004, 'money')).toBe(0.01)
    expect(roundAbove(0.012, 'money')).toBe(0.015)
    expect(roundAbove(0.3, 'money')).toBe(0.3)
    expect(roundAbove(1.2, 'money')).toBe(1.5)
    expect(roundAbove(6.5, 'money')).toBe(8)
    expect(roundAbove(825, 'money')).toBe(1000)
  })

  it('has an end where there is nothing to show', () => {
    expect(roundAbove(0, 'count')).toBe(1)
    expect(roundAbove(0, 'time')).toBe(MINUTE)
    expect(roundAbove(0, 'money')).toBe(1)
    expect(roundAbove(Number.NaN, 'count')).toBe(1)
    expect(roundAbove(-3, 'money')).toBe(1)
    expect(roundAbove(Number.POSITIVE_INFINITY, 'time')).toBe(MINUTE)
  })

  it('never puts the largest value in the lower half of its chart', () => {
    for (const unit of ['count', 'money'] as const) {
      for (let value = 1; value < 5000; value = value * 1.07 + 0.01) {
        const top = roundAbove(value, unit)
        expect(top).toBeGreaterThanOrEqual(value)
        expect(value / top).toBeGreaterThan(0.5)
      }
    }
    for (let value = DAY; value < 400 * DAY; value *= 1.07) {
      const top = roundAbove(value, 'time')
      expect(top).toBeGreaterThanOrEqual(value)
      expect(value / top).toBeGreaterThan(0.5)
    }
  })
})

describe('largestOf', () => {
  it('is the largest number of every list, and 0 when there is none above it', () => {
    expect(largestOf([[1, 5, 2], undefined, [4, 9], []])).toBe(9)
    expect(largestOf([])).toBe(0)
    expect(largestOf([[-2, -1]])).toBe(0)
  })

  it('passes over what is no number', () => {
    expect(largestOf([[3, Number.NaN, Number.POSITIVE_INFINITY, 7]])).toBe(7)
  })
})

describe('linearScale', () => {
  it('runs from zero to the round number at or above the largest value', () => {
    const scale = linearScale(146, 'count')
    expect(scale.top).toBe(150)
    expect(scale.share(0)).toBe(0)
    expect(scale.share(75)).toBe(0.5)
    expect(scale.share(150)).toBe(1)
  })

  it('keeps every value on the axis', () => {
    const scale = linearScale(10, 'count')
    expect(scale.share(-4)).toBe(0)
    expect(scale.share(25)).toBe(1)
    expect(scale.share(Number.NaN)).toBe(0)
  })

  it('still has an axis when every value is zero', () => {
    const scale = linearScale(0, 'money')
    expect(scale.top).toBe(1)
    expect(scale.share(0)).toBe(0)
  })
})
