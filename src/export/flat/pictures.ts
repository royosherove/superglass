import { artDataUrl } from '../../art'
import { drawnApart, isSvgAddress, ownOnceDrawn, packedApart, SHARP_BOX, SHARP_SIDE } from '../../art/drawn'
import type { Hears, Packed } from '../../art/drawn'
import { MOST_SIDE } from '../../art/drawnSize'
import { brokenBeforeHanded, bytesOfSvgAddress } from '../../art/imageText'
import type { Artwork } from '../../art'
import type { ArchDocument, Color, NodeItem } from '../../model/types'
import { decodedPicture } from '../decodedPicture'
import { artworkPngUrl } from './artRaster'
import { dataUrlType, isImageDataUrl } from './deck'
import { standInsOf } from '../pdfPixels'
import { hasLayoutEngine } from './layoutless'
import { goesIntoAPdfAsPixels } from './pdfPlain'
import { pictureBox, pictureSize } from './pictureSize'
import { shownPicture, solidPicture } from './solid'
import type { FlatDiagram, FlatShape, FlatZoneSign } from './types'
import { aTurnOfThePage } from '../turn'

/**
 * Pictures for the output formats that cannot draw something themselves: a deck shows image shapes and
 * artwork as pictures, and a PDF shows see-through artwork as one (it cannot fade a group as a whole).
 */

/**
 * What a table of pictures knows an artwork shape's picture by: the artwork in the shape's colour.
 * Null for a shape that is not made of artwork.
 */
export function artPictureKey(shape: Pick<FlatShape, 'art' | 'fill'>): string | null {
  return shape.art ? artDataUrl(shape.art, { fill: shape.fill }) : null
}

/** What a table of pictures knows the picture of a zone's sign by: its artwork, of which nothing takes a colour. */
export function signPictureKey(sign: Pick<FlatZoneSign, 'art'>): string {
  return artDataUrl(sign.art)
}

/** Formats every version of PowerPoint (and Keynote) shows. */
const DECK_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/bmp'])

/**
 * Longest side of the picture an artwork shape becomes. Artwork is a token among many on a slide, and every
 * slide it is on carries its own copy: this is sharp at several times the size it is shown at, and small.
 */
const ART_PICTURE_PIXELS = 512

/**
 * A picture as a data URL PowerPoint can show: unchanged when it already is one, redrawn as a PNG when the
 * browser can decode it (WebP, SVG, AVIF …), else null. A vector picture is drawn `vectorPixels` on its longer side;
 * a picture that breaks a bound of what a browser is handed (src/art/imageText.ts) is not decoded.
 */
async function redrawn(href: string, vectorPixels: number): Promise<string | null> {
  if (!isImageDataUrl(href) && dataUrlType(href) !== 'image/svg+xml') return null
  if (brokenBeforeHanded(href)) return null
  if (DECK_IMAGE_TYPES.has(dataUrlType(href) ?? '')) return href
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null
  try {
    const image = await decodedPicture(href)
    if (image === null) return null
    const width = image.naturalWidth || 300
    const height = image.naturalHeight || 150
    const longest = Math.max(width, height)
    // Photos are only ever scaled down; vector pictures are drawn large enough to stay sharp on a slide, and no larger than a picture is drawn at all.
    const vector = dataUrlType(href) === 'image/svg+xml'
    const ratio = vector ? Math.min(MOST_SIDE / longest, Math.max(1, vectorPixels / longest)) : Math.min(1, 2048 / longest)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * ratio))
    canvas.height = Math.max(1, Math.round(height * ratio))
    const context = canvas.getContext('2d')
    if (!context) return null
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  } catch {
    return null
  }
}

/**
 * The picture of an image shape as a deck shows it. The place is asked first (src/art/drawn.ts): where a room stands
 * apart from the page an SVG picture comes back as the one drawing that a room made of it, no longer than a deck
 * shows a vector picture and written as a deck's type, which a deck shows as it is: the page makes no image of the
 * picture's own text. A picture that is handed to no browser is left out.
 */
export async function deckPicture(href: string): Promise<string | null> {
  const shown = await drawnApart(href, SHARP_BOX)
  return shown === undefined ? null : redrawn(shown, SHARP_SIDE)
}

/** Where a picture stands in a text: its address, and the box that the picture itself takes there, a unit of the drawing a pixel of the text. */
interface Stands {
  address: string | undefined
  width: number
  height: number
}

/**
 * Where the picture of an image shape stands in the flat drawing: the box that the picture takes on its shape, by
 * the one fit that the flat drawing draws it with (`pictureBox` of ./pictureSize.ts). So what a table doubles and
 * caps is the picture's own box, not the shape: a square picture on a long shape is written as large as it stands
 * there.
 */
function standsOn({ imageSrc, size }: Pick<NodeItem, 'imageSrc' | 'size'>): Stands {
  const box = pictureBox(size, pictureSize(imageSrc))
  return { address: imageSrc, width: box.maxX - box.minX, height: box.maxY - box.minY }
}

/** How many pixels of a written picture stand for one of its place: sharp on a dense screen and in print. */
const SHARPER = 2

/** How many characters of written pictures one table holds in all: what the page's own thread reads as text when it shows them. */
export const TABLE_HOLDS = 8_000_000

/**
 * The most characters that a pixel of a written picture takes: a PNG of noise in every pixel holds four bytes a
 * pixel and a few more for its rows and its chunks, and an address writes three bytes as four characters.
 */
const WORST_A_PIXEL = 5.4

/**
 * The most pixels that the table names for one picture of a text that the page itself shows (the export window's
 * preview, a printed or saved document): 1,200 by 1,200. The worst writing of so many pixels stays under
 * `TABLE_HOLDS`, so one picture alone always fits and the bound is a bound of the sum.
 */
export const TABLE_PIXELS = 1_440_000

/**
 * The box that a table names for a picture: twice the box that the picture takes in its place, drawn down in
 * proportion until no side of it is longer than `SHARP_SIDE` and it holds `TABLE_PIXELS` at the most.
 */
function boxOf(place: { width: number; height: number }): { width: number; height: number } {
  const width = place.width * SHARPER
  const height = place.height * SHARPER
  const down = Math.min(1, SHARP_SIDE / width, SHARP_SIDE / height, Math.sqrt(TABLE_PIXELS / (width * height)))
  return { width: width * down, height: height * down }
}

/** The SVG pictures among the pictures that stand in a text or a file, each with the largest place that it is given there, in the order in which they first stand. */
function largestPlaces(stand: readonly Stands[]): Map<string, { width: number; height: number }> {
  const largest = new Map<string, { width: number; height: number }>()
  for (const { address, width, height } of stand) {
    if (address === undefined || !isSvgAddress(address)) continue
    const before = largest.get(address)
    largest.set(address, { width: Math.max(before?.width ?? 0, width), height: Math.max(before?.height ?? 0, height) })
  }
  return largest
}

/**
 * The table of `SvgOptions.drawnPictures` for the places of image shapes: each SVG picture as the place answers it
 * for the box of the largest place that the text gives it (`boxOf`). Null for a
 * picture that is left out: one that the place hands to no browser, and one that would take the sum of the table
 * past `TABLE_HOLDS`. Each is told to `tell`, the hearer of whoever makes this table's text, and to nobody else:
 * no file that is made meanwhile left that picture out. Once a picture did not fit, a later one is written
 * only where the worst writing of its box fits what is left: a picture in a small place still comes in, and one
 * in a large place is left out without being written, so that a table writes little more than it holds. No entry
 * for a picture that is handed on as it came. A table whose `signal` was let go is wanted no longer: it asks for
 * no further picture and writes none.
 */
async function apartTable(stand: readonly Stands[], tell: Hears, signal?: AbortSignal): Promise<Map<string, string | null>> {
  const largest = largestPlaces(stand)
  const pictures = new Map<string, string | null>()
  let held = 0
  let full = false
  const pastTheSum = (address: string): void => {
    full = true
    tell('past-the-bound', address)
    pictures.set(address, null)
  }
  for (const [address, place] of largest) {
    if (signal?.aborted) break
    const box = boxOf(place)
    const left = TABLE_HOLDS - held
    if (full && box.width * box.height * WORST_A_PIXEL >= left) {
      pastTheSum(address)
      continue
    }
    const shown = await drawnApart(address, box, signal, tell)
    if (shown === address) continue
    if (shown === undefined) pictures.set(address, null)
    else if (shown.length < left) {
      held += shown.length
      pictures.set(address, shown)
    } else pastTheSum(address)
  }
  return pictures
}

/**
 * The SVG pictures of the image shapes of the drawings that one text or one document shows, as a room apart from
 * the page drew them, by their addresses: what an SVG text that this page itself shows holds in their place (a
 * preview, the pictures of a printed page). One table for them all: its sum is the sum of the whole document.
 * Where no frame of the page stands apart the table is empty, and each picture stands in the text as it came.
 * `tell`: the hearer of whoever makes the text (`hearingWhatADocumentLeavesOut`, `hearingWhatAPreviewLeavesOut`),
 * which alone is told of a picture that the table leaves out. `signal` lets the asks go.
 */
export function drawnPictures(drawings: readonly Pick<ArchDocument, 'nodes'>[], tell: Hears, signal?: AbortSignal): Promise<Map<string, string | null>> {
  return apartTable(
    drawings.flatMap((doc) => Object.values(doc.nodes).filter((node) => node.kind === 'image').map(standsOn)),
    tell,
    signal,
  )
}

/** The most pixels that one PDF holds of the pictures that go into it as pixels: thirty pictures of 600 by 600. */
const PDF_PIXELS = 10_800_000

/** The most bytes of packed pixels that one PDF holds: a picture that would take it past them is left out, and said. */
export const PDF_HOLDS = 24_000_000

/** What a PDF holds in the place of the SVG pictures that do not go to its converter as they came. */
export interface PdfPictures {
  /** By a picture's address, for the flat drawing: the stand-in that stands in the picture's place, or null for a picture that is left out. No entry for a picture that the converter is handed. */
  shown: Map<string, string | null>
  /** By a stand-in: the packed pixels that the document hands on for it (../pdfPixels.ts). */
  pixels: Map<string, Packed>
}

/**
 * True for a picture that goes into a PDF as pixels: one that its maker names (`asPixelsToo`), one that the rule
 * tells by the bytes that the count reads (./pdfPlain.ts), and one of which the count reads none. Each reads
 * megabytes of a picture: a picture's readings have a turn of the page before them, so that the page stands
 * still for one picture at the most.
 */
async function asPixelsInAPdf(address: string, asPixelsToo: (address: string) => boolean): Promise<boolean> {
  await aTurnOfThePage()
  if (asPixelsToo(address)) return true
  const bytes = bytesOfSvgAddress(address)
  return bytes === null || goesIntoAPdfAsPixels(bytes)
}

/**
 * The addresses that a flat drawing writes for the pictures of `addresses` that are no SVG pictures (`shownPicture`):
 * what the PDF's converter is handed beside the stand-ins. One scan tells an address that stands as it came, and
 * a photo is megabytes long: each has a turn of the page before it.
 */
async function asAFlatDrawingWrites(addresses: Iterable<string>): Promise<string[]> {
  const written: string[] = []
  for (const address of addresses) {
    await aTurnOfThePage()
    const shown = shownPicture(address, null)
    if (shown !== null) written.push(shown)
  }
  return written
}

/**
 * The PDF's table: what the diagrams of one PDF hold in the place of their SVG pictures. Each picture is asked of
 * the room first, one after the other, as every drawer asks (src/art/drawn.ts): one that a room gave up or did not
 * draw is left out, as the stage shows none, and `tell` is told: the hearer of whoever makes this PDF, and nobody
 * else, as a table of a text tells its own (`apartTable`). A plain picture has no entry: the
 * converter is handed its own address and writes its outlines. A picture that the converter draws otherwise than
 * the stage, and each that `asPixelsToo` names: every picture where a PDF is made once more, else one whose
 * address the converter cannot read (`asPixelsInAPdf`), goes in as the pixels that a room packed for
 * the box of its largest place (`boxOf`), behind a stand-in of its own, which no photo of these drawings is
 * (`standInsOf` of ../pdfPixels.ts). Where those boxes hold more than
 * `PDF_PIXELS` together, the sides of each are drawn down alike, so that all are in; a picture whose packed bytes
 * would take the PDF past `PDF_HOLDS` is left out, and `tell` is told. Where no frame of the page stands apart every
 * picture goes to the converter as it came. An export whose `signal` was let go asks no further picture: one that no
 * room was asked for is left out as well, and nobody is told.
 */
export async function pdfPictures(flats: readonly FlatDiagram[], tell: Hears, signal?: AbortSignal, asPixelsToo: (address: string) => boolean = () => false): Promise<PdfPictures> {
  const shapes = flats.flatMap((flat) => flat.layers.flatMap((layer) => layer.shapes))
  const places = largestPlaces(shapes.flatMap(({ image }) => (image ? [{ address: image.href, width: image.width, height: image.height }] : [])))
  const boxes = new Map<string, { width: number; height: number }>()
  for (const [address, place] of places) if (await asPixelsInAPdf(address, asPixelsToo)) boxes.set(address, boxOf(place))
  let asked = 0
  for (const { width, height } of boxes.values()) asked += width * height
  const down = Math.min(1, Math.sqrt(PDF_PIXELS / asked))
  const pictures: PdfPictures = { shown: new Map(), pixels: new Map() }
  const asPixels = new Map<string, Packed>()
  let held = 0
  // The rooms are asked in one row, with nothing between two asks that takes a turn of the page: a room stays for the next picture.
  for (const address of places.keys()) {
    const box = boxes.get(address)
    if (signal?.aborted) pictures.shown.set(address, null)
    else if (box === undefined) {
      if ((await ownOnceDrawn(address, tell)) === undefined) pictures.shown.set(address, null)
    } else {
      const packed = await packedApart(address, { width: box.width * down, height: box.height * down }, signal, tell)
      if (packed === 'not-apart') continue
      const bytes = packed === undefined ? 0 : packed.colours.byteLength + (packed.mask?.byteLength ?? 0)
      const fits = held + bytes <= PDF_HOLDS
      if (!fits) tell('past-the-bound', address)
      if (packed === undefined || !fits) pictures.shown.set(address, null)
      else {
        held += bytes
        asPixels.set(address, packed)
      }
    }
  }
  if (asPixels.size === 0) return pictures
  const photos = new Set(shapes.flatMap(({ image }) => (image && !places.has(image.href) ? [image.href] : [])))
  const standIns = await standInsOf(asPixels.size, await asAFlatDrawingWrites(photos))
  for (const [address, packed] of asPixels) {
    const standIn = standIns[pictures.pixels.size]
    pictures.shown.set(address, standIn)
    pictures.pixels.set(standIn, packed)
  }
  return pictures
}

/**
 * The picture of an artwork shape, as a PNG data URL.
 *
 * A deck can carry an SVG picture, but programs that do not draw those (Quick Look is one) show the PNG that
 * is stored beside it, and pptxgenjs can only make that PNG in a browser: a deck made anywhere else shows a
 * broken-picture mark. So the artwork goes in as a PNG of our own: drawn by the browser where there is one
 * (the very picture the SVG export shows), and by our own rasteriser everywhere else (the command line, the
 * local server), so that a deck has its artwork wherever it is made and whatever opens it.
 */
export async function artPicture(art: Artwork, fill?: Color): Promise<string | null> {
  if (hasLayoutEngine()) {
    const drawn = await redrawn(artDataUrl(art, { fill, size: ART_PICTURE_PIXELS }), ART_PICTURE_PIXELS)
    if (drawn) return drawn
  }
  try {
    return await artworkPngUrl(art, fill, ART_PICTURE_PIXELS)
  } catch {
    return null
  }
}

/**
 * The pictures of every image shape and every artwork shape of the diagrams, by data URL and by `artPictureKey`,
 * and the picture of every sign that a zone wears, once, by `signPictureKey`.
 * `whilePainting`: asked while the pictures of the shapes of parts are painted (`solidPicture`).
 */
export async function collectPictures(flats: readonly FlatDiagram[], whilePainting?: () => void): Promise<Map<string, string | null>> {
  const pictures = new Map<string, string | null>()
  for (const flat of flats) {
    for (const layer of flat.layers) {
      for (const shape of layer.shapes) {
        if (shape.image && !pictures.has(shape.image.href)) pictures.set(shape.image.href, (await solidPicture(shape.image.href, whilePainting)) ?? (await deckPicture(shape.image.href)))
        const key = artPictureKey(shape)
        if (key && shape.art && !pictures.has(key)) pictures.set(key, await artPicture(shape.art, shape.fill))
        if (shape.sign && !pictures.has(signPictureKey(shape.sign))) pictures.set(signPictureKey(shape.sign), await artPicture(shape.sign.art))
      }
    }
  }
  return pictures
}

/**
 * The pictures of the artwork shapes that are see-through, by `artPictureKey`: what a format that cannot fade
 * a group as a whole draws instead of the artwork's elements, which would show through each other.
 */
export async function collectFadedArtPictures(flats: readonly FlatDiagram[]): Promise<Map<string, string | null>> {
  const pictures = new Map<string, string | null>()
  for (const flat of flats) {
    for (const layer of flat.layers) {
      for (const shape of layer.shapes) {
        // A solid's picture is made here whatever its strength: a page drawn from the SVG has no other way to it.
        const solid = shape.image && !pictures.has(shape.image.href) ? await solidPicture(shape.image.href) : null
        if (solid && shape.image) pictures.set(shape.image.href, solid)
        const key = shape.opacity < 1 ? artPictureKey(shape) : null
        if (key && shape.art && !pictures.has(key)) pictures.set(key, await artPicture(shape.art, shape.fill))
      }
    }
  }
  return pictures
}
