/*
 * How a PDF holds the pixels that a frame drew of an SVG picture and packed (`packedApart` of src/art/drawn.ts).
 *
 * The PDF's library takes an image as a file: handed a PNG it unpacks it, splits it and packs it again, in one task
 * of the page for each picture. So the packed parts do not go to it as a picture. The drawing's text holds a
 * stand-in in the picture's place: a PNG of one pixel whose four bytes are a number of this PDF's own. The
 * library looks up the way that takes a PNG on the document itself: this document's way hands the packed parts on
 * for a stand-in, as the image and its mask, and calls the library's for every other PNG. The page unpacks nothing.
 *
 * The document names each image by its address (`namesImagesByAddress`), and tells a stand-in by the name that it
 * gave it: so a photo that held a stand-in's bytes would be that stand-in's picture. No file can hold them
 * beforehand: the numbers follow one that is drawn for each making of a PDF, and a number whose stand-in a photo of
 * the PDF's drawings holds all the same is passed over.
 */

import type { jsPDF } from 'jspdf'
import type { Packed } from '../art/drawn'
import { encodePng } from './flat/artRaster'
import { bytesToBase64, dataUrlBytes } from './flat/fonts'

/** The head of a stand-in's address. */
const PNG_HEAD = 'data:image/png;base64,'

/** No stand-in is longer than this in bytes: a picture of more is read no further for one (`standInHeldBy`). */
const STAND_IN_AT_MOST = 128

/** The most letters of base64 that write a stand-in. */
const LETTERS_AT_MOST = Math.ceil(STAND_IN_AT_MOST / 3) * 4

/** The stand-in of a number: the address of a PNG of one pixel whose four bytes, the see-through one too, are that number. */
async function standInOf(number: number): Promise<string> {
  const pixel = new Uint8ClampedArray([number >>> 24, (number >>> 16) & 255, (number >>> 8) & 255, number & 255])
  return PNG_HEAD + bytesToBase64(await encodePng({ width: 1, height: 1, data: pixel }))
}

/**
 * The stand-in whose bytes a picture holds, by the picture's address as a flat drawing writes it: the bytes are told
 * as the document's own way tells them. Nothing for a picture of more letters than write a stand-in (a body is read
 * with its blanks taken out, as the converter reads one; the count stops at the first letter too many), and for a
 * body that is no base64: the converter hands the document no PNG out of such a one.
 */
function standInHeldBy(address: string): string | null {
  const body = address.slice(address.indexOf(',') + 1)
  let letters = 0
  for (let at = 0; at < body.length; at += 1) if (body.charCodeAt(at) > 0x20 && (letters += 1) > LETTERS_AT_MOST) return null
  try {
    return PNG_HEAD + bytesToBase64(dataUrlBytes(address))
  } catch {
    return null
  }
}

/**
 * The stand-ins of the pictures that go into one PDF as pixels, one for each of `pictures`. The document tells an
 * image by its address: no two pictures of a PDF share a stand-in, and one picture on several shapes and pages is
 * one image in the file. Their numbers follow one another from a number of 32 bits that is drawn for this making,
 * so nobody writes a stand-in before the PDF is made; and a number whose stand-in one of `beside` holds byte for
 * byte (the addresses that the PDF's drawings write for their other pictures) is passed over: the converter hands
 * the document a photo under the address of its bytes, so no photo of the drawing comes under a stand-in's. A pixel
 * holds the last 32 bits of a number, so the numbers wrap, and far fewer are passed over than there are.
 */
export async function standInsOf(pictures: number, beside: readonly string[]): Promise<string[]> {
  const held = new Set(beside.map(standInHeldBy))
  const standIns: string[] = []
  for (let number = crypto.getRandomValues(new Uint32Array(1))[0]; standIns.length < pictures; number += 1) {
    const standIn = await standInOf(number)
    if (!held.has(standIn)) standIns.push(standIn)
  }
  return standIns
}

/**
 * What this file reaches for in a document of the PDF's library, which its typings do not name: the taking of an
 * image by the library's own places (the image first; its name sixth where the second is a number, else seventh),
 * the way that takes a PNG, which the library looks up on the document for each image that it does not hold yet
 * and hands the image's name, and the library's own writing of bytes as its text of one letter a byte.
 */
interface TakesImages {
  addImage: (this: TakesImages, ...image: unknown[]) => unknown
  processPNG: (this: TakesImages, data: Uint8Array, index: number, name: string, ...rest: unknown[]) => unknown
  __addimage__: { arrayBufferToBinaryString: (bytes: ArrayBuffer) => string }
}

/** The names that a document has given its images, by their addresses: a table lives and ends with its document. */
const namedBy = new WeakMap<jsPDF, Map<string, string>>()

/**
 * The name of an image in a document, by its address: the same address has the same name and two addresses have
 * two. A name is a count: an address may be megabytes, and the library holds each name beside its image.
 */
function nameIn(pdf: jsPDF, address: string): string {
  const names = namedBy.get(pdf) ?? new Map<string, string>()
  namedBy.set(pdf, names)
  const name = names.get(address) ?? `image ${names.size + 1}`
  names.set(address, name)
  return name
}

/**
 * Makes a document name its images itself. The library names an image that comes without a name by a number of 32
 * bits that it reckons of the image's bytes, and draws in its place the image that the document already holds under
 * that name: two pictures that it reckons alike were one image, the first drawn in the place of the second. So an
 * image that comes as an address without a name takes its name by that address (`nameIn`): the same address is the
 * same image, once in the file, and two addresses are two images, whatever the library reckons. No name is what
 * the library takes for none (undefined, null, an empty text): a caller's name 0 stays its own. An image that
 * comes otherwise (bytes, an element, the library's options) is the library's as before: the app and the converter
 * hand a document addresses alone.
 */
export function namesImagesByAddress(pdf: jsPDF): void {
  const document = pdf as unknown as TakesImages
  const library = document.addImage
  document.addImage = function (...image) {
    const name = typeof image[1] === 'number' ? 5 : 6
    if (typeof image[0] === 'string' && (image[name] ?? '') === '') image[name] = nameIn(pdf, image[0])
    return library.apply(this, image)
  }
}

/**
 * A document of the PDF's library as the app makes each of its own: landscape pages of `width` by `height` points,
 * packed, whose images the document names itself (`namesImagesByAddress`). Every PDF of the app is made here, so
 * that none is left to the library's names: rows hold that each source which loads the library hands its class
 * to this maker and uses it for nothing else, and that no other source names the library but for its types
 * (./pdfPixels.makers.test.ts).
 */
export function newPdfDocument(JsPdf: typeof jsPDF, width: number, height: number): jsPDF {
  const pdf = new JsPdf({ orientation: 'landscape', unit: 'pt', format: [width, height], compress: true, putOnlyUsedFonts: true })
  namesImagesByAddress(pdf)
  return pdf
}

/** The packed pixels that a document hands on, by their stand-ins. */
const handedOnBy = new WeakMap<jsPDF, ReadonlyMap<string, Packed>>()

/**
 * Gives a document that names its images by their addresses its own way with a PNG: for the image that it named
 * as a stand-in of `pixels` it answers the packed colours as the image and the packed mask, where there is one, as
 * its mask, both as they came (a stream of the bytes of each row and no more: predictor 1); any other PNG is the
 * library's. No byte of a PNG is read to tell which it is.
 */
export function handsOnPixels(pdf: jsPDF, pixels: ReadonlyMap<string, Packed>): void {
  if (pixels.size === 0) return
  handedOnBy.set(pdf, pixels)
  const packedBy = new Map([...pixels].map(([standIn, packed]) => [nameIn(pdf, standIn), packed]))
  const document = pdf as unknown as TakesImages
  const library = document.processPNG
  document.processPNG = function (data, index, name, ...rest) {
    const packed = packedBy.get(name)
    if (packed === undefined) return library.call(this, data, index, name, ...rest)
    const { arrayBufferToBinaryString: asText } = this.__addimage__
    return {
      data: asText(packed.colours),
      sMask: packed.mask === null ? undefined : asText(packed.mask),
      width: packed.width,
      height: packed.height,
      colorSpace: 'DeviceRGB',
      bitsPerComponent: 8,
      filter: 'FlateDecode',
      decodeParameters: `/Predictor 1 /Colors 3 /BitsPerComponent 8 /Columns ${packed.width}`,
      predictor: 1,
      index,
      alias: name,
    }
  }
}

/** A box by its sides, in the units of a drawing or in pixels. */
interface Sides {
  width: number
  height: number
}

/**
 * The box that a picture's image fills within the box of its place in a drawing. A room packs whole pixels, and a
 * side of less than one pixel as one: where the place's box is the packed size to within a pixel a side, by the
 * scale of the image's longer side, it is the picture's own box and the image fills it whole, so that a thin
 * picture keeps its proportions. Any other box has other proportions than the picture: the image takes the packed
 * proportions, as large as fits.
 */
function boxOfTheImage(box: Sides, packed: Sides): Sides {
  const [longer, shorter] = packed.width >= packed.height ? (['width', 'height'] as const) : (['height', 'width'] as const)
  const unitsAPixel = box[longer] / packed[longer]
  if (Math.abs(box[shorter] / unitsAPixel - packed[shorter]) < 1) return box
  const scale = Math.min(box.width / packed.width, box.height / packed.height)
  return { width: packed.width * scale, height: packed.height * scale }
}

/**
 * Gives each stand-in of a drawing that the document is about to convert the place of its picture: the box of the
 * picture's own proportions in the middle of the image's box (`boxOfTheImage`), which the one pixel then fills
 * whole. The flat drawing asks a viewer to fit a picture into its box; a stand-in has the proportions of nothing.
 */
export function placesStandIns(drawing: Element, pdf: jsPDF): void {
  const pixels = handedOnBy.get(pdf)
  if (pixels === undefined) return
  for (const image of drawing.querySelectorAll('image')) {
    const packed = pixels.get(image.getAttribute('xlink:href') ?? '')
    if (packed === undefined) continue
    const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((side) => Number(image.getAttribute(side)))
    const fitted = boxOfTheImage({ width, height }, packed)
    image.setAttribute('x', String(x + (width - fitted.width) / 2))
    image.setAttribute('y', String(y + (height - fitted.height) / 2))
    image.setAttribute('width', String(fitted.width))
    image.setAttribute('height', String(fitted.height))
    image.setAttribute('preserveAspectRatio', 'none')
  }
}
