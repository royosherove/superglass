import { beforeEach, describe, expect, it } from 'vitest'
import { forgetPhotoHeads, HEAD_BYTES, HEAD_LETTERS, KEPT_HEADS, photoRead, sizeOfPhoto } from './photoSize'
import { unitsLookedAt } from './testing/lookedAt'
import { avifOf, base64Of, gifFrameAfter, jpegComment, jpegHead, PHOTO_HEADS, photoAddress, pngHead } from './testing/madePhotos'

const HUGE = { width: 12_000, height: 12_000 }

/** The size that the bytes say in an address that holds them in base64, as a drawing does. */
const said = (bytes: Uint8Array) => sizeOfPhoto(base64Of(bytes), 0, true)

/** The bytes written with a "%" and two digits each: an address's other way to hold them. */
const percents = (bytes: Uint8Array): string => Array.from(bytes, (byte) => `%${byte.toString(16).padStart(2, '0')}`).join('')

/** As many empty segments of a JPEG as this. */
const emptySegments = (count: number): number[] => Array.from({ length: count }, () => jpegComment()).flat()

describe('the size that a photo says in the first bytes of its address', () => {
  it.each(PHOTO_HEADS)('is read of %s', (_, head) => {
    expect(said(head(12_000, 12_000))).toEqual(HUGE)
    expect(said(head(10_000, 9_000))).toEqual({ width: 10_000, height: 9_000 })
  })

  it.each([
    ['a PNG', pngHead(12_000, 12_000), 23],
    ['a JPEG', jpegHead(12_000, 12_000), 10],
  ])('is none where the head of %s is cut short before its size: nothing is read past the end', (_, head, kept) => {
    expect(said(head.subarray(0, kept))).toBeNull()
    expect(said(head.subarray(0, kept + 1))).toEqual(HUGE)
  })

  it('is none of bytes that are no photo’s, and of no bytes at all', () => {
    expect(said(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="12000" height="12000"/>'))).toBeNull()
    expect(said(new Uint8Array(0))).toBeNull()
  })

  it('stands in a JPEG after segments as long as a segment may be', () => {
    expect(said(jpegHead(12_000, 12_000, [...jpegComment(65_533), ...jpegComment(65_533)]))).toEqual(HUGE)
  })

  it('is none of a JPEG of more segments than are stepped over: the walk ends at its count of 4,000, not at the end of 100,000', () => {
    expect(said(jpegHead(12_000, 12_000, emptySegments(3_999)))).toEqual(HUGE)
    expect(said(jpegHead(12_000, 12_000, emptySegments(4_000)))).toBeNull()
    expect(said(jpegHead(12_000, 12_000, emptySegments(100_000)))).toBeNull()
  })

  it('is none where it stands beyond the head that is made: a megabyte of bytes', () => {
    /** As many of the longest segments as hold this many bytes at the least. */
    const longSegments = (bytes: number): number[] => Array.from({ length: Math.ceil(bytes / 65_537) }, () => jpegComment(65_533)).flat()
    expect(said(jpegHead(12_000, 12_000, longSegments(HEAD_BYTES - 2 * 65_537)))).toEqual(HUGE)
    expect(said(jpegHead(12_000, 12_000, longSegments(HEAD_BYTES)))).toBeNull()
  })

  it('is none of a file of boxes whose row of properties reaches beyond the head that is made: a small size stands before a megabyte of spare box', () => {
    const SHOWN = { width: 64, height: 64 }
    expect(said(avifOf(16_384, 16_384, SHOWN, [[1, 1]], { spare: HEAD_BYTES }))).toBeNull()
    expect(said(avifOf(16_384, 16_384, SHOWN, [[1, 1]], { spare: 100_000 }))).toEqual({ width: 16_384, height: 16_384 })
  })
})

describe('the bytes of an address as a browser reads them', () => {
  const head = pngHead(12_000, 12_000)
  const text = base64Of(head)

  it.each([
    ['with a "%" and two digits for each byte', percents(head), false],
    ['in base64 with a line break, a tab and a return among its letters', `${text.slice(0, 7)}\n${text.slice(7, 20)}\t\r${text.slice(20)}`, true],
    ['in base64 with blanks that are written with a "%"', `${text.slice(0, 9)}%20%0A${text.slice(9)}`, true],
    ['in base64 whose letters are written with a "%"', text.replaceAll('A', '%41'), true],
    ['in base64 with a break inside a "%" and its digits', text.replace('A', '%4\n1'), true],
  ])('are the same where they are written %s', (_, body, base64) => {
    expect(sizeOfPhoto(body, 0, base64)).toEqual(HUGE)
  })

  it('begin where the address says its body begins', () => {
    const address = photoAddress(head, 'image/jpeg')
    expect(sizeOfPhoto(address, address.indexOf(',') + 1, true)).toEqual(HUGE)
  })

  it('end at a "#": a browser reads nothing from there on', () => {
    expect(sizeOfPhoto(`${text.slice(0, 20)}#${text.slice(20)}`, 0, true)).toBeNull()
    expect(sizeOfPhoto(`${text}#${text}`, 0, true)).toEqual(HUGE)
  })

  it('end in base64 at a letter that is none of its alphabet, and at an "="', () => {
    expect(sizeOfPhoto(`${text.slice(0, 20)}*${text.slice(20)}`, 0, true)).toBeNull()
    expect(sizeOfPhoto(`${text.slice(0, 20)}=${text.slice(20)}`, 0, true)).toBeNull()
  })

  it('hold a letter beyond ASCII as its UTF-8 bytes, a "%" without two digits as itself', () => {
    const comment = (letters: string): string => `%FF%FE%00%04${letters}`
    const frame = percents(jpegHead(12_000, 12_000).subarray(2))
    expect(sizeOfPhoto(`%FF%D8${comment('é')}${frame}`, 0, false)).toEqual(HUGE)
    expect(sizeOfPhoto(`%FF%D8${comment('%z')}${frame}`, 0, false)).toEqual(HUGE)
    expect(sizeOfPhoto(`%FF%D8${comment('%%41')}${frame}`, 0, false)).toEqual(HUGE)
  })
})

describe('a head that the bound of letters cuts', () => {
  const FRAME = { width: 6_000, height: 6_000 }
  /** A GIF with a screen of 1 by 1 and a frame of 6,000 a side, in base64 with so many of `blank` after the 24 letters that hold its screen: a browser passes over them. */
  const behind = (blanks: number, blank = ' '): string => {
    const text = base64Of(gifFrameAfter(0, FRAME.width))
    return `${text.slice(0, 24)}${blank.repeat(blanks)}${text.slice(24)}`
  }

  it.each([
    ['blanks', ' '],
    ['line breaks', '\n'],
    ['blanks that are written with a "%"', '%20'],
  ])('says no size: a GIF whose frame stands behind %s to the bound is not taken for its screen, which a head that ends early says', (_, blank) => {
    expect(sizeOfPhoto(behind(HEAD_LETTERS, blank), 0, true)).toBeNull()
    expect(photoRead(behind(HEAD_LETTERS, blank), 0, true)).toEqual({ said: null, looked: HEAD_LETTERS })
  })

  it('leaves a GIF to its frame where the blanks end within the bound, and a GIF whose address ends before a frame to its screen', () => {
    expect(sizeOfPhoto(behind(0), 0, true)).toEqual(FRAME)
    expect(sizeOfPhoto(behind(HEAD_LETTERS - 64), 0, true)).toEqual(FRAME)
    expect(sizeOfPhoto(behind(0).slice(0, 24), 0, true)).toEqual({ width: 1, height: 1 })
  })

  it('reads a GIF through the line breaks that a tool lays after every 76 letters of its base64', () => {
    const text = base64Of(gifFrameAfter(120, 1_500))
    const wrapped = text.replace(/(.{76})/g, '$1\r\n')
    expect(wrapped.length).toBeGreaterThan(text.length + 8)
    expect(sizeOfPhoto(wrapped, 0, true)).toEqual({ width: 1_500, height: 1_500 })
  })
})

describe('the work of reading a photo’s size, by the letters looked at', () => {
  // The work of a reading alone: with nothing kept, no letters of an earlier reading are held against the address.
  beforeEach(forgetPhotoHeads)

  it('is some tens of letters of an address of eight million: the head, and no more', () => {
    const address = `${base64Of(pngHead(12_000, 12_000))}${'A'.repeat(8_000_000)}`
    expect(unitsLookedAt(() => expect(sizeOfPhoto(address, 0, true)).toEqual(HUGE))).toBeLessThan(64)
  })

  it('is no more than the head’s bound of letters, whatever the address holds: line breaks without end', () => {
    const address = `${'\n'.repeat(8_000_000)}${base64Of(pngHead(12_000, 12_000))}`
    expect(unitsLookedAt(() => expect(sizeOfPhoto(address, 0, true)).toBeNull())).toBe(HEAD_LETTERS)
  })

  it('beside 1,024 kept readings of its length that are alike but for their frame, is a walk of the address as far as they were read and the letters of a few of them', () => {
    const addresses = Array.from({ length: KEPT_HEADS.addresses }, (_, n) => base64Of(jpegHead(1_000 + n, 700, jpegComment(3_000))))
    const read = addresses.map((address) => photoRead(address, 0, true))
    expect(new Set(addresses.map((address) => address.length)).size).toBe(1)
    expect(read.map(({ said }) => said?.size.width)).toEqual(addresses.map((_, n) => 1_000 + n))
    // What a reading rests on: the letters it looked at and one more.
    const rests = read[0].looked + 1
    expect(rests).toBeGreaterThan(4_000)
    // The first walk after a reading was kept sums the letters of that reading too.
    expect(unitsLookedAt(() => photoRead(addresses[0], 0, true))).toBeLessThan(4 * rests)
    // Found again: walked once, and compared with the reading whose sum agrees; a second would be a sum that agrees by chance.
    for (const n of [0, 511, KEPT_HEADS.addresses - 1]) expect(unitsLookedAt(() => expect(photoRead(addresses[n], 0, true)).toEqual(read[n]))).toBeLessThan(3 * rests)
    // One that is new: walked once, then read.
    const anew = base64Of(jpegHead(640, 700, jpegComment(3_000)))
    expect(unitsLookedAt(() => expect(sizeOfPhoto(anew, 0, true)).toEqual({ width: 640, height: 700 }))).toBeLessThan(3 * rests)
  })

  it('ends with the 4,000 segments that are stepped over in a JPEG of 100,000: no letter beyond them is looked at', () => {
    const address = base64Of(jpegHead(12_000, 12_000, emptySegments(100_000)))
    expect(unitsLookedAt(() => expect(sizeOfPhoto(address, 0, true)).toBeNull())).toBeLessThan(((2 + 4 * 4_000 + 9) * 4) / 3 + 4)
  })
})
