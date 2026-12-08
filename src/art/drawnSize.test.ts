import { describe, expect, it } from 'vitest'
import { drawnSize, MOST_PIXELS, MOST_SIDE, tooManyPixels } from './drawnSize'

describe('the size at which a picture is drawn', () => {
  it.each([
    ['a small picture', 300, 150],
    ['a picture of the longest side on both sides', MOST_SIDE, MOST_SIDE],
    ['a picture without a size', 0, 0],
  ])('is its own for %s', (_, width, height) => {
    expect(drawnSize(width, height)).toEqual({ width, height })
  })

  it.each([
    ['a square that says 20,000 by 20,000', 20_000, 20_000, 4096, 4096],
    ['a wide picture that says 27,000 by 9,000', 27_000, 9_000, 4096, 1365],
    ['a tall picture that says 9,000 by 27,000', 9_000, 27_000, 1365, 4096],
    ['a picture one pixel past the longest side', 4097, 4096, 4096, 4095],
    ['a line of 10 by 100,000, which keeps one pixel of its width', 10, 100_000, 1, 4096],
  ])('is within 4,096 pixels a side, its sides in proportion, for %s', (_, width, height, drawnWidth, drawnHeight) => {
    expect(drawnSize(width, height)).toEqual({ width: drawnWidth, height: drawnHeight })
  })

  it.each([
    ['a width that is no number', Number.NaN, 100],
    ['a height that is no number', 100, Number.NaN],
    ['a side without an end', Infinity, 100],
    ['two sides without an end', Infinity, Infinity],
    ['a side without an end below nothing', 100, -Infinity],
  ])('is nothing for %s', (_, width, height) => {
    expect(drawnSize(width, height)).toEqual({ width: 0, height: 0 })
  })
})

describe('the pixels of a photo that is drawn', () => {
  it.each([
    ['10,000 by 10,000', 10_000, 10_000],
    ['12,000 by 10,000: the most', 12_000, 10_000],
    ['a photo without a size', 0, 0],
  ])('are not too many at %s', (_, width, height) => {
    expect(tooManyPixels({ width, height })).toBe(false)
  })

  it.each([
    ['12,000 by 10,001: one row more than the most', 12_000, 10_001],
    ['12,000 by 12,000', 12_000, 12_000],
    ['a panorama of 16,000 by 8,000', 16_000, 8_000],
    ['a line of 1 by 120,000,001', 1, MOST_PIXELS + 1],
    ['a side that is no number: its pixels cannot be counted', Number.NaN, 1],
    ['a side without an end', Infinity, 1],
  ])('are too many at %s', (_, width, height) => {
    expect(tooManyPixels({ width, height })).toBe(true)
  })
})
