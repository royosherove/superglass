import { describe, expect, it } from 'vitest'
import { linesMounted, MOUNTED_MOST } from './linesMounted'

describe('the lines of a long sheet that are mounted', () => {
  it('are all of a sheet of 40 lines, and 40 of a sheet of 2,001 wherever it is scrolled to', () => {
    expect(linesMounted(MOUNTED_MOST, 0)).toEqual({ from: 0, to: MOUNTED_MOST })
    for (const top of [0, 1, 37.5, 1000, 2000, 2500]) {
      const { from, to } = linesMounted(2001, top)
      expect(to - from, String(top)).toBe(MOUNTED_MOST)
      expect(from, String(top)).toBeGreaterThanOrEqual(0)
      expect(to, String(top)).toBeLessThanOrEqual(2001)
    }
  })

  it('hold the first line in sight, with lines above it for a small scroll back', () => {
    expect(linesMounted(2001, 0)).toEqual({ from: 0, to: 40 })
    expect(linesMounted(2001, 500)).toEqual({ from: 490, to: 530 })
    expect(linesMounted(2001, 2000)).toEqual({ from: 1961, to: 2001 })
  })
})
