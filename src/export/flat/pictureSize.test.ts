import { describe, expect, it } from 'vitest'
import { topFaceInset } from '../../geometry/shapes3d'
import { itByTheClock } from '../../testing/time'
import { containPicture, PICTURE_MARGIN, pictureRoom, pictureSize, slabInset } from './pictureSize'

function dataUrl(type: string, bytes: number[]): string {
  return `data:${type};base64,${Buffer.from(bytes).toString('base64')}`
}

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0))
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const be16 = (n: number) => [(n >>> 8) & 255, n & 255]
const le16 = (n: number) => [n & 255, (n >>> 8) & 255]
const le24 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255]

function png(width: number, height: number): string {
  return dataUrl('image/png', [0x89, ...ascii('PNG'), 0x0d, 0x0a, 0x1a, 0x0a, ...be32(13), ...ascii('IHDR'), ...be32(width), ...be32(height), 8, 6, 0, 0, 0])
}

/** A JPEG with `filler` bytes of other segments before the one that carries its size. */
function jpeg(width: number, height: number, filler = 14): string {
  const app0 = [0xff, 0xe0, ...be16(filler + 2), ...Array.from({ length: filler }, () => 0x4a)]
  const tables = [0xff, 0xdb, ...be16(67), ...Array.from({ length: 65 }, () => 1)]
  const frame = [0xff, 0xc2, ...be16(17), 8, ...be16(height), ...be16(width), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]
  return dataUrl('image/jpeg', [0xff, 0xd8, ...app0, ...tables, 0xff, ...frame, 0xff, 0xda, 0, 2])
}

describe('the size of a picture, read from its data URL', () => {
  it('reads PNG, JPEG, GIF, BMP and the three kinds of WebP', () => {
    expect(pictureSize(png(600, 200))).toEqual({ width: 600, height: 200 })
    expect(pictureSize(png(70000, 3))).toEqual({ width: 70000, height: 3 })
    expect(pictureSize(jpeg(640, 480))).toEqual({ width: 640, height: 480 })
    // the size of a photo can come after tens of thousands of bytes of notes from the camera
    expect(pictureSize(jpeg(4032, 3024, 65000))).toEqual({ width: 4032, height: 3024 })
    expect(pictureSize(dataUrl('image/gif', [...ascii('GIF89a'), ...le16(320), ...le16(100), 0, 0, 0]))).toEqual({ width: 320, height: 100 })
    const bmp = [...ascii('BM'), ...Array.from({ length: 16 }, () => 0), ...le16(300), 0, 0, ...le16(65536 - 150), 255, 255]
    expect(pictureSize(dataUrl('image/bmp', bmp))).toEqual({ width: 300, height: 150 })
    const riff = (kind: string, rest: number[]) => dataUrl('image/webp', [...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP'), ...ascii(kind), 0, 0, 0, 0, ...rest])
    expect(pictureSize(riff('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, ...le16(400), ...le16(300)]))).toEqual({ width: 400, height: 300 })
    expect(pictureSize(riff('VP8X', [0, 0, 0, 0, ...le24(1199), ...le24(629)]))).toEqual({ width: 1200, height: 630 })
    // lossless: 14 bits of width less one, then 14 bits of height less one (here 1 by 1, the smallest there is)
    expect(pictureSize('data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==')).toEqual({ width: 1, height: 1 })
    expect(pictureSize(riff('VP8L', [0x2f, 0x1f, 0xc3, 0x63, 0x00, 0, 0, 0, 0, 0]))).toEqual({ width: 800, height: 400 })
  })

  it('goes by what the data is, not by what it is called', () => {
    expect(pictureSize(png(64, 32).replace('image/png', 'image/jpeg'))).toEqual({ width: 64, height: 32 })
    expect(pictureSize(png(64, 32).replace('image/png', 'IMAGE/PNG;charset=x'))).toEqual({ width: 64, height: 32 })
  })

  it('reads a vector picture from its size, or else from its view box', () => {
    const svg = (open: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<?xml version="1.0"?><!-- a note --><svg xmlns="http://www.w3.org/2000/svg" ${open}><rect width="1" height="1"/></svg>`)}`
    expect(pictureSize(svg('width="300" height="120"'))).toEqual({ width: 300, height: 120 })
    expect(pictureSize(svg("width='48px' height='24px' viewBox='0 0 1 1'"))).toEqual({ width: 48, height: 24 })
    expect(pictureSize(svg('viewBox="0 0 640 160"'))).toEqual({ width: 640, height: 160 })
    expect(pictureSize(svg('width="100%" height="100%" viewBox="0,0,30,10"'))).toEqual({ width: 30, height: 10 })
    expect(pictureSize(svg(''))).toBeNull()
    const inBase64 = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 30"/>').toString('base64')}`
    expect(pictureSize(inBase64)).toEqual({ width: 90, height: 30 })
    // an opening tag that comes after a long preamble is still found
    const late = `data:image/svg+xml;base64,${Buffer.from(`<!--${'x'.repeat(20000)}--><svg width="10" height="40"/>`).toString('base64')}`
    expect(pictureSize(late)).toEqual({ width: 10, height: 40 })
  })

  it('says so when the size cannot be read', () => {
    for (const bad of [
      'data:image/png;base64,AAAA',
      'data:image/png;base64,',
      'data:image/png;base64,!!!not base64!!!',
      'data:image/png,plain',
      'data:image/jpeg;base64,/9j/',
      'https://example.com/a.png',
      '',
      null,
      undefined,
      42,
      png(0, 10),
      dataUrl('image/jpeg', [0xff, 0xd8, 0xff, 0xda, 0, 2]),
      dataUrl('image/jpeg', [0xff, 0xd8, 0xff, 0xe0, 0, 0]),
    ]) {
      expect(pictureSize(bad), String(bad)).toBeNull()
    }
  })
})

describe('the size of a vector picture whose text is long', () => {
  const svg = (text: string): string => `data:image/svg+xml;utf8,${encodeURIComponent(text)}`
  /** How long a text takes, in thousandths of a second. */
  const taken = (text: string): number => {
    const href = svg(text)
    const from = performance.now()
    pictureSize(href)
    return performance.now() - from
  }

  // Held in seconds, with much room: read more than once from each place, one of these texts takes minutes.
  itByTheClock.each([
    ['a width of 200,000 digits that ends in a letter', `<svg width="${'1'.repeat(200_000)}x" height="10">`],
    ['a width behind 200,000 blanks', `<svg width="${' '.repeat(200_000)}x" height="10">`],
    ['a width before 200,000 blanks', `<svg width="10${' '.repeat(200_000)}x" height="10">`],
    ['50,000 tags that do not end', '<svg '.repeat(50_000)],
  ])('is read in one go: %s', (_, text) => {
    expect(taken(text)).toBeLessThan(2_000)
  })

  it.each([['12', 12], ['12.5', 12.5], ['.5', 0.5], [' 7px ', 7]])('takes the number %s', (written, width) => {
    expect(pictureSize(svg(`<svg width="${written}" height="4"/>`))).toEqual({ width, height: 4 })
  })
})

describe('where a picture lies on its shape', () => {
  it('leaves the same edge of the slab free as the stage does', () => {
    for (const [width, depth, height] of [
      [320, 160, 4],
      [160, 160, 4],
      [20, 14, 4],
      [3, 3, 4],
      [400, 300, 28],
      [200, 100, 1],
      [64, 64, 0],
    ]) {
      const inset = topFaceInset({ width, depth, height })
      expect(slabInset(width, depth, height), `${width}x${depth}x${height}`).toBe(inset)
      const room = pictureRoom(width, depth, height)
      expect(room.maxX - room.minX).toBeCloseTo(Math.max(1, width - 2 * (inset + PICTURE_MARGIN)), 9)
      expect(room.maxY - room.minY).toBeCloseTo(Math.max(1, depth - 2 * (inset + PICTURE_MARGIN)), 9)
      expect([room.minX + room.maxX, room.minY + room.maxY]).toEqual([0, 0])
    }
  })

  it('shows the whole picture at its own proportions, centred', () => {
    const room = { minX: -100, minY: -50, maxX: 100, maxY: 50 }
    // as wide as the room, as deep as the room, and a room of the picture's own proportions
    expect(containPicture(room, { width: 400, height: 100 })).toEqual({ minX: -100, minY: -25, maxX: 100, maxY: 25 })
    expect(containPicture(room, { width: 50, height: 100 })).toEqual({ minX: -25, minY: -50, maxX: 25, maxY: 50 })
    expect(containPicture(room, { width: 600, height: 300 })).toEqual(room)
    expect(containPicture({ minX: 0, minY: 10, maxX: 40, maxY: 30 }, { width: 1, height: 1 })).toEqual({ minX: 10, minY: 10, maxX: 30, maxY: 30 })
    // a picture whose size is not known gets the room: what draws it fits it
    expect(containPicture(room, null)).toBe(room)
  })
})
