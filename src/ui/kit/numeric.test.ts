import { describe, expect, it } from 'vitest'
import { clamp, decimalsOf, formatNumber, parseNumber, roundTo, snapToStep } from './numeric'

describe('parseNumber', () => {
  it('reads plain numbers', () => {
    expect(parseNumber('160')).toBe(160)
    expect(parseNumber(' 12.5 ')).toBe(12.5)
    expect(parseNumber('-40')).toBe(-40)
    expect(parseNumber('.5')).toBe(0.5)
    expect(parseNumber('+7')).toBe(7)
  })

  it('accepts a decimal comma and a trailing unit', () => {
    expect(parseNumber('12,5')).toBe(12.5)
    expect(parseNumber('120px')).toBe(120)
    expect(parseNumber('45°')).toBe(45)
    expect(parseNumber('80 %')).toBe(80)
    expect(parseNumber('1.5×')).toBe(1.5)
  })

  it('ignores spaces, so grouped thousands work', () => {
    expect(parseNumber('1 920')).toBe(1920)
    expect(parseNumber(' 2 + 3 ')).toBe(5)
  })

  it('evaluates simple arithmetic with the usual precedence', () => {
    expect(parseNumber('160/2')).toBe(80)
    expect(parseNumber('80+12')).toBe(92)
    expect(parseNumber('160/2+5')).toBe(85)
    expect(parseNumber('2+3*4')).toBe(14)
    expect(parseNumber('(2+3)*4')).toBe(20)
    expect(parseNumber('10 - -2')).toBe(12)
    expect(parseNumber('-(4+4)')).toBe(-8)
  })

  it('returns null for anything that is not a number', () => {
    for (const bad of ['', '   ', 'abc', '12a3', '1..2', '5+', '*5', '(2+3', '2+3)', '1/0', 'px', '--', '0x10', '1e3']) {
      expect(parseNumber(bad), bad).toBeNull()
    }
  })
})

describe('step helpers', () => {
  it('counts the decimals of a step', () => {
    expect(decimalsOf(1)).toBe(0)
    expect(decimalsOf(10)).toBe(0)
    expect(decimalsOf(0.5)).toBe(1)
    expect(decimalsOf(0.05)).toBe(2)
    expect(decimalsOf(1e-7)).toBe(7)
  })

  it('rounds away floating-point noise', () => {
    expect(roundTo(0.1 + 0.2, 2)).toBe(0.3)
    expect(roundTo(12.345, 0)).toBe(12)
    expect(roundTo(12.345, 2)).toBe(12.35)
  })

  it('snaps to the step grid that starts at min, and clamps', () => {
    expect(snapToStep(0.37, 0, 1, 0.05)).toBe(0.35)
    expect(snapToStep(0.38, 0, 1, 0.05)).toBe(0.4)
    expect(snapToStep(163, 40, 400, 10)).toBe(160)
    expect(snapToStep(999, 40, 400, 10)).toBe(400)
    expect(snapToStep(-5, 40, 400, 10)).toBe(40)
    expect(snapToStep(1.13, 0.25, 4, 0.25)).toBe(1.25)
    // 0.05 * 3 is 0.15000000000000002 in binary floating point.
    expect(snapToStep(0.15, 0, 1, 0.05)).toBe(0.15)
    expect(snapToStep(7.3, 0, 10, 0)).toBe(7.3)
  })

  it('formats without trailing zeros', () => {
    expect(formatNumber(12, 2)).toBe('12')
    expect(formatNumber(12.5, 2)).toBe('12.5')
    expect(formatNumber(12.345, 2)).toBe('12.35')
    expect(formatNumber(0.30000000000000004, 2)).toBe('0.3')
    expect(formatNumber(160.6, 0)).toBe('161')
  })

  it('clamps', () => {
    expect(clamp(5, 0, 3)).toBe(3)
    expect(clamp(-5, 0, 3)).toBe(0)
    expect(clamp(2, 0, 3)).toBe(2)
  })
})
