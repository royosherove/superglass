import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { av1Picture, av1Unit, avifHead, avifOf } from '../art/testing/madePhotos'
import { pictureFootprint, pictureSaid, pictureSize } from './pictureSize'

/** The first 24 bytes of a PNG of this size: its signature and the head of IHDR. */
function pngOf(width: number, height: number): Uint8Array {
  const head = new Uint8Array(24)
  head.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  const view = new DataView(head.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return head
}

/** The bytes of plain letters. */
const ascii = (text: string): number[] => [...text].map((letter) => letter.charCodeAt(0))

describe('pictureSize: a picture’s size from its own header', () => {
  it('reads a PNG’s width and height from its first chunk', () => {
    expect(pictureSize(pngOf(1024, 768))).toEqual({ width: 1024, height: 768 })
    expect(pictureSize(pngOf(70_000, 3))).toEqual({ width: 70_000, height: 3 })
  })

  it('reads a GIF’s screen, the low byte first', () => {
    expect(pictureSize(Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x2c, 0x01, 0xc8, 0x00]))).toEqual({ width: 300, height: 200 })
  })

  it('finds a JPEG’s frame after the segments before it, and reads the height, then the width', () => {
    const app0 = [0xff, 0xe0, 0x00, 0x06, 1, 2, 3, 4]
    const tables = [0xff, 0xc4, 0x00, 0x04, 9, 9]
    const frame = [0xff, 0xc2, 0x00, 0x11, 8, 0x02, 0x58, 0x03, 0x20, 3, 0, 0, 0]
    expect(pictureSize(Uint8Array.from([0xff, 0xd8, ...app0, ...tables, ...frame]))).toEqual({ width: 800, height: 600 })
  })

  it('finds a JPEG’s frame after a fill byte and after markers that stand alone, and none where the picture’s own data begins first', () => {
    const frame = [0xff, 0xc0, 0x00, 0x11, 8, 0x02, 0x58, 0x03, 0x20, 3, 0, 0, 0]
    expect(pictureSize(Uint8Array.from([0xff, 0xd8, 0xff, ...frame]))).toEqual({ width: 800, height: 600 })
    expect(pictureSize(Uint8Array.from([0xff, 0xd8, 0xff, 0x01, 0xff, 0xd0, ...frame]))).toEqual({ width: 800, height: 600 })
    expect(pictureSize(Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, ...frame]))).toBeNull()
  })

  it('reads a GIF’s first frame beside its screen: a frame that is larger makes the picture that large, as a browser draws it', () => {
    const gif = (screen: number[], ...after: number[][]): Uint8Array => Uint8Array.from([...ascii('GIF89a'), ...screen, ...after.flat()])
    // A frame of 23,000 x 23,000 px in a screen of 1 x 1.
    const frame = [0x2c, 0, 0, 0, 0, 0xd8, 0x59, 0xd8, 0x59, 0]
    expect(pictureSize(gif([1, 0, 1, 0, 0, 0, 0], frame))).toEqual({ width: 23_000, height: 23_000 })
    // The same after a table of two colours and a block of another kind: its label, its data in pieces, a piece of nought.
    expect(pictureSize(gif([1, 0, 1, 0, 0x80, 0, 0], [1, 2, 3, 4, 5, 6], [0x21, 0xf9, 4, 0, 0, 0, 0, 0], frame))).toEqual({ width: 23_000, height: 23_000 })
    // A frame within its screen leaves the screen's size.
    expect(pictureSize(gif([0x2c, 0x01, 0xc8, 0x00, 0, 0, 0], [0x2c, 0, 0, 0, 0, 10, 0, 10, 0, 0]))).toEqual({ width: 300, height: 200 })
  })

  it('reads a GIF’s first frame where it is laid: one off its screen’s corner makes the picture as large as the frame’s far corner', () => {
    // A frame of 1 x 1 px at left and top 22,999, in a screen of 1 x 1.
    const frame = [0x2c, 0xd7, 0x59, 0xd7, 0x59, 1, 0, 1, 0, 0]
    expect(pictureSize(Uint8Array.from([...ascii('GIF89a'), 1, 0, 1, 0, 0, 0, 0, ...frame]))).toEqual({ width: 23_000, height: 23_000 })
  })

  it('answers nothing for a GIF of more blocks before its first frame than are stepped over: a browser walks on to the frame, of whatever size', () => {
    // A frame of 6,000 x 6,000 px in a screen of 1 x 1, after blocks of another kind.
    const gif = (...before: number[][]): Uint8Array => Uint8Array.from([...ascii('GIF89a'), 1, 0, 1, 0, 0, 0, 0, ...before.flat(), 0x2c, 0, 0, 0, 0, 0x70, 0x17, 0x70, 0x17, 0])
    const empty = (count: number): number[][] => new Array<number[]>(count).fill([0x21, 0xfe, 0])
    expect(pictureSize(gif(...empty(3_999)))).toEqual({ width: 6_000, height: 6_000 })
    expect(pictureSize(gif(...empty(4_000)))).toBeNull()
    // Each piece of a block's data is a step: one block of 3,999 pieces is as many as are stepped over.
    const pieces = (count: number): number[] => [0x21, 0xfe, ...new Array<number[]>(count).fill([1, 0x41]).flat(), 0]
    expect(pictureSize(gif(pieces(3_998)))).toEqual({ width: 6_000, height: 6_000 })
    expect(pictureSize(gif(pieces(3_999)))).toBeNull()
  })

  it('reads an animated GIF of forty frames by its first: the blocks that say how it plays stand before it, and the walk ends there', () => {
    const plays = [0x21, 0xff, 11, ...ascii('NETSCAPE2.0'), 3, 1, 0, 0, 0]
    const frame = [0x21, 0xf9, 4, 0, 2, 0, 0, 0, 0x2c, 0, 0, 0, 0, 0xdc, 0x05, 0xdc, 0x05, 0, 2, 2, 0x4c, 0x01, 0]
    const gif = Uint8Array.from([...ascii('GIF89a'), 0xdc, 0x05, 0xdc, 0x05, 0x80, 0, 0, 200, 30, 30, 0, 0, 0, ...plays, ...new Array<number[]>(40).fill(frame).flat(), 0x3b])
    expect(pictureSize(gif)).toEqual({ width: 1_500, height: 1_500 })
  })

  it('answers nothing for a JPEG with a marker that no picture has before its frame: what stands behind it is not walked as a segment', () => {
    const frame = [0xff, 0xc0, 0x00, 0x11, 8, 0x02, 0x58, 0x03, 0x20, 3, 0, 0, 0]
    expect(pictureSize(Uint8Array.from([0xff, 0xd8, 0xff, 0x00, 0x00, 0x04, 1, 2, ...frame]))).toBeNull()
    expect(pictureSize(Uint8Array.from([0xff, 0xd8, 0xff, 0xbf, 0x00, 0x04, 1, 2, ...frame]))).toBeNull()
  })

  it('reads a WebP’s size from each of its three heads, and none from a head it does not know', () => {
    const webp = (kind: string, ...after: number[]): Uint8Array => Uint8Array.from([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP'), ...ascii(kind), 0, 0, 0, 0, ...after, ...new Array<number>(10).fill(0)])
    // Lossy: three bytes of its frame, its start code, then 14 bits of width and 14 of height.
    expect(pictureSize(webp('VP8 ', 0, 0, 0, 0x9d, 0x01, 0x2a, 0x20, 0x03, 0x58, 0x02))).toEqual({ width: 800, height: 600 })
    // Lossless: its mark, then 14 bits of width less one and 14 of height less one.
    expect(pictureSize(webp('VP8L', 0x2f, 0xfe, 0xbf, 0xff, 0x0f))).toEqual({ width: 16_383, height: 16_383 })
    // Extended: four bytes of what it holds, then 24 bits of width less one and 24 of height less one.
    expect(pictureSize(webp('VP8X', 0, 0, 0, 0, 0xfe, 0x3f, 0, 0xfe, 0x3f, 0))).toEqual({ width: 16_383, height: 16_383 })
    expect(pictureSize(webp('ALPH', 1, 2, 3, 4))).toBeNull()
  })

  it('reads a BMP’s width and height, the low bytes first', () => {
    expect(pictureSize(Uint8Array.from([...ascii('BM'), ...new Array<number>(16).fill(0), 0x20, 0x03, 0, 0, 0x58, 0x02, 0, 0]))).toEqual({ width: 800, height: 600 })
  })

  it('reads a BMP with the old header of 12 bytes: its width and its height are 16 bits each there', () => {
    // After the file's head of 14 bytes: the header's own length, then 640 and 480, one plane, 24 bits.
    expect(pictureSize(Uint8Array.from([...ascii('BM'), ...new Array<number>(12).fill(0), 12, 0, 0, 0, 0x80, 0x02, 0xe0, 0x01, 1, 0, 24, 0]))).toEqual({ width: 640, height: 480 })
  })

  it('reads the coded size of a file of boxes, as an AVIF is, from the box of its properties that says it: the largest where several say one', () => {
    expect(pictureSize(avifOf(640, 480))).toEqual({ width: 640, height: 480 })
    expect(pictureSize(avifOf(16_384, 16_384, { width: 64, height: 64 }))).toEqual({ width: 16_384, height: 16_384 })
    expect(pictureSize(avifOf(4096, 2048, undefined, [[512, 512], [8192, 16]]))).toEqual({ width: 4096, height: 2048 })
  })

  it('answers nothing for a file of boxes that says no size: one that ends before its properties, one whose box says a length that no box has', () => {
    expect(pictureSize(avifHead())).toBeNull()
    expect(pictureSize(avifOf(640, 480).subarray(0, 60))).toBeNull()
    const broken = avifOf(640, 480)
    // The box behind the first says a length of four: shorter than its own head.
    broken.set([0, 0, 0, 4], 28)
    expect(pictureSize(broken)).toBeNull()
  })

  it('answers the picture that is coded in a file of boxes where it is larger than the box of its properties says', () => {
    expect(pictureSize(avifOf(64, 64, undefined, [], { coded: { width: 16_384, height: 16_384 } }))).toEqual({ width: 16_384, height: 16_384 })
    expect(pictureSize(avifOf(640, 480, undefined, [], { coded: { width: 320, height: 240 } }))).toEqual({ width: 640, height: 480 })
  })

  it('answers the largest picture of every item that a file of boxes holds, and passes over what a camera noted', () => {
    const alpha = { kind: 'av01', holds: av1Picture(8192, 8192) }
    expect(pictureSize(avifOf(64, 64, undefined, [], { also: [alpha] }))).toEqual({ width: 8192, height: 8192 })
    expect(pictureSize(avifOf(64, 64, undefined, [], { also: [{ kind: 'Exif', holds: [0, 0, 0, 0] }, { kind: 'mime', holds: [60, 120, 62] }] }))).toEqual({ width: 64, height: 64 })
  })

  it('answers the size of a long header in however many bits, with the largest frame that those bits can say: a frame may say its own size in them', () => {
    const SIZE = { width: 2049, height: 1025 }
    const coded = (header: { full?: boolean; spareBits?: number }) => pictureSaid(avifOf(2049, 1025, undefined, [], { coded: { ...SIZE, ...header } }))
    expect(coded({ full: true })).toEqual({ size: SIZE, frame: { width: 4096, height: 2048 } })
    expect(coded({ full: true, spareBits: 1 })).toEqual({ size: SIZE, frame: { width: 8192, height: 4096 } })
    expect(pictureSize(avifOf(2049, 1025, undefined, [], { coded: { ...SIZE, full: true, spareBits: 1 } }))).toEqual(SIZE)
    // With the short header no frame says a size of its own, in however many bits.
    expect(coded({ spareBits: 3 })).toEqual({ size: SIZE, frame: SIZE })
  })

  it('answers the largest frame apart from the largest size: of every item, and of what the boxes say', () => {
    // The second item says less in its header than the first and may lay more in a frame.
    const wide = { kind: 'av01', holds: av1Picture(64, 64, { full: true, spareBits: 6 }) }
    expect(pictureSaid(avifOf(640, 480, undefined, [], { also: [wide] }))).toEqual({ size: { width: 640, height: 480 }, frame: { width: 4096, height: 4096 } })
    expect(pictureSaid(avifOf(16_384, 16_384, { width: 64, height: 64 }))?.frame).toEqual({ width: 16_384, height: 16_384 })
  })

  it('says of every other kind a frame of its own size', () => {
    expect(pictureSaid(pngOf(640, 480))).toEqual({ size: { width: 640, height: 480 }, frame: { width: 640, height: 480 } })
    expect(pictureSaid(new TextEncoder().encode('%PDF-1.7 and then some more text'))).toBeNull()
  })

  it.each<[string, Uint8Array]>([
    ['an item of a kind that is not known, as a picture laid of tiles', avifOf(64, 64, undefined, [], { also: [{ kind: 'grid', holds: [0, 0, 0, 0, 0, 64, 0, 64] }] })],
    ['a coded item without a sequence header', avifOf(64, 64, undefined, [], { also: [{ kind: 'av01', holds: av1Unit(6, [0, 0]) }] })],
    ['a coded item whose last unit says more bytes than the item holds', avifOf(64, 64, undefined, [], { also: [{ kind: 'av01', holds: [...av1Picture(64, 64), 0x32, 9] }] })],
    ['a file that names the brand of a sequence first', avifOf(64, 64, undefined, [], { brand: 'avis' })],
    ['a file that names another brand first', avifOf(64, 64, undefined, [], { brand: 'heic' })],
    ['a file with a box of tracks', avifOf(64, 64, undefined, [], { track: true })],
    ['a file with two meta boxes', Uint8Array.from([...avifOf(64, 64), ...avifOf(64, 64).subarray(28)])],
  ])('answers nothing for a file of boxes that it cannot follow to its end: %s', (_, bytes) => {
    expect(pictureSize(bytes)).toBeNull()
  })

  it('answers nothing for a row of boxes that is not walked to the end that it says: more boxes than are stepped over, or bytes that end within the row', () => {
    const small = new Array<[number, number]>(4000).fill([1, 1])
    expect(pictureSize(avifOf(16_384, 16_384, undefined, small))).toBeNull()
    expect(pictureSize(avifOf(16_384, 16_384, undefined, small.slice(1)))).toEqual({ width: 16_384, height: 16_384 })
    // The bytes end behind the head of the box that says the picture's own size: the size of 1 by 1 before it is not the picture's.
    const whole = avifOf(640, 480, undefined, [[1, 1]], { spare: 64 })
    const spare = new TextDecoder('latin1').decode(whole).indexOf('free')
    expect(pictureSize(whole.subarray(0, spare + 16))).toBeNull()
  })

  it('answers nothing for a header that is cut short, a size of nothing, and a file that is no such picture', () => {
    expect(pictureSize(pngOf(640, 480).subarray(0, 17))).toBeNull()
    expect(pictureSize(pngOf(0, 480))).toBeNull()
    expect(pictureSize(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 1, 2]))).toBeNull()
    expect(pictureSize(new TextEncoder().encode('%PDF-1.7 and then some more text'))).toBeNull()
  })
})

describe('pictureSize: AVIF files as the programs of a machine write them (./testing/avifs: a flat field with two plain shapes, 96 by 64)', () => {
  const SIZE = { width: 96, height: 64 }
  const real = (name: string): Uint8Array => new Uint8Array(readFileSync(new URL(`./testing/avifs/${name}`, import.meta.url)))

  it.each([
    ['libavif: the short header', 'libavif-still.avif', SIZE],
    ['libheif', 'libheif-still.avif', SIZE],
    ['ffmpeg with libaom: the long header, the width in 7 bits', 'ffmpeg-aom.avif', { width: 128, height: 64 }],
    ['ffmpeg with rav1e: the long header, the width in 7 bits', 'ffmpeg-rav1e.avif', { width: 128, height: 64 }],
  ])('the largest frame of a still picture by %s', (_, name, frame) => {
    expect(pictureSaid(real(name))).toEqual({ size: SIZE, frame })
  })

  it('a flat picture whose long header says 8,193 a side in 14 bits and whose frame says 16,384 a side for itself: the header for its size, the bits for its frame', () => {
    expect(pictureSaid(real('frame-says-more.avif'))).toEqual({ size: { width: 8_193, height: 8_193 }, frame: { width: 16_384, height: 16_384 } })
  })

  it.each([
    ['a still picture by libavif: the short header', 'libavif-still.avif', SIZE],
    ['a still picture with a see-through part by libavif: two coded items', 'libavif-alpha.avif', SIZE],
    ['a still picture by libheif', 'libheif-still.avif', SIZE],
    ['a still picture by ffmpeg with libaom: the long header in the fewest bits', 'ffmpeg-aom.avif', SIZE],
    ['a still picture by ffmpeg with rav1e: the long header in the fewest bits', 'ffmpeg-rav1e.avif', SIZE],
    ['a sequence of two pictures by libavif: no size', 'libavif-sequence.avif', null],
    ['a flat picture of 16,384 a side whose box of properties was turned to say 64 by 64: the coded picture', 'says-less.avif', { width: 16_384, height: 16_384 }],
  ])('%s', (_, name, size) => {
    expect(pictureSize(real(name))).toEqual(size)
  })
})

describe('pictureFootprint: the shape of a picture that comes by its path', () => {
  it('keeps the picture’s proportions within 320 by 320', () => {
    expect(pictureFootprint({ width: 2000, height: 2000 })).toEqual({ width: 320, depth: 320 })
    expect(pictureFootprint({ width: 800, height: 400 })).toEqual({ width: 320, depth: 160 })
    expect(pictureFootprint({ width: 200, height: 100 })).toEqual({ width: 200, depth: 100 })
  })

  it('does not let an icon become a speck', () => {
    expect(pictureFootprint({ width: 16, height: 16 })).toEqual({ width: 48, depth: 48 })
  })
})
