import { inflateSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseArtwork } from '../../art'
import type { Artwork } from '../../art'
import { artworkPngUrl, encodePng, rasteriseArtwork } from './artRaster'
import type { RasterImage } from './artRaster'
import { dataUrlBytes } from './fonts'
import { ROBOT_ART } from './testDiagrams'

function art(text: string): Artwork {
  const { artwork } = parseArtwork(text)
  if (!artwork) throw new Error('Not artwork')
  return artwork
}

const svg = (body: string, box = '0 0 40 40') => art(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${body}</svg>`)

/** The colour of a pixel as `#rrggbb` and its alpha, 0..255. */
function pixel(image: RasterImage, x: number, y: number): { color: string; alpha: number } {
  const i = (y * image.width + x) * 4
  const hex = (v: number) => v.toString(16).padStart(2, '0')
  return { color: `#${hex(image.data[i])}${hex(image.data[i + 1])}${hex(image.data[i + 2])}`, alpha: image.data[i + 3] }
}

const ROBOT = art(ROBOT_ART)

describe('rasteriseArtwork', () => {
  it('draws the artwork at the size asked for, on a transparent ground', () => {
    const image = rasteriseArtwork(ROBOT, undefined, 96)
    expect([image.width, image.height]).toEqual([96, 96])
    expect(image.data).toHaveLength(96 * 96 * 4)
    expect(pixel(image, 2, 2).alpha).toBe(0)
    expect(pixel(image, 93, 93).alpha).toBe(0)
    // the body, the face plate on it, the antenna and its ball, the mouth
    expect(pixel(image, 48, 38)).toEqual({ color: '#2fc55e', alpha: 255 })
    expect(pixel(image, 48, 49)).toEqual({ color: '#f5f7fb', alpha: 255 })
    expect(pixel(image, 48, 24)).toEqual({ color: '#12331f', alpha: 255 })
    expect(pixel(image, 48, 12)).toEqual({ color: '#ffd23f', alpha: 255 })
    expect(pixel(image, 48, 74)).toEqual({ color: '#12331f', alpha: 255 })
    // the outline of the body, half inside the path and half outside it
    expect(pixel(image, 48, 84)).toEqual({ color: '#12331f', alpha: 255 })

    const large = rasteriseArtwork(ROBOT, undefined, 512)
    expect([large.width, large.height]).toEqual([512, 512])
    expect(pixel(large, 256, 200)).toEqual({ color: '#2fc55e', alpha: 255 })
    const wide = rasteriseArtwork(svg('<rect x="0" y="0" width="120" height="96" fill="#336699"/>', '0 0 120 96'), undefined, 240)
    expect([wide.width, wide.height]).toEqual([240, 192])
    expect(pixel(wide, 239, 191)).toEqual({ color: '#336699', alpha: 255 })
  })

  it('cuts the holes of an even-odd outline, and fills them under the non-zero rule', () => {
    // the face plate's eyes are holes: the body shows through them
    const image = rasteriseArtwork(ROBOT, undefined, 96)
    expect(pixel(image, 37, 56).color).toBe('#2fc55e')
    expect(pixel(image, 59, 56).color).toBe('#2fc55e')

    const nested = 'M4 4 H36 V36 H4 Z M14 14 H26 V26 H14 Z'
    const evenOdd = rasteriseArtwork(svg(`<path d="${nested}" fill="#aa0000" fill-rule="evenodd"/>`), undefined, 40)
    expect(pixel(evenOdd, 20, 20).alpha).toBe(0)
    expect(pixel(evenOdd, 8, 8)).toEqual({ color: '#aa0000', alpha: 255 })
    const nonZero = rasteriseArtwork(svg(`<path d="${nested}" fill="#aa0000"/>`), undefined, 40)
    expect(pixel(nonZero, 20, 20)).toEqual({ color: '#aa0000', alpha: 255 })
    // the inner square drawn the other way round is a hole under either rule
    const counter = rasteriseArtwork(svg('<path d="M4 4 H36 V36 H4 Z M14 14 V26 H26 V14 Z" fill="#aa0000"/>'), undefined, 40)
    expect(pixel(counter, 20, 20).alpha).toBe(0)
  })

  it('paints the body elements in the colour of the shape and leaves the rest alone', () => {
    const red = rasteriseArtwork(ROBOT, '#e5484d', 96)
    expect(pixel(red, 48, 38).color).toBe('#e5484d')
    expect(pixel(red, 37, 56).color).toBe('#e5484d')
    expect(pixel(red, 48, 49).color).toBe('#f5f7fb')
    expect(pixel(red, 48, 12).color).toBe('#ffd23f')
  })

  it('smooths edges by how much of a pixel is covered', () => {
    const image = rasteriseArtwork(svg('<rect x="10.5" y="10.25" width="20" height="20" fill="#000000"/>'), undefined, 40)
    expect(pixel(image, 15, 15).alpha).toBe(255)
    expect(pixel(image, 9, 15).alpha).toBe(0)
    expect(pixel(image, 10, 15).alpha).toBe(128)
    // down the page coverage is sampled on four rows: three of them are inside
    expect(pixel(image, 15, 10).alpha).toBe(191)
    const disc = rasteriseArtwork(svg('<circle cx="20" cy="20" r="10" fill="#000000"/>'), undefined, 40)
    let covered = 0
    for (let i = 3; i < disc.data.length; i += 4) covered += disc.data[i] / 255
    expect(covered / (Math.PI * 100)).toBeGreaterThan(0.98)
    expect(covered / (Math.PI * 100)).toBeLessThan(1.01)
  })

  it('lays elements over each other at their own opacity', () => {
    const image = rasteriseArtwork(
      svg('<rect x="0" y="0" width="40" height="40" fill="#ffffff"/><rect x="10" y="10" width="20" height="20" fill="#000000" opacity="0.5"/><circle cx="35" cy="35" r="4" fill="#ff0000" opacity="0.5"/>'),
      undefined,
      40,
    )
    expect(pixel(image, 2, 2)).toEqual({ color: '#ffffff', alpha: 255 })
    expect(pixel(image, 20, 20)).toEqual({ color: '#808080', alpha: 255 })
    const alone = rasteriseArtwork(svg('<rect x="10" y="10" width="20" height="20" fill="#0000ff" stroke="#ff0000" stroke-width="4" opacity="0.5"/>'), undefined, 40)
    // the element is faded as one thing: its line hides the fill under it rather than tinting it
    expect(pixel(alone, 20, 20)).toEqual({ color: '#0000ff', alpha: 128 })
    expect(pixel(alone, 11, 20)).toEqual({ color: '#ff0000', alpha: 128 })
    expect(pixel(alone, 9, 20)).toEqual({ color: '#ff0000', alpha: 128 })
  })

  it('strokes lines with their width, joins and caps', () => {
    const line = (cap: string) => rasteriseArtwork(svg(`<line x1="10" y1="20" x2="30" y2="20" stroke="#000000" stroke-width="8" stroke-linecap="${cap}"/>`), undefined, 40)
    for (const cap of ['butt', 'round', 'square']) {
      const image = line(cap)
      expect(pixel(image, 20, 20).alpha, cap).toBe(255)
      expect(pixel(image, 20, 17).alpha, cap).toBe(255)
      expect(pixel(image, 20, 23).alpha, cap).toBe(255)
      expect(pixel(image, 20, 15).alpha, cap).toBe(0)
      expect(pixel(image, 20, 24).alpha, cap).toBe(0)
    }
    // past the end of the line: nothing, a half disc, a half square
    expect(pixel(line('butt'), 31, 20).alpha).toBe(0)
    expect(pixel(line('round'), 32, 20).alpha).toBe(255)
    expect(pixel(line('round'), 33, 17).alpha).toBeLessThan(40)
    expect(pixel(line('square'), 33, 17).alpha).toBe(255)
    expect(pixel(line('square'), 34, 20).alpha).toBe(0)

    // a right-angle corner, seen at its outer tip
    const corner = (join: string) =>
      rasteriseArtwork(svg(`<polyline points="8,30 30,30 30,8" stroke="#000000" stroke-width="8" stroke-linejoin="${join}" stroke-linecap="butt" fill="none"/>`), undefined, 40)
    expect(pixel(corner('miter'), 33, 33).alpha).toBe(255)
    expect(pixel(corner('round'), 33, 33).alpha).toBeLessThan(100)
    expect(pixel(corner('bevel'), 33, 33).alpha).toBe(0)
    for (const join of ['miter', 'round', 'bevel']) {
      expect(pixel(corner(join), 31, 31).alpha, join).toBe(255)
      expect(pixel(corner(join), 20, 30).alpha, join).toBe(255)
      expect(pixel(corner(join), 30, 20).alpha, join).toBe(255)
      expect(pixel(corner(join), 20, 20).alpha, join).toBe(0)
    }
    // a closed outline has a join where it closes, too
    const closed = rasteriseArtwork(svg('<polygon points="10,10 30,10 30,30 10,30" fill="none" stroke="#000000" stroke-width="6" stroke-linejoin="miter"/>'), undefined, 40)
    expect(pixel(closed, 7, 7).alpha).toBe(255)
    expect(pixel(closed, 20, 20).alpha).toBe(0)
  })
})

describe('encodePng', () => {
  afterEach(() => vi.unstubAllGlobals())

  /** The chunks of a PNG file, after checking its signature. */
  function chunks(png: Uint8Array): Array<{ type: string; data: Uint8Array }> {
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
    const out: Array<{ type: string; data: Uint8Array }> = []
    for (let at = 8; at < png.length; ) {
      const length = view.getUint32(at)
      out.push({ type: String.fromCharCode(...png.subarray(at + 4, at + 8)), data: png.subarray(at + 8, at + 8 + length) })
      at += 12 + length
    }
    return out
  }

  function decoded(png: Uint8Array): { width: number; height: number; rows: Uint8Array } {
    const parts = chunks(png)
    expect(parts.map((p) => p.type)).toEqual(['IHDR', 'IDAT', 'IEND'])
    const header = new DataView(parts[0].data.buffer, parts[0].data.byteOffset, parts[0].data.byteLength)
    // 8 bits a channel, RGBA, no interlacing
    expect([...parts[0].data.subarray(8)]).toEqual([8, 6, 0, 0, 0])
    return { width: header.getUint32(0), height: header.getUint32(4), rows: new Uint8Array(inflateSync(parts[1].data)) }
  }

  const image = rasteriseArtwork(ROBOT, undefined, 64)

  it('writes a PNG that holds exactly the picture', async () => {
    const png = await encodePng(image)
    const { width, height, rows } = decoded(png)
    expect([width, height]).toEqual([64, 64])
    expect(rows).toHaveLength(64 * (64 * 4 + 1))
    for (let y = 0; y < 64; y++) {
      const row = rows.subarray(y * 257, (y + 1) * 257)
      expect(row[0]).toBe(0)
      expect([...row.subarray(1)]).toEqual([...image.data.subarray(y * 256, (y + 1) * 256)])
    }
    // flat colour packs well
    expect(png.length).toBeLessThan(image.data.length / 4)
  })

  it('still writes a valid file where there is nothing to compress with', async () => {
    vi.stubGlobal('CompressionStream', undefined)
    const png = await encodePng(image)
    const { width, height, rows } = decoded(png)
    expect([width, height]).toEqual([64, 64])
    expect([...rows.subarray(1, 257)]).toEqual([...image.data.subarray(0, 256)])
    expect(png.length).toBeGreaterThan(image.data.length)
    // more than one stored block: a picture larger than a block can hold
    const big = await encodePng(rasteriseArtwork(ROBOT, undefined, 200))
    expect(decoded(big).rows).toHaveLength(200 * (200 * 4 + 1))
  })

  it('hands the picture over as a data URL', async () => {
    const url = await artworkPngUrl(ROBOT, '#e5484d', 48)
    expect(url.startsWith('data:image/png;base64,')).toBe(true)
    const { width, height, rows } = decoded(dataUrlBytes(url))
    expect([width, height]).toEqual([48, 48])
    // the body, in the colour asked for (row 19, pixel 24)
    const at = 19 * (48 * 4 + 1) + 1 + 24 * 4
    expect([...rows.subarray(at, at + 4)]).toEqual([0xe5, 0x48, 0x4d, 0xff])
  })
})
