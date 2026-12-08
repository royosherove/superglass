import { describe, expect, it } from 'vitest'
import { PACE, pastTheEye, secondsThatDo } from './pace'

describe('the pace the eye follows', () => {
  it('is passed by a picture that moves over a third of its width a second, or by a sight that turns over 30 degrees a second', () => {
    expect(pastTheEye({ widths: PACE.widths, degrees: PACE.degrees })).toBe(false)
    expect(pastTheEye({ widths: 0.34, degrees: 0 })).toBe(true)
    expect(pastTheEye({ widths: 0, degrees: 31 })).toBe(true)
  })

  it('says how long would do: the same change over a longer time is as much slower', () => {
    expect(secondsThatDo(2, { widths: 2 / 3, degrees: 0 })).toBeCloseTo(4, 9)
    expect(secondsThatDo(0.2, { widths: 0.1, degrees: 300 })).toBeCloseTo(2, 9)
  })
})
