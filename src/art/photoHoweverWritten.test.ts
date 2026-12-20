import { describe, expect, it } from 'vitest'
import { drawnHere } from './drawn'
import { MOST_PIXELS_OF_A_SHAPE } from './drawnSize'
import { brokenAddress, brokenBeforeHanded, brokenBySize, brokenFor, isSvgAddress, photoSaysNoSize, sizeSaid } from './imageText'
import { avifHead, base64Of, jpegComment, jpegHead, photoAddress, SMALL_JPEG } from './testing/madePhotos'
import { HONEST, TOO_MANY as TOO_MANY_SHAPES } from './testing/madePictures'

/**
 * A photo is asked by its first bytes however its address writes them: in either alphabet of base64 ("-" and "_"
 * for "+" and "/"), and under the type of an SVG picture.
 */

const SVG = 'image/svg+xml'
const HUGE = jpegHead(20_000, 20_000)
const SIDES = { width: 20_000, height: 20_000 }
/** A JPEG whose bytes end before a frame: it says no size. */
const UNSIZED = Uint8Array.from([0xff, 0xd8, ...jpegComment(40), ...jpegComment(40)])
const DRAWING = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>'

/** An address with its base64 in the alphabet of addresses. */
function inTheOtherAlphabet(address: string): string {
  const body = address.indexOf(',') + 1
  const written = address.slice(0, body) + address.slice(body).replace(/\+/g, '-').replace(/\//g, '_')
  expect(written).not.toBe(address)
  return written
}

/** The bytes written out, each as a "%" with its two digits. */
const escaped = (bytes: Uint8Array): string => [...bytes].map((byte) => `%${byte.toString(16).padStart(2, '0')}`).join('')

/** What the askers of the door answer of an address, and whether a drawer beside the stage is handed it. */
function answers(address: string): unknown[] {
  const told: string[] = []
  const handed = drawnHere(address, (why) => told.push(why)) === address
  return [brokenAddress(address), brokenBeforeHanded(address), brokenFor(address, MOST_PIXELS_OF_A_SHAPE), sizeSaid(address), photoSaysNoSize(address), handed, told]
}

const TOO_MANY = ['too-many-pixels', 'too-many-pixels', 'too-many-pixels', SIDES, false, false, []]
const NO_SIZE = [null, 'no-size', null, null, true, false, ['no-size']]

describe('a photo whose base64 is written in the alphabet of addresses', () => {
  it('is held to the bound of pixels by the size that it says, and handed to no drawer', () => {
    expect(answers(photoAddress(HUGE, 'image/jpeg'))).toEqual(TOO_MANY)
    expect(answers(inTheOtherAlphabet(photoAddress(HUGE, 'image/jpeg')))).toEqual(TOO_MANY)
  })

  it('is refused where it says no size', () => {
    expect(answers(photoAddress(UNSIZED, 'image/jpeg'))).toEqual(NO_SIZE)
    expect(answers(inTheOtherAlphabet(photoAddress(UNSIZED, 'image/jpeg')))).toEqual(NO_SIZE)
  })
})

describe('a photo under the type of an SVG picture', () => {
  it('is refused as a photo that says no size is', () => {
    expect(isSvgAddress(photoAddress(UNSIZED, SVG))).toBe(true)
    expect(answers(photoAddress(UNSIZED, SVG))).toEqual(NO_SIZE)
    expect(answers(inTheOtherAlphabet(photoAddress(UNSIZED, SVG)))).toEqual(NO_SIZE)
    expect(answers(`data:${SVG},${escaped(UNSIZED)}`)).toEqual(NO_SIZE)
  })

  it('is held to the bound of pixels by the size that it says, and by the size that a browser read', () => {
    expect(answers(photoAddress(HUGE, SVG))).toEqual(TOO_MANY)
    expect(answers(`data:${SVG};charset=utf-8,${escaped(HUGE)}`)).toEqual(TOO_MANY)
    const small = photoAddress(jpegHead(64, 64), SVG)
    expect([brokenBySize(small, SIDES), brokenBySize(SMALL_JPEG, SIDES)]).toEqual(['too-many-pixels', 'too-many-pixels'])
  })

  it('counts inside an SVG picture as the same photo under its own type does', () => {
    const holding = (address: string): string => `data:${SVG};base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><image width="10" height="10" href="${address}"/></svg>`)}`
    const plain = brokenAddress(holding(photoAddress(HUGE, 'image/jpeg')))
    expect(plain).not.toBeNull()
    expect(brokenAddress(holding(photoAddress(HUGE, SVG)))).toBe(plain)
  })
})

describe('an SVG text that holds the four letters of a first box where a file of boxes has them', () => {
  /** A comment, and a processing instruction behind a blank line: each stands before the picture and puts the letters at the fifth byte. */
  const BEGINNINGS = ['<!--ftyp-->', '\n\n<?ftyp?>']
  const written = (text: string): string[] => [`data:${SVG};base64,${btoa(text)}`, `data:${SVG},${encodeURIComponent(text)}`]

  it.each(BEGINNINGS)('is counted as the SVG text that it is, behind %j', (begins) => {
    for (const address of written(`${begins}${TOO_MANY_SHAPES}`)) expect(brokenAddress(address)).toBe('too-many')
    for (const address of written(`${begins}${HONEST}`)) expect(answers(address)).toEqual([null, null, null, null, false, true, []])
  })

  it('leaves a file of boxes one: under the type of an SVG picture where its first byte is nought, under any other type whatever that byte is', () => {
    expect(answers(photoAddress(avifHead(), SVG))).toEqual(NO_SIZE)
    expect(answers(`data:image/avif;base64,${btoa(`<!--ftyp-->${HONEST}`)}`)).toEqual(NO_SIZE)
  })
})

describe('an address as the app writes one', () => {
  it('answers as before: an SVG picture is asked no size and handed on, as base64 and written out', () => {
    for (const address of [`data:${SVG};base64,${btoa(DRAWING)}`, `data:${SVG},${encodeURIComponent(DRAWING)}`]) {
      expect(answers(address)).toEqual([null, null, null, null, false, true, []])
      expect(brokenBySize(address, SIDES)).toBeNull()
    }
  })

  it('answers as before: a photo that says a small size is handed on', () => {
    expect(answers(SMALL_JPEG)).toEqual([null, null, null, { width: 64, height: 64 }, false, true, []])
    expect(base64Of(jpegHead(64, 64))).toMatch(/[+/]/)
  })
})
