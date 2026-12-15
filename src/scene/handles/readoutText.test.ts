import { describe, expect, it } from 'vitest'
import { angleText, heightText, liftText, loopWidthText, sizeText } from './readoutText'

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

  it('the width of a loop is a whole number, with what a drag met or what the square does', () => {
    expect(loopWidthText(72, 'dragged')).toBe('Width 72')
    expect(loopWidthText(48.98, 'dragged')).toBe('Width 49')
    expect(loopWidthText(24, 'thinnest')).toBe('Width 24, the thinnest')
    expect(loopWidthText(464, 'circle')).toBe('Width 464, a circle')
    expect(loopWidthText(269.12, 'plain')).toBe('Width 269, the plain width')
    expect(loopWidthText(154.02, 'neighbour')).toBe('Width 154, held by another loop')
    expect(loopWidthText(96, 'atRest')).toBe('Width 96. Drag in for thinner, out for rounder.')
    expect(loopWidthText(96, 'atRestShaped')).toBe('Width 96. Drag in for thinner, out for rounder. Double-click for the plain width.')
  })
})
