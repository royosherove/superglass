import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MOST_PIXELS, MOST_PIXELS_OF_A_NOTE, MOST_PIXELS_OF_A_SHAPE } from './drawnSize'
import { boundsBrokenIn, brokenBeforeHanded, brokenFor, photoSaysNoSize, sizeSaid } from './imageText'
import { forgetPhotoHeads, KEPT_HEADS, photoHeadsKept, photoRead } from './photoSize'
import { drawingWith } from './testing/drawingWith'
import { unitsLookedAt } from './testing/lookedAt'
import { avifHead, avifOf, base64Of, jpegComment, jpegHead, photoAddress, pngHead } from './testing/madePhotos'
import { readerAsked } from './testing/readerAsked'

vi.mock('../files/pictureSize', async () => (await import('./testing/readerAsked')).countedReader())

/** What the first bytes of an address say is read once and kept by the address: the rows count the readings. */

const avif = (width: number): string => photoAddress(avifOf(width, 480), 'image/avif')
const jpeg = (width: number, height: number, before: number[] = []): string => photoAddress(jpegHead(width, height, before), 'image/jpeg')
const from = (address: string): number => address.indexOf(',') + 1

beforeEach(() => {
  readerAsked.times = 0
})

describe('what the first bytes of an address say, kept by the address', () => {
  it('is read once for each picture of a drawing of two hundred, whoever asks: the notice of a page and of the stage, a shape, an element', () => {
    const addresses = [...Array.from({ length: 198 }, (_, n) => avif(600 + n)), photoAddress(avifHead(), 'image/avif'), jpeg(12_000, 12_000)]
    const drawing = drawingWith(...addresses)
    expect(boundsBrokenIn(drawing)).toEqual(['too-many-pixels'])
    expect(boundsBrokenIn(drawing, MOST_PIXELS_OF_A_SHAPE)).toEqual(['no-size', 'too-many-pixels'])
    for (const address of addresses) {
      brokenFor(address, MOST_PIXELS_OF_A_SHAPE)
      photoSaysNoSize(address)
      sizeSaid(address)
      brokenBeforeHanded(address)
    }
    expect(readerAsked.times).toBe(200)
  })

  it('answers the bound that each asker names out of the one reading', () => {
    const photo = jpeg(4_200, 4_000)
    expect([brokenFor(photo, MOST_PIXELS_OF_A_NOTE), brokenFor(photo, MOST_PIXELS), brokenBeforeHanded(photo, MOST_PIXELS_OF_A_SHAPE), sizeSaid(photo)]).toEqual(['too-many-pixels', null, 'too-many-pixels', { width: 4_200, height: 4_000 }])
    expect(readerAsked.times).toBe(1)
  })

  it('says again how many letters were looked at for it, without looking at them again', () => {
    const photo = jpeg(320, 200, jpegComment(3_000))
    const first = photoRead(photo, from(photo), true)
    expect(first.looked).toBeGreaterThan(4_000)
    expect(photoRead(`${photo.slice(0, 40)}${photo.slice(40)}`, from(photo), true)).toEqual(first)
    expect(readerAsked.times).toBe(1)
  })

  it('keeps an address as base64 and as it is written out apart', () => {
    const photo = jpeg(321, 200)
    expect([photoRead(photo, from(photo), true).said?.size, photoRead(photo, from(photo), false).said, photoRead(photo, from(photo), true).said?.size]).toEqual([{ width: 321, height: 200 }, null, { width: 321, height: 200 }])
    expect(readerAsked.times).toBe(2)
  })

  it('holds a bound of addresses: the one that was asked longest ago goes first, and is read again', () => {
    const addresses = Array.from({ length: KEPT_HEADS.addresses + 1 }, (_, n) => jpeg(1 + n, 7))
    for (const address of addresses) sizeSaid(address)
    expect(readerAsked.times).toBe(KEPT_HEADS.addresses + 1)
    // The last ones are kept; the first was put out by the last, and its reading puts out the second.
    sizeSaid(addresses[KEPT_HEADS.addresses])
    sizeSaid(addresses[2])
    expect(readerAsked.times).toBe(KEPT_HEADS.addresses + 1)
    sizeSaid(addresses[0])
    sizeSaid(addresses[1])
    expect(readerAsked.times).toBe(KEPT_HEADS.addresses + 3)
  })

  it('holds a bound of bytes: the pictures of the largest file of a drawing are kept together, and past sixty-four million letters the one asked longest ago goes', () => {
    forgetPhotoHeads()
    const letters = 'A'.repeat(1_670_000)
    const addresses = Array.from({ length: 39 }, (_, n) => `${jpeg(400 + n, 300)}${letters}`)
    // Twenty are 33,400,000 letters and more, as the largest file of a drawing holds: asked twice in their order, each is read once.
    for (let round = 0; round < 2; round++) for (const address of addresses.slice(0, 20)) sizeSaid(address)
    expect(readerAsked.times).toBe(20)
    // Thirty-nine are over sixty-five million letters: the first has gone.
    for (const address of addresses.slice(20)) sizeSaid(address)
    expect(photoHeadsKept().addresses).toBe(38)
    expect(photoHeadsKept().counted).toBeLessThanOrEqual(KEPT_HEADS.bytes)
  })

  it('counts an address as two bytes a letter, with a letter past Latin-1 and without', () => {
    forgetPhotoHeads()
    const plain = jpeg(322, 200)
    const wide = `${jpeg(323, 200)}${String.fromCodePoint(0x100)}`
    expect([sizeSaid(plain), sizeSaid(wide)]).toEqual([{ width: 322, height: 200 }, { width: 323, height: 200 }])
    expect(wide.length).toBe(plain.length + 1)
    expect(photoHeadsKept()).toEqual({ addresses: 2, counted: 4 * plain.length + 2 })
  })

  it('is let go where the readings are forgotten, and read again at the next asking', () => {
    const photo = jpeg(324, 200)
    sizeSaid(photo)
    forgetPhotoHeads()
    expect(photoHeadsKept()).toEqual({ addresses: 0, counted: 0 })
    sizeSaid(photo)
    expect(readerAsked.times).toBe(2)
  })

  it('looks at no letter of an address of eight million to keep its reading, and at none to find it again', () => {
    const address = `data:image/png;base64,${base64Of(pngHead(640, 360))}${'A'.repeat(8_000_000)}`
    expect(unitsLookedAt(() => expect(sizeSaid(address)).toEqual({ width: 640, height: 360 }))).toBeLessThan(200)
    const again = unitsLookedAt(() => expect(sizeSaid(address)).toEqual({ width: 640, height: 360 }))
    expect(again).toBeLessThan(100)
    expect(readerAsked.times).toBe(1)
  })
})
