import { describe, expect, it } from 'vitest'
import { fitImage } from './imageSize'

describe('fitImage', () => {
  it('keeps the proportions and makes the longer side the requested length', () => {
    expect(fitImage(1920, 1080)).toEqual({ width: 240, depth: 135 })
    expect(fitImage(600, 1200)).toEqual({ width: 120, depth: 240 })
    expect(fitImage(64, 64, 100)).toEqual({ width: 100, depth: 100 })
  })

  it('never makes a side too small to grab', () => {
    expect(fitImage(4000, 100)).toEqual({ width: 240, depth: 30 })
  })

  it('refuses a picture without a size', () => {
    expect(fitImage(0, 100)).toBeNull()
    expect(fitImage(Number.NaN, 100)).toBeNull()
  })
})
