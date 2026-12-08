import { describe, expect, it } from 'vitest'
import { hasTransparency, imageFootprint, lightRasterSize, MAX_IMAGE_SIDE, storedSize, vectorRasterSize } from './images'

describe('storedSize', () => {
  it('leaves pictures that are small enough as they are', () => {
    expect(storedSize({ width: 800, height: 600 })).toEqual({ width: 800, height: 600 })
    expect(storedSize({ width: MAX_IMAGE_SIDE, height: 10 })).toEqual({ width: MAX_IMAGE_SIDE, height: 10 })
  })

  it('scales big pictures down to 1600 on their longest side, keeping their shape', () => {
    expect(storedSize({ width: 4000, height: 3000 })).toEqual({ width: 1600, height: 1200 })
    expect(storedSize({ width: 1000, height: 4000 })).toEqual({ width: 400, height: 1600 })
  })

  it('never rounds a side down to nothing', () => {
    expect(storedSize({ width: 10000, height: 1 })).toEqual({ width: 1600, height: 1 })
  })
})

describe('imageFootprint', () => {
  it('keeps the proportions and fits within 320', () => {
    expect(imageFootprint({ width: 1600, height: 800 })).toEqual({ width: 320, depth: 160 })
    expect(imageFootprint({ width: 600, height: 1200 })).toEqual({ width: 160, depth: 320 })
  })

  it('uses the picture size itself for medium pictures', () => {
    expect(imageFootprint({ width: 200, height: 150 })).toEqual({ width: 200, depth: 150 })
  })

  it('keeps an icon its own size, a unit a pixel', () => {
    expect(imageFootprint({ width: 64, height: 64 })).toEqual({ width: 64, depth: 64 })
    expect(imageFootprint({ width: 256, height: 128 })).toEqual({ width: 256, depth: 128 })
  })

  it('enlarges a picture under 48 pixels, so that it does not land as a speck', () => {
    expect(imageFootprint({ width: 16, height: 16 })).toEqual({ width: 48, depth: 48 })
    expect(imageFootprint({ width: 24, height: 12 })).toEqual({ width: 48, depth: 24 })
  })
})

describe('lightRasterSize', () => {
  it('is twice the footprint of the picture’s shape: 640 px at the most, and never the 1,024 px of a crisp vector', () => {
    expect(lightRasterSize({ width: 200, height: 120 })).toEqual({ width: 400, height: 240 })
    expect(lightRasterSize({ width: 24, height: 24 })).toEqual({ width: 96, height: 96 })
    expect(lightRasterSize({ width: 2000, height: 500 })).toEqual({ width: 640, height: 160 })
  })
})

describe('vectorRasterSize', () => {
  it('enlarges small vector pictures and leaves large ones', () => {
    expect(vectorRasterSize({ width: 24, height: 24 })).toEqual({ width: 1024, height: 1024 })
    expect(vectorRasterSize({ width: 512, height: 256 })).toEqual({ width: 1024, height: 512 })
    expect(vectorRasterSize({ width: 2000, height: 500 })).toEqual({ width: 2000, height: 500 })
  })
})

describe('hasTransparency', () => {
  it('finds a pixel that is not fully opaque', () => {
    expect(hasTransparency(new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 255]))).toBe(false)
    expect(hasTransparency(new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 254]))).toBe(true)
    expect(hasTransparency(new Uint8ClampedArray([]))).toBe(false)
  })
})
