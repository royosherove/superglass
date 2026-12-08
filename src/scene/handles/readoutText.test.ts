import { describe, expect, it } from 'vitest'
import { angleText, heightText, liftText, sizeText } from './readoutText'

describe('handle readouts', () => {
  it('show whole numbers plainly and others to one decimal', () => {
    expect(sizeText(160, 80)).toBe('160 × 80')
    expect(sizeText(163.26, 80.04)).toBe('163.3 × 80')
    expect(angleText(45)).toBe('45°')
    expect(angleText(0)).toBe('0°')
    expect(heightText(28)).toBe('Height 28')
    expect(heightText(42.34)).toBe('Height 42.3')
    expect(liftText(0)).toBe('Lift 0')
    expect(liftText(12.5)).toBe('Lift 12.5')
  })
})
