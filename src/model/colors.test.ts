import { describe, expect, it } from 'vitest'
import { contrast } from './colors'

describe('contrast', () => {
  it('is 21 for black on white', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 10)
  })

  it('is 1 for a colour against itself', () => {
    expect(contrast('#5877b0', '#5877b0')).toBe(1)
  })

  it('is the same whichever colour is named first', () => {
    expect(contrast('#0f2440', '#9bacca')).toBe(contrast('#9bacca', '#0f2440'))
  })

  it('gives the WCAG ratio: the grey #767676 is the darkest that is 4.5 to 1 on white', () => {
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2)
    expect(contrast('#777777', '#ffffff')).toBeLessThan(4.5)
  })
})
