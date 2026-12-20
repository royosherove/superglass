import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bytesOfPayload } from '../files/base64'
import { brokenAddress, notDrawnSays, notRead } from './imageText'
import { paintOf, pictureEnds } from './paintCount'
import { photoRead, sizeOfPhoto } from './photoSize'
import { HONEST, PNG_ADDRESS, TOO_MANY } from './testing/madePictures'
import { brokenBound } from './textCount'

/*
 * How long an address may be, and how much the count remembers. Both are held by a count of readings, not by a
 * clock: whatever reads the body of an address, or a picture's text, stands in for itself here and is counted.
 */
vi.mock('./paintCount', async (original) => {
  const real = await original<typeof import('./paintCount')>()
  return { ...real, pictureEnds: vi.fn(real.pictureEnds), paintOf: vi.fn(real.paintOf) }
})
vi.mock('./photoSize', async (original) => {
  const real = await original<typeof import('./photoSize')>()
  return { ...real, sizeOfPhoto: vi.fn(real.sizeOfPhoto), photoRead: vi.fn(real.photoRead) }
})
vi.mock('./textCount', async (original) => {
  const real = await original<typeof import('./textCount')>()
  return { ...real, brokenBound: vi.fn(real.brokenBound) }
})
vi.mock('../files/base64', async (original) => {
  const real = await original<typeof import('../files/base64')>()
  return { ...real, bytesOfPayload: vi.fn(real.bytesOfPayload) }
})

/** Whatever reads the body of an address or the text of its picture. */
const READERS = [pictureEnds, sizeOfPhoto, photoRead, bytesOfPayload, brokenBound, paintOf]

/** How often a reader was asked since the case began. */
const readings = (): number => READERS.reduce((sum, reader) => sum + vi.mocked(reader).mock.calls.length, 0)

/** How often a picture's text was counted since the case began: once for each verdict that is reckoned. */
const reckonings = (): number => vi.mocked(brokenBound).mock.calls.length

/** The longest address that is read: three characters for each byte of a picture of 8 MB, behind a head of 1,024. */
const LONGEST = 3 * 8 * 1024 * 1024 + 1_024

const HEAD = 'data:image/svg+xml;base64,'

/** The address of a picture's text in base64 with blanks behind it, so many characters in all: a browser takes the blanks off. */
function paddedTo(length: number, text: string): string {
  const address = `${HEAD}${btoa(text)}`
  return `${address}${' '.repeat(length - address.length)}`
}

/** A photo with so many letters behind it that its address is longer than a picture can need. */
const LONG_PHOTO = `${PNG_ADDRESS.replace(/=+$/, '')}${'A'.repeat(LONGEST)}`

/** An honest picture that no other case asks for. */
const honest = (name: string): string => `${HONEST}<!-- ${name} -->`

beforeEach(() => {
  for (const reader of READERS) vi.mocked(reader).mockClear()
})

describe('an address that is longer than a picture can need', () => {
  it('is 25,166,848 characters and one more', () => {
    expect(LONGEST).toBe(25_166_848)
  })

  it.each([
    ['an SVG picture with blanks behind its base64', paddedTo(LONGEST + 1, HONEST), 'too-long'],
    ['an SVG picture with a long word in its head', `data:image/svg+xml;${'x'.repeat(LONGEST)};base64,${btoa(HONEST)}`, 'too-long'],
    ['an SVG picture under capital letters, behind a blank', ` DATA:Image/SVG+XML;BASE64,${btoa(HONEST)}${' '.repeat(LONGEST)}`, 'too-long'],
    ['a photo with letters behind it', LONG_PHOTO, 'photo-too-long'],
    ['an address that is no picture in itself', `https://other-place.example/${'a'.repeat(LONGEST)}`, 'photo-too-long'],
    ['an SVG picture whose type stands behind more blanks than a head is long', `${' '.repeat(1_024)}${paddedTo(LONGEST, HONEST)}`, 'photo-too-long'],
  ])('is refused as too long, as an SVG picture where its head names one and else as a photo, and nothing of it is read: %s', (_, address, bound) => {
    expect(brokenAddress(address)).toBe(bound)
    expect(readings()).toBe(0)
  })

  it('is said as a photo where its head names no SVG picture: a smaller copy is the way out, never a PNG of it', () => {
    const bound = brokenAddress(LONG_PHOTO)
    expect(notDrawnSays(bound ? [bound] : [], 'of the drawing')).toBe('1 picture of the drawing is not drawn: it is larger than 8 MB. Replace it with a smaller copy.')
    expect(bound && notRead('"image"', bound)).toBe('"image" was not read: it is larger than 8 MB. Crop it, or save it smaller, and add it again.')
  })

  it('is said apart from an SVG picture beside it, and as one with a photo of too many pixels: each kind with its own way out', () => {
    expect(notDrawnSays(['photo-too-long', 'too-long'], 'of the drawing')).toBe(
      '2 pictures of the drawing are not drawn. The first: it is larger than 8 MB. Replace each photo with a smaller copy. Replace each other picture with a PNG of it.',
    )
    expect(notDrawnSays(['too-many-pixels', 'photo-too-long'], 'of the drawing')).toBe(
      '2 pictures of the drawing are not drawn. The first: it may unpack to more than 120 million pixels. Replace each with a smaller copy.',
    )
  })

  it('is said as a picture that is larger than its bound', () => {
    const bound = brokenAddress(paddedTo(LONGEST + 1, HONEST))
    expect(notDrawnSays(bound ? [bound] : [], 'of the drawing')).toBe('1 picture of the drawing is not drawn: it is larger than 8 MB. Replace it with a PNG of it.')
    expect(bound && notRead('"image"', bound)).toBe('"image" was not read: it is larger than 8 MB. Save a simpler copy of it from a drawing tool, or save it as a PNG.')
  })

  it('is read as before where it is as long as the bound: an honest picture is taken, and one of too many elements is counted', () => {
    expect(brokenAddress(paddedTo(LONGEST, honest('at the bound')))).toBeNull()
    expect(brokenAddress(paddedTo(LONGEST, TOO_MANY))).toBe('too-many')
    expect(reckonings()).toBe(2)
  })

  it('is not kept: asked again, it is refused again without a reading', () => {
    const address = paddedTo(LONGEST + 1, honest('asked twice'))
    expect([brokenAddress(address), brokenAddress(address)]).toEqual(['too-long', 'too-long'])
    expect(readings()).toBe(0)
  })
})

describe('the verdicts that the count remembers', () => {
  const picture = (at: number): string => `${HEAD}${btoa(honest(`one of many ${at}`))}`

  it('are those of the 32 addresses that were used last: one that was asked for again stays, and the one used longest ago is reckoned again', () => {
    for (let at = 0; at < 32; at += 1) brokenAddress(picture(at))
    brokenAddress(picture(0))
    brokenAddress(picture(32))
    const before = reckonings()
    expect(before).toBe(33)
    expect(brokenAddress(picture(0))).toBeNull()
    expect(reckonings()).toBe(before)
    expect(brokenAddress(picture(1))).toBeNull()
    expect(reckonings()).toBe(before + 1)
  })

  it('hold 64,000,000 characters of addresses at the most: of three addresses of 24 million characters the first goes, and is reckoned again to the same verdict', () => {
    const first = paddedTo(24_000_000, TOO_MANY.replace('<g/>', '<g/><!-- long -->'))
    const second = paddedTo(24_000_000, honest('long 2'))
    const third = paddedTo(24_000_000, honest('long 3'))
    expect([first, second, third].map(brokenAddress)).toEqual(['too-many', null, null])
    const before = reckonings()
    expect([second, third].map(brokenAddress)).toEqual([null, null])
    expect(reckonings()).toBe(before)
    expect(brokenAddress(first)).toBe('too-many')
    expect(reckonings()).toBe(before + 1)
  })

  it('count an address that holds a letter past Latin-1 as twice its length: of two such addresses of 24 million characters the first goes, and is reckoned again', () => {
    /** A picture's text written out, with an arrow in a comment of it, under an address of 24 million characters: blanks stand behind it. */
    const withAnArrow = (name: string): string => {
      const address = `data:image/svg+xml,${encodeURIComponent(`${honest(name)}<!-- `)}→${encodeURIComponent(' -->')}`
      return `${address}${' '.repeat(24_000_000 - address.length)}`
    }
    const [first, second] = [withAnArrow('wide 1'), withAnArrow('wide 2')]
    const verdicts = [first, second].map(brokenAddress)
    const before = reckonings()
    expect(before).toBe(2)
    expect(brokenAddress(second)).toBe(verdicts[1])
    expect(reckonings()).toBe(before)
    expect(brokenAddress(first)).toBe(verdicts[0])
    expect(reckonings()).toBe(before + 1)
  })
})
