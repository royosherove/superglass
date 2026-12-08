// @vitest-environment jsdom
import { inflateSync } from 'node:zlib'
import type { jsPDF } from 'jspdf'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Packed } from '../art/drawn'
import { encodePng } from './flat/artRaster'
import { bytesToBase64, dataUrlBytes } from './flat/fonts'
import { handsOnPixels, namesImagesByAddress, placesStandIns, standInsOf } from './pdfPixels'

/** The stand-ins of a PDF's pictures as pixels, and the document's own way with them (./pdfPixels.ts), apart from a PDF. */

afterEach(() => {
  vi.restoreAllMocks()
})

/** The next PDF draws this number for its stand-ins. */
function theNextPdfDraws(number: number): void {
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((numbers) => {
    new Uint32Array((numbers as Uint32Array).buffer)[0] = number
    return numbers
  })
}

/** The address of a PNG of one pixel of these four bytes, as the app writes one. */
const ofOnePixel = async (...pixel: number[]): Promise<string> => `data:image/png;base64,${bytesToBase64(await encodePng({ width: 1, height: 1, data: new Uint8ClampedArray(pixel) }))}`

/** Where the packed rows of a PNG of one chunk of them begin: behind its eight bytes of a PNG, its head of 25 bytes, and the length and the name of the chunk. */
const ROWS_AT = 41

/** The four bytes of the pixel of a stand-in: its one row unpacked, behind the byte that says how the row is written. */
function pixelOf(standIn: string): number[] {
  const png = dataUrlBytes(standIn)
  const packed = new DataView(png.buffer).getUint32(ROWS_AT - 8)
  return [...inflateSync(png.subarray(ROWS_AT, ROWS_AT + packed))].slice(1)
}

/** Packed pixels of a size: what a room hands over, of bytes that nothing unpacks. */
const packedAt = (width: number, height: number): Packed => ({ width, height, natural: { width, height }, colours: new ArrayBuffer(8), mask: null })

describe('the stand-ins of a PDF', () => {
  it('are PNGs of one pixel whose four bytes are the numbers that follow the one drawn for the PDF, the see-through byte too', async () => {
    theNextPdfDraws(0x01020304)
    const standIns = await standInsOf(3, [])
    expect(standIns.map(pixelOf)).toEqual([
      [1, 2, 3, 4],
      [1, 2, 3, 5],
      [1, 2, 3, 6],
    ])
  })

  it('wrap at the last number of 32 bits', async () => {
    theNextPdfDraws(0xffffffff)
    expect((await standInsOf(2, [])).map(pixelOf)).toEqual([
      [255, 255, 255, 255],
      [0, 0, 0, 0],
    ])
  })

  it('are drawn anew for each PDF: two PDFs of the same pictures share no stand-in', async () => {
    const [one, other] = [await standInsOf(4, []), await standInsOf(4, [])]
    expect(new Set([...one, ...other]).size).toBe(8)
  })

  it.each([
    ['as the app writes it', (address: string) => address],
    ['under another type', (address: string) => address.replace('image/png', 'image/jpeg')],
    ['with its body broken by blanks, which the converter takes out', (address: string) => address.replace(/(.{20})/g, '$1 ')],
  ])('pass over a number whose stand-in a picture beside them holds byte for byte, %s', async (_, written) => {
    theNextPdfDraws(7)
    const standIns = await standInsOf(2, [written(await ofOnePixel(0, 0, 0, 8)), 'https://other-place.example/a.png', 'data:image/png;base64,%%%'])
    expect(standIns.map(pixelOf)).toEqual([
      [0, 0, 0, 7],
      [0, 0, 0, 9],
    ])
  })

  it('read nothing of a picture beside them that is longer than a stand-in, past its first letter too many', async () => {
    const read: number[] = []
    const long = `data:image/png;base64,${'A'.repeat(4000)}`
    const charCodeAt = String.prototype.charCodeAt
    vi.spyOn(String.prototype, 'charCodeAt').mockImplementation(function (this: string, at: number) {
      if (this.length === 4000) read.push(at)
      return charCodeAt.call(this, at)
    })
    await standInsOf(1, [long])
    vi.restoreAllMocks()
    expect(Math.max(...read)).toBe(172)
  })
})

/** What a stood-in document is handed as an image, in the library's own places: the image, then a format or at once the place, the size, and the name. */
type Handed = unknown[]

/**
 * A document of the PDF's library as far as this file reaches into it: its taking of an image, which answers what
 * reaches the library, and its way with a PNG, which answers `'the library’s'`. `named` answers the name under
 * which an image that comes as the converter hands one reaches the library.
 */
function documentOf(): { pdf: jsPDF; takes: (...image: Handed) => Handed; named: (address: string) => unknown; way: (data: Uint8Array, name?: unknown) => unknown } {
  const document = {
    addImage: (...image: Handed): Handed => image,
    processPNG: (..._image: unknown[]): unknown => 'the library’s',
    __addimage__: { arrayBufferToBinaryString: (bytes: ArrayBuffer) => `${bytes.byteLength} bytes` },
  }
  const takes = (...image: Handed): Handed => document.addImage(...image)
  return { pdf: document as unknown as jsPDF, takes, named: (address) => takes(address, '', 0, 0, 1, 1)[6], way: (data, name) => document.processPNG(data, 0, name) }
}

describe('the names that a document gives its images', () => {
  it('are by the address of an image that comes without a name: one address has one name, two addresses have two, and a name is a count', async () => {
    const { pdf, named } = documentOf()
    namesImagesByAddress(pdf)
    const [one, other] = [await ofOnePixel(1, 1, 1, 1), await ofOnePixel(2, 2, 2, 2)]

    expect([named(one), named(other), named(one)]).toEqual(['image 1', 'image 2', 'image 1'])
  })

  it('are by the address whole: two addresses of ten million letters that differ in the last letter alone have two names', () => {
    const { pdf, named } = documentOf()
    namesImagesByAddress(pdf)
    const long = `data:image/png;base64,${'A'.repeat(10_000_000)}`

    expect([named(`${long}A`), named(`${long}B`), named(`${long}A`)]).toEqual(['image 1', 'image 2', 'image 1'])
  })

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['empty', ''],
  ])('take the place of a name that is %s, which the library would reckon of the bytes', async (_, noName) => {
    const { pdf, takes } = documentOf()
    namesImagesByAddress(pdf)

    expect(takes(await ofOnePixel(1, 1, 1, 1), 'PNG', 0, 0, 1, 1, noName, 'FAST')).toEqual([await ofOnePixel(1, 1, 1, 1), 'PNG', 0, 0, 1, 1, 'image 1', 'FAST'])
  })

  it('stand in the sixth place where an image comes without a format', async () => {
    const { pdf, takes } = documentOf()
    namesImagesByAddress(pdf)

    expect(takes(await ofOnePixel(1, 1, 1, 1), 0, 0, 1, 1)[5]).toBe('image 1')
  })

  it('leave an image that comes with a name its own, and an image that comes as bytes to the library', async () => {
    const { pdf, takes } = documentOf()
    namesImagesByAddress(pdf)
    const bytes = dataUrlBytes(await ofOnePixel(1, 1, 1, 1))

    expect(takes(await ofOnePixel(1, 1, 1, 1), 'PNG', 0, 0, 1, 1, 'its own')[6]).toBe('its own')
    expect(takes(bytes, 'PNG', 0, 0, 1, 1)).toEqual([bytes, 'PNG', 0, 0, 1, 1])
  })

  it('leave the name 0 its own: the library takes it for a name', async () => {
    const { pdf, takes } = documentOf()
    namesImagesByAddress(pdf)

    expect(takes(await ofOnePixel(1, 1, 1, 1), 'PNG', 0, 0, 1, 1, 0)[6]).toBe(0)
  })

  it('are counted by each document for itself: two documents that are handed images in turn share no table', async () => {
    const [one, other] = [documentOf(), documentOf()]
    namesImagesByAddress(one.pdf)
    namesImagesByAddress(other.pdf)
    const [first, second] = [await ofOnePixel(1, 1, 1, 1), await ofOnePixel(2, 2, 2, 2)]

    expect([one.named(first), other.named(second), one.named(second), other.named(first)]).toEqual(['image 1', 'image 1', 'image 2', 'image 2'])
  })
})

describe('a document’s own way with a PNG', () => {
  it('hands on the packed parts for the image that the document named as a stand-in of its PDF, and leaves every other PNG to the library: the stand-in’s very bytes under another name too', async () => {
    const [standIn] = await standInsOf(1, [])
    const { pdf, named, way } = documentOf()
    namesImagesByAddress(pdf)
    handsOnPixels(pdf, new Map([[standIn, packedAt(234, 117)]]))

    expect(way(dataUrlBytes(standIn), named(standIn))).toMatchObject({ data: '8 bytes', sMask: undefined, width: 234, height: 117 })
    expect(way(dataUrlBytes(await ofOnePixel(9, 9, 9, 9)), named(await ofOnePixel(9, 9, 9, 9)))).toBe('the library’s')
    expect(way(dataUrlBytes(standIn), named(standIn.replace('image/png', 'image/x-png')))).toBe('the library’s')
    expect(way(dataUrlBytes(standIn))).toBe('the library’s')
  })

  it('reads nothing of a PNG to tell a stand-in: an image is told by its name alone', async () => {
    const [standIn] = await standInsOf(1, [])
    const { pdf, named, way } = documentOf()
    namesImagesByAddress(pdf)
    handsOnPixels(pdf, new Map([[standIn, packedAt(4, 4)]]))
    const read: PropertyKey[] = []
    const watched = (bytes: Uint8Array): Uint8Array =>
      new Proxy(bytes, {
        get(target, key) {
          read.push(key)
          return Reflect.get(target, key)
        },
      })

    expect(way(watched(dataUrlBytes(standIn)), named(standIn))).toMatchObject({ width: 4, height: 4 })
    expect(way(watched(new Uint8Array(129)), named(await ofOnePixel(9, 9, 9, 9)))).toBe('the library’s')
    expect(read).toEqual([])
  })
})

describe('the place of a stand-in in a drawing that the document converts', () => {
  /** The box of the one image of a drawing after its stand-in was given the place of a picture that was packed at a size. */
  async function placed(box: string, packed: Packed): Promise<{ x: number; y: number; width: number; height: number; fit: string | null }> {
    const [standIn] = await standInsOf(1, [])
    const { pdf } = documentOf()
    handsOnPixels(pdf, new Map([[standIn, packed]]))
    const drawing = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><image xlink:href="${standIn}" ${box}/></svg>`, 'image/svg+xml').documentElement
    placesStandIns(drawing, pdf)
    const image = drawing.querySelector('image') as Element
    const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((side) => Number(image.getAttribute(side)))
    return { x, y, width, height, fit: image.getAttribute('preserveAspectRatio') }
  }

  it('is the middle of a box of other proportions than the picture, as large as fits: a square picture in a wide box', async () => {
    expect(await placed('x="10" y="20" width="200" height="100"', packedAt(600, 600))).toEqual({ x: 60, y: 20, width: 100, height: 100, fit: 'none' })
  })

  it('is the whole box where the box is the picture’s own: a picture of 4 by 400 that a room packed at 2 by 154 keeps its proportions, and is not drawn a quarter short', async () => {
    expect(await placed('x="10" y="20" width="0.8" height="80"', packedAt(2, 154))).toEqual({ x: 10, y: 20, width: 0.8, height: 80, fit: 'none' })
  })

  it('is the whole box of a picture whose shorter side is less than a pixel and was packed as one: 1 by 20,000 at 1 by 48', async () => {
    expect(await placed('x="0" y="0" width="0.004" height="80"', packedAt(1, 48))).toEqual({ x: 0, y: 0, width: 0.004, height: 80, fit: 'none' })
  })
})
