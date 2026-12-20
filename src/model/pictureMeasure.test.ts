import { describe, expect, it, vi } from 'vitest'
import { pictureOf } from './explanationRead'
import { measureOf } from './pictureMeasure'
import { JPEG, PNG } from './testing/pictures'

/** A picture of a kind with these bytes, as a drawing holds it. */
const picture = (kind: string, bytes: readonly number[]): string => `data:image/${kind};base64,${btoa(String.fromCharCode(...bytes))}`
const letters = (text: string): number[] => [...text].map((one) => one.charCodeAt(0))
/** A whole number as two bytes, the most significant first, and the other way round. */
const two = (value: number): number[] => [value >> 8, value & 255]
const twoBack = (value: number): number[] => two(value).reverse()

const SIGNATURE = [0x89, ...letters('PNG'), 0x0d, 0x0a, 0x1a, 0x0a]
const png = (width: number, height: number): string => picture('png', [...SIGNATURE, 0, 0, 0, 13, ...letters('IHDR'), 0, 0, ...two(width), 0, 0, ...two(height), 8, 6, 0, 0, 0, 0])

/** A segment of a JPEG: its marker, its length (the two bytes of the length among it) and what it holds. */
const segment = (marker: number, holds: readonly number[]): number[] => [0xff, marker, ...two(holds.length + 2), ...holds]
const frame = (marker: number, width: number, height: number): number[] => segment(marker, [8, ...two(height), ...two(width), 3])
const JFIF = segment(0xe0, [...letters('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0])
const jpeg = (...segments: number[][]): string => picture('jpeg', [0xff, 0xd8, ...segments.flat()])

const webp = (form: string, holds: readonly number[]): string => picture('webp', [...letters('RIFF'), 0, 0, 0, 0, ...letters('WEBP'), ...letters(form), 0, 0, 0, 0, ...holds])

describe('the measure a picture says of itself', () => {
  it('is read off a PNG’s header chunk', () => {
    expect(measureOf(PNG)).toEqual({ width: 1, height: 1 })
    expect(measureOf(png(400, 300))).toEqual({ width: 400, height: 300 })
    expect(measureOf(png(1600, 1200))).toEqual({ width: 1600, height: 1200 })
  })

  it('is read off the frame that a browser reads where a fill byte stands before a marker, not off one that a comment holds', () => {
    // A reader that took the fill byte for a marker would read a length out of the marker behind it and land in the comment.
    const lands = 2 + 2 + ((0xe0 << 8) | JFIF[2])
    const words = new Array<number>(60_000).fill(0x20)
    words.splice(lands - (2 + 1 + JFIF.length + 4), 9, 0xff, 0xc0, 0, 17, 8, ...two(50), ...two(90))
    expect(measureOf(jpeg([0xff], JFIF, segment(0xfe, words), frame(0xc0, 4000, 3000)))).toEqual({ width: 4000, height: 3000 })
    expect(measureOf(jpeg([0xff, 0xff, 0xff], JFIF, [0xff, 0xd0], [0xff, 0x01], frame(0xc0, 640, 360)))).toEqual({ width: 640, height: 360 })
  })

  it('says none where a marker stands that no picture’s head has, or a length that is none', () => {
    expect(measureOf(jpeg(JFIF, segment(0x02, [1, 2]), frame(0xc0, 640, 360)))).toBeNull()
    expect(measureOf(jpeg(JFIF, [0xff, 0xfe, 0, 1], frame(0xc0, 640, 360)))).toBeNull()
  })

  it('is read off a JPEG’s frame header, after whatever segments stand before it', () => {
    expect(measureOf(jpeg(JFIF, frame(0xc0, 640, 360)))).toEqual({ width: 640, height: 360 })
    // A camera's notes of thousands of bytes, two tables, then a progressive frame.
    const notes = segment(0xe1, Array.from({ length: 5000 }, (_, i) => i % 251))
    expect(measureOf(jpeg(JFIF, notes, segment(0xdb, [0, 1, 2]), segment(0xc4, [0, 1]), frame(0xc2, 1600, 1200)))).toEqual({ width: 1600, height: 1200 })
  })

  it('is read off a GIF’s first bytes', () => {
    expect(measureOf(picture('gif', [...letters('GIF89a'), ...twoBack(300), ...twoBack(2400), 0, 0, 0]))).toEqual({ width: 300, height: 2400 })
  })

  it('is read off each of a WebP’s three forms', () => {
    expect(measureOf(webp('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, ...twoBack(400), ...twoBack(300)]))).toEqual({ width: 400, height: 300 })
    // One less than the measure, fourteen bits each from the least significant bit on: 399 and 299.
    const packed = 399 | (299 << 14)
    expect(measureOf(webp('VP8L', [0x2f, packed & 255, (packed >> 8) & 255, (packed >> 16) & 255, (packed >> 24) & 255]))).toEqual({ width: 400, height: 300 })
    expect(measureOf(webp('VP8X', [0, 0, 0, 0, ...twoBack(1599), 0, ...twoBack(1199), 0]))).toEqual({ width: 1600, height: 1200 })
  })

  it('is none where the first bytes say none, and never throws', () => {
    // A JPEG that ends before its frame (the tests' smallest), one whose scan begins before a frame, one that is no row of segments.
    expect(pictureOf(JPEG)).toBe(JPEG)
    expect(measureOf(JPEG)).toBeNull()
    expect(measureOf(jpeg(JFIF, segment(0xda, [0, 0])))).toBeNull()
    expect(measureOf(jpeg([1, 2, 3, 4]))).toBeNull()
    // A side of nothing, a PNG cut short, a WebP of a form of its own, words that are no base64, no picture at all.
    expect(measureOf(png(0, 300))).toBeNull()
    expect(measureOf(picture('png', SIGNATURE))).toBeNull()
    expect(measureOf(webp('VP9 ', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]))).toBeNull()
    expect(measureOf('data:image/png;base64,****************************************')).toBeNull()
    expect(measureOf('https://example.com/a.png')).toBeNull()
    expect(measureOf('')).toBeNull()
  })

  it('decodes the header alone, of a megabyte too', () => {
    const large = png(1600, 1600) + 'A'.repeat(1_400_000)
    const decoded = vi.spyOn(globalThis, 'atob')
    expect(measureOf(large)).toEqual({ width: 1600, height: 1600 })
    // Eight bytes of the measure, each out of its own four characters.
    expect(decoded.mock.calls.length).toBe(8)
    expect(decoded.mock.calls.every(([text]) => text.length === 4)).toBe(true)
    decoded.mockRestore()
  })
})
