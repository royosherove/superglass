import { describe, expect, it } from 'vitest'
import { MOST_PIXELS_OF_A_NOTE, MOST_PIXELS_OF_A_SHAPE } from './drawnSize'
import { boundsBrokenIn, brokenAddress, brokenByRead, brokenFor, notDrawnSays, photoSaysNoSize, sizeSaid } from './imageText'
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

  it('is not named where the drawing is drawn by a page: a page draws it', () => {
    expect(boundsBrokenIn(drawingWith(noSize))).toEqual([])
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
