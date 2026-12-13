/**
 * A shape with a body of its own in a flat export (SVG, PDF, slides): THE PICTURE OF ITS FRONT, lying whole on
 * the shape's base under its name, as in the flat view.
 *
 * A SHAPE OF PARTS, in two steps, because a flat diagram is built at once and a PNG is written in a step that is
 * awaited: the builder MARKS the shape with a key that says everything the picture is made of (the base, the
 * fill, the parts as text), and the exports' awaited step asks for the PNG by that key. The key stands where an
 * image shape's data URL stands (`FlatImage.href`), so a solid's picture is drawn by the code that draws a picture.
 *
 * A STORED 3D MODEL is never painted here: its picture is the one the page has in hand for the flat view, found
 * by a key that holds the model's hash. The awaited step comes FIRST for it: the builder is handed the pictures
 * in hand and lays one on the base of each shape that has one. A model whose picture is not in hand (it is still
 * being read, its file is not here, the export is made without a page) is drawn as its base and its name, and
 * nothing waits for it.
 */
import { isPlainAddress, pictureDrawnOf } from '../../art/imageText'
import { keptByAddress } from '../../art/keptByAddress'
import type { FileTable } from '../../files/table'
import { parseHex } from '../../model/colors'
import { allNodes } from '../../model/diagrams'
import type { ArchDocument, Color, NodeItem, Size3 } from '../../model/types'
import { bodyModel, bodyParts } from '../../solid/body'
import { FRONT_PIXELS, frontPicture } from '../../solid/front'
import type { SolidArrays } from '../../solid/build'
import type { FrontPicture } from '../../solid/front'
import type { ModelBody, ModelPicture } from '../../solid/model'
import { readParts, writeParts } from '../../solid/parts'
import { frontFit, solidOf } from '../../solid/solid'
import type { BodyBox } from '../../solid/solid'
import { byteOfLight, LIGHT_OF_BYTE } from '../light'
import { modelsInHand } from '../modelsInHand'
import { encodePng } from './artRaster'
import { bytesToBase64 } from './fonts'
import type { FlatImage } from './types'
import { writtenToTheLetter } from './xml'

const KEY = 'arch3d-solid:'
const MODEL_KEY = 'arch3d-model:'

/** What of a shape says where its picture lies and what it is painted with. */
type Standing = Pick<NodeItem, 'kind' | 'parts' | 'file' | 'size' | 'style'>

/** Where the picture of a body lies in its shape: on the whole base. */
function onWholeBase({ width, depth }: Size3): Omit<FlatImage, 'href'> {
  return { x: -width / 2, y: -depth / 2, width, height: depth, fitted: true }
}

/** The picture of a shape of parts as a flat shape carries it: the whole base, and the key of its picture. Null for any other shape. */
export function solidMark(node: Pick<NodeItem, 'kind' | 'parts' | 'size' | 'style'>): FlatImage | null {
  const parts = bodyParts(node)
  if (!parts) return null
  const { width, depth, height } = node.size
  return { href: `${KEY}${width},${depth},${height}|${node.style.fill}|${writeParts(parts)}`, ...onWholeBase(node.size) }
}

/**
 * The picture of a shape that stands by a stored 3D model: the whole base, and the key of its picture, which
 * holds the model's hash, the shape's fill (a model with no colours of its own is painted in it) and the base.
 * Null for any other shape.
 */
export function modelMark(node: Standing, files: FileTable | undefined): FlatImage | null {
  const model = bodyModel(node, files)
  if (!model) return null
  const { width, depth, height } = node.size
  return { href: `${MODEL_KEY}${model.hash}|${node.style.fill}|${width},${depth},${height}`, ...onWholeBase(node.size) }
}

/**
 * The picture that a shape with a body of its own carries in a flat diagram. A shape of parts: its key, always.
 * A 3D model: its picture itself where it is among `inHand` (`solidPictures`, `modelPictures`), and nothing
 * where it is not: the shape is then drawn as its base.
 */
export function bodyPicture(node: Standing, files: FileTable | undefined, inHand: ReadonlyMap<string, string | null> | undefined): FlatImage | null {
  const figure = solidMark(node)
  if (figure) return figure
  const model = inHand ? modelMark(node, files) : null
  const picture = model && inHand?.get(model.href)
  return model && picture ? { ...model, href: picture } : null
}

/**
 * A picture's address as a flat drawing writes it, or nothing. A browser reads an address whatever the letters of
 * its head, the blanks around them and the breaks in its body, and the app tells and counts a picture as a browser
 * reads it; what reads a flat drawing by the letters of an address (the PDF's converter) would read another
 * picture out of such an address, or none, though the stage shows it. So an address stands as it came where it
 * is as the app itself writes one, to the letter: the writer changes nothing of such a one, and is not asked
 * (it reads megabytes a letter at a time). Any other address out of which the count reads the picture that the
 * whole Chromium draws (`pictureDrawnOf`: no photo of more bytes than a picture may have) is written anew as
 * the app writes one: the picture's type in small letters, and the bytes that the count read, in base64. An
 * address of anything else stands as it came, and no image is written for one that the
 * writer would change (one scan tells it): what is then read is another address than the one that was told and
 * counted. Megabytes are read, and written anew, once for an address: the answer is kept by the address, for
 * every flat drawing and every page that shows the picture.
 */
const asTheAppWrites = keptByAddress((href: string): string | null => {
  if (isPlainAddress(href)) return href
  const picture = pictureDrawnOf(href)
  if (picture !== null) return `data:${picture.type};base64,${bytesToBase64(picture.bytes)}`
  return writtenToTheLetter(href) ? href : null
})

/**
 * What a flat export shows for a picture's `href`: what the table says of it, where it says anything: the PNG of a
 * solid for a solid's key, and for an SVG picture the pixels that a room drew, or nothing where the picture is left
 * out (src/art/drawn.ts). Else nothing for a key (a key is never written into a file), and for anything else the
 * picture's own address as the app writes one, or nothing (`asTheAppWrites`).
 */
export function shownPicture(href: string, pictures: ReadonlyMap<string, string | null> | null | undefined): string | null {
  const said = pictures?.get(href)
  if (said !== undefined) return said
  return href.startsWith(KEY) ? null : asTheAppWrites(href)
}

/** What a key of `solidMark` says: the solid of its parts, the fill and the base it stands on. Null for parts that build no solid. */
function standingOf(href: string): { solid: SolidArrays; fill: Color; base: Size3 } | null {
  const [size, fill, ...text] = href.slice(KEY.length).split('|')
  const [width, depth, height] = size.split(',').map(Number)
  const read = readParts(text.join('|'))
  const built = read.ok ? solidOf(read.parts) : null
  return built?.ok ? { solid: built.solid, fill, base: { width, depth, height } } : null
}

/** A shape's base in its solid's own units: the picture lies in the middle of it, see-through round the figure. */
function baseInUnits(solid: BodyBox, base: Size3): { width: number; depth: number } {
  const scale = frontFit(solid, base)
  return { width: base.width / scale, depth: base.depth / scale }
}

/**
 * The PNG of a solid's front on its base, as a data URL, by the key of `solidMark`. Null for a `href` that is no
 * such key. `whilePainting` is asked for a key alone: before its solid is built, again and again while its front
 * is painted, and for the last time when the picture lies on its sheet, before the PNG is written. What it
 * throws ends the painting.
 */
export async function solidPicture(href: string, whilePainting?: () => void): Promise<string | null> {
  if (!href.startsWith(KEY)) return null
  whilePainting?.()
  const standing = standingOf(href)
  if (!standing) return null
  const { solid, fill, base } = standing
  const { width, depth } = baseInUnits(solid, base)
  const sheet = centred(frontPicture(solid, fill, whilePainting), solid.width, width, depth)
  whilePainting?.()
  return pngUrl(sheet)
}

/** The pixels of a solid's front picture before it is painted: as the painter reckons them (`paintFront` of src/solid/front.ts). */
function frontPixels(solid: BodyBox): Sheet {
  const perUnit = FRONT_PIXELS / Math.max(solid.width, solid.height)
  return { width: Math.max(1, Math.round(solid.width * perUnit)), height: Math.max(1, Math.round(solid.height * perUnit)) }
}

/** What of a shape says whether it carries a picture of its parts, and which. */
type Figure = Pick<NodeItem, 'kind' | 'parts' | 'size' | 'style'>

/**
 * What the picture of a shape of parts counts for: one where its sheet is no larger than a usual picture
 * (`FRONT_PIXELS` a side), and as many such squares as the sheet holds where it is larger, because a sheet is
 * as long as the shape's base and a long shallow base makes one picture as dear as many. Nothing for a shape
 * that no picture is painted for, and more than any number for a sheet that is none (a base with no height).
 * The solid is the one that the shape already has (`solidOf` finds it by the shape's own parts): none is built
 * to be weighed.
 */
function sheetsOf(shape: Figure): number {
  const parts = bodyParts(shape)
  const built = parts ? solidOf(parts) : null
  if (!built?.ok) return 0
  const { solid } = built
  const { width, depth } = baseInUnits(solid, shape.size)
  const sheet = sheetOf(frontPixels(solid), solid.width, width, depth)
  const squares = (sheet.width * sheet.height) / FRONT_PIXELS ** 2
  return Number.isFinite(squares) ? Math.max(1, Math.ceil(squares)) : Infinity
}

/**
 * How much the pictures of these shapes count before one is painted: each DIFFERENT picture of a shape of parts
 * once, by the key that the painter keeps pictures by (`solidMark`), and each for what its sheet costs
 * (`sheetsOf`, asked of the first shape that carries the picture). It is what an export asks before it paints,
 * to refuse a drawing whose pictures would keep it at work for minutes. Where there are more different pictures
 * than `weighUpTo`, their number is the answer and no sheet is weighed.
 */
export function picturesCounted(shapes: Iterable<Figure>, weighUpTo: number): number {
  const carriers = new Map<string, Figure>()
  for (const shape of shapes) {
    const mark = solidMark(shape)
    if (mark && !carriers.has(mark.href)) carriers.set(mark.href, shape)
  }
  if (carriers.size > weighUpTo) return carriers.size
  let counted = 0
  for (const shape of carriers.values()) counted += sheetsOf(shape)
  return counted
}

/**
 * The pictures of the shapes of the open diagram that have a body of their own, by their keys: the shapes of
 * parts, and the 3D models that the page has in hand. What an export that is drawn at once (the SVG) is handed
 * by its caller, which can wait for them. `shapes`: the shapes to paint for, where not every shape of the
 * diagram is drawn. `whilePainting`: asked while the pictures of the shapes of parts are painted (`solidPicture`).
 */
export async function solidPictures(
  doc: Pick<ArchDocument, 'nodes' | 'files'>,
  shapes: readonly NodeItem[] = Object.values(doc.nodes),
  whilePainting?: () => void,
): Promise<Map<string, string | null>> {
  const pictures = new Map<string, string | null>(await picturesOfModels(shapes, doc.files))
  for (const node of shapes) {
    const mark = solidMark(node)
    if (mark && !pictures.has(mark.href)) pictures.set(mark.href, await solidPicture(mark.href, whilePainting))
  }
  return pictures
}

/**
 * The pictures of the 3D models that the page has in hand, by their keys, for every shape of the document: the
 * open diagram's and those of the diagrams inside. What an export of several diagrams hands the builder of each.
 */
export function modelPictures(doc: ArchDocument): Promise<Map<string, string>> {
  return picturesOfModels(allNodes(doc).map(({ node }) => node), doc.files)
}

/** The pictures of the models that these shapes stand by, as far as the page has them in hand: one painting a key. */
async function picturesOfModels(shapes: readonly NodeItem[], files: FileTable | undefined): Promise<Map<string, string>> {
  const pictures = new Map<string, string>()
  const inHand = await modelsInHand(shapes, files)
  for (const node of shapes) {
    const { body, picture } = inHand.get(node.id) ?? {}
    const key = picture && modelMark(node, files)?.href
    if (body && picture && key && !pictures.has(key)) pictures.set(key, await pngUrl(modelOnBase(body, picture, node.size, node.style.fill)))
  }
  return pictures
}

/**
 * A model's flat picture as it lies on a shape's base in the flat view: in the middle, at the scale the stage
 * lays it, and in the shape's fill where the model has no colours of its own.
 */
function modelOnBase(body: ModelBody, picture: ModelPicture, base: Size3, fill: Color): FrontPicture {
  // The side of the model that the picture lays along the base's depth.
  const along = picture.seen === 'above' ? body.depth : body.height
  const scale = frontFit(body, base, along)
  const painted = { width: picture.width, height: picture.height, data: body.plain ? tinted(picture.rgba, fill) : picture.rgba }
  return centred(painted, body.width, base.width / scale, base.depth / scale)
}

/** A picture that was painted white, in a colour: the light of every pixel times the colour's, as the stage's material multiplies them. */
function tinted(rgba: Uint8ClampedArray, colour: Color): Uint8ClampedArray {
  const { r, g, b } = parseHex(colour)
  const shown = [r, g, b].map((byte) => Uint8Array.from(LIGHT_OF_BYTE, (light) => byteOfLight(light * LIGHT_OF_BYTE[byte])))
  const out = rgba.slice()
  for (let at = 0; at < out.length; at += 4) {
    for (let channel = 0; channel < 3; channel++) out[at + channel] = shown[channel][rgba[at + channel]]
  }
  return out
}

async function pngUrl(picture: FrontPicture): Promise<string> {
  return `data:image/png;base64,${bytesToBase64(await encodePng(picture))}`
}

type Sheet = Pick<FrontPicture, 'width' | 'height'>

/** The pixels of the sheet of `width` by `depth` units that a picture which is `across` units wide lies in: the one place that says how large a sheet is, for the painter and for the count. */
function sheetOf(picture: Sheet, across: number, width: number, depth: number): Sheet {
  const perUnit = picture.width / across
  return { width: Math.max(picture.width, Math.round(width * perUnit)), height: Math.max(picture.height, Math.round(depth * perUnit)) }
}

/** A picture that is `across` units wide, in the middle of a see-through sheet of `width` by `depth` units. */
function centred(picture: FrontPicture, across: number, width: number, depth: number): FrontPicture {
  const sheet = sheetOf(picture, across, width, depth)
  const data = new Uint8ClampedArray(sheet.width * sheet.height * 4)
  const left = Math.floor((sheet.width - picture.width) / 2)
  const top = Math.floor((sheet.height - picture.height) / 2)
  for (let row = 0; row < picture.height; row++) {
    data.set(picture.data.subarray(row * picture.width * 4, (row + 1) * picture.width * 4), ((top + row) * sheet.width + left) * 4)
  }
  return { ...sheet, data }
}
