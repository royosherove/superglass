import { describe, expect, it } from 'vitest'
import { BARE, lightOf, shadeOf } from './colour'
import { packedColour } from './stored'

describe('light, and the shades a screen shows', () => {
  it.each([
    [0, 0],
    [0.2158605, 128],
    [0.5, 188],
    [1, 255],
  ])('light %d is shade %d', (light, shade) => {
    expect(shadeOf(light)).toBe(shade)
  })

  it('every shade comes back from its own light', () => {
    const back = Array.from({ length: 256 }, (_, shade) => shadeOf(lightOf(shade)))
    expect(back).toEqual(Array.from({ length: 256 }, (_, shade) => shade))
  })

  it.each([
    [-1, 0],
    [Number.NEGATIVE_INFINITY, 0],
    [Number.NaN, 0],
    [2, 255],
    [Number.POSITIVE_INFINITY, 255],
  ])('light %d, which is no amount of light, is held to shade %d', (light, shade) => {
    expect(shadeOf(light)).toBe(shade)
  })

  it('a triangle that a painted file leaves bare is a neutral grey', () => {
    expect(BARE).toBe(packedColour(128, 128, 128))
  })
})
