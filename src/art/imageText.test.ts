import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FILE_LIMITS } from '../files/limits'
import { boundsBrokenIn, brokenAddress, brokenBytes, brokenFile, bytesOfSvgAddress, drawnAddress, imageRefused, isSvgType, notDrawnSays, notRead, refusedBound } from './imageText'
import { drawingWith } from './testing/drawingWith'
import { DECLARES, HONEST, PNG_ADDRESS, svgAddress, TOO_DEEP, TOO_MANY, wideBytes } from './testing/madePictures'
import { BOUND_BROKEN, brokenBound } from './textCount'

vi.mock('./textCount', async (original) => {
  const real = await original<typeof import('./textCount')>()
  return { ...real, brokenBound: vi.fn(real.brokenBound) }
})

const counted = vi.mocked(brokenBound)

/** A picture in a box of ten units. */
const svg10 = (inside: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${inside}</svg>`

beforeEach(() => {
  counted.mockClear()
})

describe('the type that a browser reads with its XML parser', () => {
  it.each(['image/svg+xml', 'IMAGE/SVG+XML', 'image/svg+xml;charset=utf-8', ' image/svg+xml ;base64', 'image/sv\tg+x\nml'])('is an SVG picture: %j', (type) => {
    expect(isSvgType(type)).toBe(true)
  })

  it.each(['', 'image/png', 'image/svg', 'image/svg+xmlx', 'image/sv g+xml', 'text/xml', 'application/octet-stream'])('is none: %j', (type) => {
    expect(isSvgType(type)).toBe(false)
  })
})

describe('the bound that the picture of an address breaks', () => {
  it.each([
    ['more elements than the count allows', TOO_MANY, 'too-many'],
    ['elements deeper than the count allows', TOO_DEEP, 'too-deep'],
    ['a DOCTYPE that declares more than plain texts', DECLARES, 'declares'],
    ['an honest picture', HONEST, null],
  ] as const)('%s, written in base64', (_, text, bound) => {
    expect(brokenAddress(svgAddress(text))).toBe(bound)
  })

  it('reads the type whatever follows it, and capital letters as small ones', () => {
    expect(brokenAddress(`data:image/svg+xml;charset=utf-8;base64,${btoa(TOO_MANY)}`)).toBe('too-many')
    expect(brokenAddress(`  DATA:Image/SVG+XML;BASE64,${btoa(TOO_MANY)}`)).toBe('too-many')
  })

  it('reads a text written with percent signs, and one written as it is', () => {
    expect(brokenAddress(`data:image/svg+xml,${encodeURIComponent(TOO_MANY)}`)).toBe('too-many')
    expect(brokenAddress(`data:image/svg+xml;utf8,${TOO_DEEP}`)).toBe('too-deep')
    expect(brokenAddress(`data:image/svg+xml,${encodeURIComponent(HONEST)}`)).toBeNull()
  })

  it('reads base64 that is itself written with percent signs', () => {
    const written = Array.from(btoa(TOO_MANY), (letter) => `%${letter.charCodeAt(0).toString(16)}`).join('')
    expect(brokenAddress(`data:image/svg+xml;base64,${written}`)).toBe('too-many')
  })

  it('takes the breaks out of an address as a browser does: an element whose name follows a line break is counted', () => {
    expect(brokenAddress(`data:image/svg+xml,${TOO_MANY.replaceAll('<g', '<\n\tg')}`)).toBe('too-many')
    expect(brokenAddress(`data:image/svg+xml;ba\nse64,${btoa(TOO_MANY)}`)).toBe('too-many')
  })

  it.each([
    ['little end first, with its mark', true, true],
    ['big end first, with its mark', false, true],
    ['little end first, with no mark', true, false],
    ['big end first, with no mark', false, false],
  ])('counts a text of two bytes a letter as a browser reads it: %s', (_, little, mark) => {
    expect(brokenAddress(svgAddress(wideBytes(TOO_MANY, little, mark)))).toBe('too-many')
    expect(brokenAddress(svgAddress(wideBytes(HONEST, little, mark)))).toBeNull()
  })

  it('answers a picture that is no SVG from its first letters: nothing of it is counted', () => {
    expect(brokenAddress(PNG_ADDRESS)).toBeNull()
    expect(brokenAddress(`data:image/jpeg;base64,${btoa(TOO_MANY)}`)).toBeNull()
    expect(brokenAddress('blob:http://127.0.0.1/5f0c')).toBeNull()
    expect(counted).not.toHaveBeenCalled()
  })

  it('counts an address once, however often it is asked', () => {
    const address = svgAddress(`${TOO_MANY}<!-- once -->`)
    expect([brokenAddress(address), brokenAddress(address), brokenAddress(`${address}`)]).toEqual(['too-many', 'too-many', 'too-many'])
    expect(counted).toHaveBeenCalledTimes(1)
  })

  it('counts nothing of a picture with more bytes than a picture may have', () => {
    const long = svgAddress(`<svg xmlns="http://www.w3.org/2000/svg">${' '.repeat(FILE_LIMITS.pictureBytes)}</svg>`)
    expect(brokenAddress(long)).toBe('too-long')
    expect(brokenBytes(new Uint8Array(FILE_LIMITS.pictureBytes + 1))).toBe('too-long')
    expect(counted).not.toHaveBeenCalled()
  })

  it.each([
    ['a view', '#svgView(viewBox(0,0,450000,450000))'],
    ['a part', '#x'],
  ])('hides what a browser draws of an address that names %s of its picture behind a "#", however it is written', (_, behind) => {
    expect(brokenAddress(`${svgAddress(HONEST)}${behind}`)).toBe('hidden')
    expect(brokenAddress(`data:image/svg+xml,${encodeURIComponent(HONEST)}${behind}`)).toBe('hidden')
    expect(drawnAddress(`${svgAddress(HONEST)}${behind}`)).toBeUndefined()
  })

  it('reads an address to a "#" that nothing follows, as a browser does: its picture is counted, not let by unread', () => {
    expect(brokenAddress(`${svgAddress(TOO_MANY)}#`)).toBe('too-many')
    expect(brokenAddress(`${svgAddress(HONEST)}# `)).toBeNull()
    expect(brokenAddress(svgAddress(HONEST))).toBeNull()
  })

  it('hides a picture that holds another by an address with a view behind it: the dashes of the picture inside are measured in the box that the view says', () => {
    const inner = svgAddress(svg10('<g fill="none" stroke="red" stroke-dasharray="1"><rect width="100%" height="100%"/></g>'))
    const holding = (address: string): Uint8Array => new TextEncoder().encode(svg10(`<image href="${address}"/>`))
    expect(brokenBytes(holding(inner))).toBeNull()
    expect(brokenBytes(holding(`${inner}#svgView(viewBox(0,0,450000,450000))`))).toBe('hidden')
  })

  it('holds an address that is no base64 for no picture: a browser draws nothing of it', () => {
    expect(brokenAddress('data:image/svg+xml;base64,<svg>')).toBeNull()
  })
})

describe('the bytes of the picture that an address holds', () => {
  it('are the same for one text written as base64 and written out with its escapes', () => {
    const text = new TextEncoder().encode(HONEST)
    expect(bytesOfSvgAddress(svgAddress(HONEST))).toEqual(text)
    expect(bytesOfSvgAddress(`data:image/svg+xml,${encodeURIComponent(HONEST)}`)).toEqual(text)
  })

  it('are none where the address holds no SVG picture, or holds one whose base64 cannot be read', () => {
    expect(bytesOfSvgAddress(PNG_ADDRESS)).toBeNull()
    expect(bytesOfSvgAddress('data:image/svg+xml;base64,@@@')).toBeNull()
    expect(bytesOfSvgAddress(`data:image/svg+xml;base64,\ufeff${btoa(HONEST)}`)).toBeNull()
  })
})

describe('the bound that a picture file breaks', () => {
  const file = (text: BlobPart, type: string) => new Blob([text], { type })

  it('counts an SVG file once, however often it is asked', async () => {
    const made = file(TOO_MANY, 'image/svg+xml')
    const read = vi.spyOn(made, 'arrayBuffer')
    expect(await brokenFile(made)).toBe('too-many')
    expect(await brokenFile(made)).toBe('too-many')
    expect(read).toHaveBeenCalledTimes(1)
    expect(counted).toHaveBeenCalledTimes(1)
  })

  it('reads no byte of a file that is no SVG picture', async () => {
    const png = file(TOO_MANY, 'image/png')
    const read = vi.spyOn(png, 'arrayBuffer')
    expect(await brokenFile(png)).toBeNull()
    expect(read).not.toHaveBeenCalled()
  })

  it('counts a file by the type it is handed on with, where its own says nothing', async () => {
    expect(await brokenFile(file(TOO_DEEP, ''), 'image/svg+xml')).toBe('too-deep')
    expect(await brokenFile(file(TOO_DEEP, ''))).toBeNull()
  })

  it('counts a file of two bytes a letter as a browser reads it', async () => {
    expect(await brokenFile(file(wideBytes(TOO_MANY, true, true) as Uint8Array<ArrayBuffer>, 'image/svg+xml'))).toBe('too-many')
  })

  it('passes an honest SVG file', async () => {
    expect(await brokenFile(file(HONEST, 'image/svg+xml;charset=utf-8'))).toBeNull()
  })

  it('reads no byte of a file with more bytes than a picture may have', async () => {
    const long = file(new Uint8Array(FILE_LIMITS.pictureBytes + 1), 'image/svg+xml')
    const read = vi.spyOn(long, 'arrayBuffer')
    expect(await brokenFile(long)).toBe('too-long')
    expect(read).not.toHaveBeenCalled()
  })
})

describe('what is said of a picture that was not taken as an image', () => {
  it.each(Object.entries(BOUND_BROKEN))('ends as the reader of SVG pictures ends its sentence: %s', (bound, why) => {
    expect(notRead('“scribble.svg”', bound as keyof typeof BOUND_BROKEN)).toBe(`“scribble.svg” was not read: ${why}. Save a simpler copy of it from a drawing tool, or save it as a PNG.`)
  })

  it('names the bound of bytes', () => {
    expect(notRead('That picture', 'too-long')).toBe('That picture was not read: it is larger than 8 MB. Save a simpler copy of it from a drawing tool, or save it as a PNG.')
  })

  it('finds the bound in the error of a door, and none in any other error', () => {
    expect(refusedBound(imageRefused('too-deep'))).toBe('too-deep')
    expect(refusedBound(new Error('The picture is empty'))).toBeNull()
    expect(refusedBound(new Error('too many', { cause: 'too many pixels' }))).toBeNull()
    expect(refusedBound('too-many')).toBeNull()
  })
})

describe('a picture that a drawing already holds', () => {
  it('may be drawn by its address where it is within the bounds, and by none where it is not', () => {
    expect(drawnAddress(PNG_ADDRESS)).toBe(PNG_ADDRESS)
    expect(drawnAddress(svgAddress(HONEST))).toBe(svgAddress(HONEST))
    expect(drawnAddress(svgAddress(TOO_DEEP))).toBeUndefined()
    expect(drawnAddress(undefined)).toBeUndefined()
  })

  it('is found in a drawing with the bound that it breaks', () => {
    expect(boundsBrokenIn(drawingWith(svgAddress(TOO_MANY), PNG_ADDRESS, svgAddress(HONEST), svgAddress(DECLARES)))).toEqual(['too-many', 'declares'])
    expect(boundsBrokenIn(drawingWith(PNG_ADDRESS))).toEqual([])
  })

  it('is said once: one picture with its bound, several by their number, none with nothing', () => {
    expect(notDrawnSays(['too-deep'], 'in it')).toBe('1 picture in it is not drawn: its elements stand more than 500 deep, one in the other. Replace it with a PNG of it.')
    expect(notDrawnSays(['too-deep', 'too-long', 'declares'], 'of the drawing')).toBe('3 pictures of the drawing are not drawn. The first: its elements stand more than 500 deep, one in the other. Replace each with a PNG of it.')
    expect(notDrawnSays([], 'in it')).toBe('')
  })
})
