import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MOST_PIXELS, MOST_PIXELS_OF_A_NOTE, MOST_PIXELS_OF_A_SHAPE } from './drawnSize'
import { boundsBrokenIn, brokenAddress, brokenBeforeHanded, brokenByBytes, brokenByRead, brokenFor, notDrawnSays, photoSaysNoSize, sizeSaid } from './imageText'
import { avifHead, avifOf, HUGE_PHOTO, jpegComment, jpegHead, photoAddress, pngHead } from './testing/madePhotos'
import { drawingWith } from './testing/drawingWith'
import { HONEST, svgAddress } from './testing/madePictures'

const jpeg = (width: number, height: number, before: number[] = []): string => photoAddress(jpegHead(width, height, before), 'image/jpeg')
const AVIF = photoAddress(avifHead(), 'image/avif')

describe('the size that a photo says in its first bytes', () => {
  it('is that of the frame that a browser reads, behind a fill byte too', () => {
    expect(sizeSaid(jpeg(4000, 3000))).toEqual({ width: 4000, height: 3000 })
    expect(sizeSaid(jpeg(4000, 3000, [0xff]))).toEqual({ width: 4000, height: 3000 })
    expect(sizeSaid(photoAddress(pngHead(640, 360)))).toEqual({ width: 640, height: 360 })
  })

  it('is the coded size of a file of boxes, whatever part of it a browser shows', () => {
    expect(sizeSaid(photoAddress(avifOf(640, 480), 'image/avif'))).toEqual({ width: 640, height: 480 })
    expect(sizeSaid(photoAddress(avifOf(16_384, 16_384, { width: 64, height: 64 }), 'image/avif'))).toEqual({ width: 16_384, height: 16_384 })
  })

  it('is none for a file of boxes that says none, for an SVG picture and for an address that holds no picture', () => {
    expect([sizeSaid(AVIF), sizeSaid(svgAddress(HONEST)), sizeSaid('pictures/one.png')]).toEqual([null, null, null])
  })
})

describe('the bound that a photo breaks by what a browser read of it, beside what its first bytes say', () => {
  it('is asked of the larger of the two: a photo that a browser reads at a tenth of its sides by its density is as large as its bytes say', () => {
    expect(brokenByRead(jpeg(10_000, 10_000), { width: 1_000, height: 1_000 }, MOST_PIXELS_OF_A_SHAPE)).toBe('too-many-pixels')
    expect(brokenByRead(jpeg(4_000, 4_000), { width: 400, height: 400 }, MOST_PIXELS_OF_A_NOTE)).toBe('too-many-pixels')
    expect(brokenByRead(jpeg(400, 400), { width: 4_000, height: 4_000 }, MOST_PIXELS_OF_A_NOTE)).toBe('too-many-pixels')
  })

  it('lets a photo go whose first bytes say another picture than the browser read, however small both are', () => {
    expect(brokenByRead(jpeg(90, 50), { width: 300, height: 300 }, MOST_PIXELS_OF_A_NOTE)).toBe('too-many-pixels')
  })

  it('draws an honest photo that a browser reads at another density, or turned a quarter', () => {
    expect(brokenByRead(jpeg(4_000, 3_000), { width: 1_000, height: 750 }, MOST_PIXELS_OF_A_SHAPE)).toBeNull()
    expect(brokenByRead(jpeg(4_001, 3_000), { width: 1_000, height: 750 }, MOST_PIXELS_OF_A_SHAPE)).toBeNull()
    expect(brokenByRead(jpeg(4_000, 3_000), { width: 3_000, height: 4_000 }, MOST_PIXELS_OF_A_SHAPE)).toBeNull()
    expect(brokenByRead(jpeg(2_000, 1_500), { width: 1_000, height: 750 }, MOST_PIXELS_OF_A_NOTE)).toBeNull()
    expect(brokenByRead(jpeg(2_000, 1_500), { width: 2_000, height: 1_500 }, MOST_PIXELS_OF_A_NOTE)).toBeNull()
  })

  it('is asked of the browser alone where the first bytes say no size, and of nothing for an SVG picture', () => {
    expect(brokenByRead(AVIF, { width: 1_000, height: 1_000 }, MOST_PIXELS_OF_A_NOTE)).toBeNull()
    expect(brokenByRead(AVIF, { width: 3_000, height: 3_000 }, MOST_PIXELS_OF_A_NOTE)).toBe('too-many-pixels')
    expect(brokenByRead(svgAddress(HONEST), { width: 30_000, height: 30_000 }, MOST_PIXELS_OF_A_NOTE)).toBeNull()
  })
})

describe('a file of boxes whose coded picture is larger than the part that a browser shows', () => {
  const SHOWN = { width: 64, height: 64 }
  const corner = photoAddress(avifOf(16_384, 16_384, SHOWN), 'image/avif')

  it('breaks the bound of a shape and of a note by its coded size, before a browser is handed it', () => {
    expect([brokenFor(corner, MOST_PIXELS_OF_A_SHAPE), brokenFor(corner, MOST_PIXELS_OF_A_NOTE)]).toEqual(['too-many-pixels', 'too-many-pixels'])
    expect(brokenFor(photoAddress(avifOf(4096, 4096, SHOWN), 'image/avif'), MOST_PIXELS_OF_A_SHAPE)).toBeNull()
  })

  it('is let go once a browser has read the small part, where its first bytes are asked again', () => {
    expect(brokenByRead(corner, SHOWN, MOST_PIXELS_OF_A_SHAPE)).toBe('too-many-pixels')
  })
})

describe('a file of boxes whose box of properties says a smaller picture than is coded in it', () => {
  const less = photoAddress(avifOf(64, 64, undefined, [], { coded: { width: 16_384, height: 16_384 } }), 'image/avif')

  it('breaks the bound of a shape and of a note by the picture that is coded, before a browser is handed it', () => {
    expect([brokenFor(less, MOST_PIXELS_OF_A_SHAPE), brokenFor(less, MOST_PIXELS_OF_A_NOTE)]).toEqual(['too-many-pixels', 'too-many-pixels'])
  })

  it('is not handed over where the picture that is coded cannot be followed: a sequence', () => {
    const sequence = photoAddress(avifOf(64, 64, undefined, [], { brand: 'avis', track: true }), 'image/avif')
    expect(photoSaysNoSize(sequence)).toBe(true)
    expect(boundsBrokenIn(drawingWith(sequence), MOST_PIXELS_OF_A_SHAPE)).toEqual(['no-size'])
  })
})

describe('a file of boxes behind whose long header a frame may say a size of its own', () => {
  const real = (name: string): Uint8Array => new Uint8Array(readFileSync(new URL(`../files/testing/avifs/${name}`, import.meta.url)))
  const TOO_MANY = 'too-many-pixels'

  it('is held to two to its counts of bits a side at every bound, and says the size of its header: 8,193 a side in 14 bits', () => {
    const more = real('frame-says-more.avif')
    const address = photoAddress(more, 'image/avif')
    expect(sizeSaid(address)).toEqual({ width: 8_193, height: 8_193 })
    expect([brokenByBytes(more), brokenBeforeHanded(address), brokenFor(address, MOST_PIXELS_OF_A_SHAPE), brokenFor(address, MOST_PIXELS_OF_A_NOTE)]).toEqual([TOO_MANY, TOO_MANY, TOO_MANY, TOO_MANY])
    expect(brokenByRead(address, { width: 8_193, height: 8_193 }, MOST_PIXELS)).toBe(TOO_MANY)
    expect(boundsBrokenIn(drawingWith(address), MOST_PIXELS_OF_A_SHAPE)).toEqual([TOO_MANY])
  })

  it('is refused the same where its header says the whole of it: 16,384 a side', () => {
    const whole = avifOf(16_384, 16_384, undefined, [], { coded: { width: 16_384, height: 16_384, full: true } })
    const address = photoAddress(whole, 'image/avif')
    expect([brokenByBytes(whole), brokenBeforeHanded(address), brokenFor(address, MOST_PIXELS_OF_A_SHAPE)]).toEqual([TOO_MANY, TOO_MANY, TOO_MANY])
  })

  it.each(['ffmpeg-aom.avif', 'ffmpeg-rav1e.avif'])('is drawn as a program writes it in the fewest bits, at its own proportion: %s, 96 by 64', (name) => {
    const SIZE = { width: 96, height: 64 }
    const address = photoAddress(real(name), 'image/avif')
    expect(sizeSaid(address)).toEqual(SIZE)
    expect([brokenByBytes(real(name)), brokenBeforeHanded(address), brokenByRead(address, SIZE, MOST_PIXELS_OF_A_NOTE)]).toEqual([null, null, null])
    expect(brokenByRead(address, { width: 128, height: 64 }, MOST_PIXELS_OF_A_NOTE)).toBe(TOO_MANY)
  })

  it('is held to its bits where they are more than its size needs, and says its size', () => {
    // 64 a side needs 6 bits; `spareBits` more are written.
    const inBits = (spareBits: number): string => photoAddress(avifOf(64, 64, undefined, [], { coded: { width: 64, height: 64, full: true, spareBits } }), 'image/avif')
    const SIZE = { width: 64, height: 64 }
    expect([4, 6, 10].map((spare) => sizeSaid(inBits(spare)))).toEqual([SIZE, SIZE, SIZE])
    expect([4, 6, 10].map((spare) => photoSaysNoSize(inBits(spare)))).toEqual([false, false, false])
    // In 10 bits a frame says 1,024 a side at the most: drawn on a note. In 12 bits 4,096 a side: a shape's bound, past a note's.
    expect([brokenFor(inBits(4), MOST_PIXELS_OF_A_NOTE), brokenByRead(inBits(4), SIZE, MOST_PIXELS_OF_A_NOTE)]).toEqual([null, null])
    expect([brokenFor(inBits(6), MOST_PIXELS_OF_A_SHAPE), brokenFor(inBits(6), MOST_PIXELS_OF_A_NOTE)]).toEqual([null, TOO_MANY])
    // In 16 bits, as a writer that always writes the most: past what a page draws.
    expect([brokenBeforeHanded(inBits(10)), brokenByRead(inBits(10), SIZE, MOST_PIXELS)]).toEqual([TOO_MANY, TOO_MANY])
  })
})

describe('a photo that is not drawn on the stage because its first bytes say no size', () => {
  const noSize = jpeg(64, 64, [...jpegComment(), 0x41, 0x42])

  it('is named when its drawing is opened, with why and what a person can do', () => {
    const bounds = boundsBrokenIn(drawingWith(noSize, jpeg(64, 64)), MOST_PIXELS_OF_A_SHAPE)
    expect(bounds).toEqual(['no-size'])
    expect(notDrawnSays(bounds, 'in it', MOST_PIXELS_OF_A_SHAPE)).toBe('1 picture in it is not drawn: its size cannot be read. Save it again in a picture program.')
  })

  it('is said of several, a file of boxes that says none among them', () => {
    const bounds = boundsBrokenIn(drawingWith(noSize, AVIF), MOST_PIXELS_OF_A_SHAPE)
    expect(notDrawnSays(bounds, 'in it', MOST_PIXELS_OF_A_SHAPE)).toBe("2 pictures in it are not drawn: each picture's size cannot be read. Save each again in a picture program.")
  })

  it('is told its own way out beside a photo of too many pixels, and a PNG comes in for any other picture', () => {
    const large = 'it may unpack to more than 16.7 million pixels'
    expect(notDrawnSays(['too-many-pixels', 'too-many-pixels', 'no-size'], 'in it', MOST_PIXELS_OF_A_SHAPE)).toBe(
      `3 pictures in it are not drawn. The first: ${large}. Replace each photo with a smaller copy. Save each picture of unknown size again in a picture program.`,
    )
    expect(notDrawnSays(['no-size', 'too-many-pixels', 'too-many'], 'in it', MOST_PIXELS_OF_A_SHAPE)).toBe(
      '3 pictures in it are not drawn. The first: its size cannot be read. Replace each photo with a smaller copy. Save each picture of unknown size again in a picture program. Replace each other picture with a PNG of it.',
    )
  })

  it('is not named where the drawing is drawn by a page: a page draws it', () => {
    expect(boundsBrokenIn(drawingWith(noSize))).toEqual([])
  })
})

describe('the bound that the file of a photo breaks by its first bytes', () => {
  it('is that of a page’s pixels by the size that the bytes say, and no size for a JPEG and a file of boxes that say none', () => {
    expect(brokenByBytes(pngHead(12_000, 10_001))).toBe('too-many-pixels')
    expect(brokenByBytes(avifOf(64, 64, undefined, [], { coded: { width: 16_384, height: 16_384 } }))).toBe('too-many-pixels')
    expect(brokenByBytes(jpegHead(64, 64, [...jpegComment(), 0x41, 0x42]))).toBe('no-size')
    expect(brokenByBytes(avifHead())).toBe('no-size')
  })

  it('is none for a photo that says a size that a page draws, and for bytes of a kind whose size is not read here', () => {
    expect([pngHead(12_000, 10_000), jpegHead(640, 480), avifOf(640, 480), Uint8Array.from([0x49, 0x49, 0x2a, 0]), new Uint8Array(0)].map((head) => brokenByBytes(head))).toEqual([null, null, null, null, null])
  })

  it('is asked with the pixels that the asker draws, where they are fewer than a page draws', () => {
    expect(brokenByBytes(jpegHead(5_000, 5_000))).toBeNull()
    expect(brokenByBytes(jpegHead(5_000, 5_000), MOST_PIXELS_OF_A_SHAPE)).toBe('too-many-pixels')
    expect(brokenByBytes(pngHead(4_096, 4_096), MOST_PIXELS_OF_A_SHAPE)).toBeNull()
    expect(brokenByBytes(avifHead(), MOST_PIXELS_OF_A_SHAPE)).toBe('no-size')
  })
})

describe('a JPEG whose first bytes say no size', () => {
  const comments = (count: number, bytes = 0): number[] => Array.from({ length: count }, () => jpegComment(bytes)).flat()

  it('is told where more segments stand before its frame than are walked, where its head is longer than is read, where bytes that are no marker stand between two segments and where its bytes end before a frame', () => {
    const noFrame = photoAddress(Uint8Array.from([0xff, 0xd8, ...jpegComment(4)]), 'image/jpeg')
    expect([jpeg(64, 64, comments(4_001)), jpeg(64, 64, comments(17, 65_533)), jpeg(64, 64, [...jpegComment(), 0x41, 0x42]), noFrame].map(photoSaysNoSize)).toEqual([true, true, true, true])
  })

  it('is told by its bytes, whatever type its address names', () => {
    expect(photoSaysNoSize(photoAddress(jpegHead(64, 64, [...jpegComment(), 0x41, 0x42]), 'image/png'))).toBe(true)
  })

  it('is no JPEG that says its size, behind sixty thousand bytes of what a camera wrote too, no photo of another kind, no SVG picture and no address that holds no picture', () => {
    expect([jpeg(64, 64), jpeg(64, 64, comments(8, 60_000)), photoAddress(pngHead(8, 8)), svgAddress(HONEST), 'blob:http://127.0.0.1/5f0c'].map(photoSaysNoSize)).toEqual([false, false, false, false, false])
  })

  it('is told alike of a file of boxes that says no size, and not of one that says its size', () => {
    expect([AVIF, photoAddress(avifHead(), 'image/png'), photoAddress(avifOf(640, 480), 'image/avif')].map(photoSaysNoSize)).toEqual([true, true, false])
  })
})

describe('the bound that a picture breaks before an element of the page is handed its address', () => {
  it('is that of the pixels its first bytes say: a page’s, or those of an asker that draws fewer', () => {
    const between = photoAddress(pngHead(5_000, 5_000))
    expect([brokenBeforeHanded(between), brokenBeforeHanded(between, MOST_PIXELS_OF_A_SHAPE), brokenBeforeHanded(HUGE_PHOTO)]).toEqual([null, 'too-many-pixels', 'too-many-pixels'])
  })

  it('is no size for a JPEG and for a file of boxes whose first bytes say none, whatever type the address names', () => {
    const asked = [photoAddress(jpegHead(64, 64, [...jpegComment(), 0x41, 0x42])), AVIF].map((address) => brokenBeforeHanded(address))
    expect(asked).toEqual(['no-size', 'no-size'])
  })

  it('is none for a photo that says a size that a page draws, and for an address that holds no picture', () => {
    expect([jpeg(4000, 3000), photoAddress(pngHead(8, 8)), 'blob:http://127.0.0.1/5f0c'].map((address) => brokenBeforeHanded(address))).toEqual([null, null, null])
  })
})

describe('the bound that a picture breaks for an asker that draws fewer pixels than a page', () => {
  it('is that of the asker where the first bytes of a photo say more pixels, before a browser is handed it', () => {
    const between = photoAddress(pngHead(5_000, 5_000))
    expect(brokenAddress(between)).toBeNull()
    expect(brokenFor(between, MOST_PIXELS_OF_A_SHAPE)).toBe('too-many-pixels')
    expect(brokenFor(photoAddress(pngHead(4_096, 4_096)), MOST_PIXELS_OF_A_SHAPE)).toBeNull()
    expect(brokenFor(jpeg(10_000, 10_000, [0xff]), MOST_PIXELS_OF_A_SHAPE)).toBe('too-many-pixels')
  })

  it('is the bound of a page where the picture breaks that, and none for an SVG picture that breaks none', () => {
    expect(brokenFor(HUGE_PHOTO, MOST_PIXELS_OF_A_SHAPE)).toBe(brokenAddress(HUGE_PHOTO))
    expect(brokenFor(svgAddress(HONEST), 1)).toBeNull()
  })
})
