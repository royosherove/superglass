import { isOwnReason, isSvgAddress, notAddedHere, rasterOf, sizeOf } from '../art/drawn'
import type { NotDrawn } from '../art/drawn'
import { tooManyPixels } from '../art/drawnSize'
import { written } from '../art/written'
import { brokenAddress, brokenByBytes, imageRefused, isSvgType, notRead, refusedBound } from '../art/imageText'
import type { ImageBound } from '../art/imageText'
import { HEAD_BYTES } from '../art/photoSize'
import type { ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { saidName, shapeNameOf } from '../drop/words'
import { takeLayerOfPlace } from '../store/partOfPage'
import { stands } from '../store/stands'
import { useUI } from '../store/uiStore'
import { dropPoint, keepShown, layerForNewShapes, snapPoint, toast } from './context'

/**
 * Pictures as shapes. A picture is stored inside the document as a data URL, so it is first brought down to
 * a sensible size and re-encoded: a phone photo dropped in as it is would add several megabytes to every save,
 * autosave and undo step. Re-encoding also strips camera metadata (location, device) from photos.
 */

/** The longest side of a stored picture, in pixels. */
export const MAX_IMAGE_SIDE = 1600
/** The most pixels of a photo that is drawn here, for those who ask the door for it (src/art/drawnSize.ts). */
export { MOST_PIXELS } from '../art/drawnSize'
/** True when any pixel is not fully opaque, for those who ask the door for it: the rule that writes a picture reads it (src/art/written.ts). */
export { hasTransparency } from '../art/written'
/** Why the door did not draw a photo, as the bound in its error: the photo has more pixels than are drawn here. */
export const TOO_MANY_PIXELS: ImageBound = 'too-many-pixels'

/** True for the door's error of a photo with more pixels than are drawn here: whoever catches it says that, and not that the file could not be read. */
export function refusedForItsPixels(error: unknown): boolean {
  return refusedBound(error) === TOO_MANY_PIXELS
}
/** Vector pictures have no pixels of their own; they are drawn at least this large so they stay crisp. */
const VECTOR_MIN_SIDE = 1024
/** The size assumed for a vector picture that does not state one. */
const VECTOR_FALLBACK_SIDE = 512
/**
 * The largest footprint of a new image shape, and the smallest. Between the two a picture keeps its own size, a
 * unit a pixel, so that an icon stays an icon beside the shapes it is put with.
 */
const MAX_FOOTPRINT = 320
const MIN_FOOTPRINT = 48

export interface PixelSize {
  width: number
  height: number
}

/** The pixel size a picture is stored at: never larger than `maxSide` on its longest side, never enlarged. */
export function storedSize(natural: PixelSize, maxSide = MAX_IMAGE_SIDE): PixelSize {
  const longest = Math.max(natural.width, natural.height)
  const scale = longest > maxSide ? maxSide / longest : 1
  return {
    width: Math.max(1, Math.round(natural.width * scale)),
    height: Math.max(1, Math.round(natural.height * scale)),
  }
}

/**
 * The footprint of the shape that shows a picture: its aspect ratio, at most 320 wide and 320 deep, and not
 * so small that an icon becomes a speck.
 */
export function imageFootprint(natural: PixelSize): { width: number; depth: number } {
  const longest = Math.max(natural.width, natural.height, 1)
  const scale = longest > MAX_FOOTPRINT ? MAX_FOOTPRINT / longest : longest < MIN_FOOTPRINT ? MIN_FOOTPRINT / longest : 1
  return {
    width: Math.max(1, Math.round(natural.width * scale)),
    depth: Math.max(1, Math.round(natural.height * scale)),
  }
}

/** The pixel size a vector picture is drawn at before it is stored: enlarged, if need be, to stay crisp. */
export function vectorRasterSize(natural: PixelSize): PixelSize {
  const longest = Math.max(natural.width, natural.height)
  if (longest >= VECTOR_MIN_SIDE) return natural
  const scale = VECTOR_MIN_SIDE / longest
  return { width: Math.round(natural.width * scale), height: Math.round(natural.height * scale) }
}

/**
 * The pixel size of a vector picture that is kept light: twice the footprint of its shape, so that it is crisp
 * where the shape is seen at up to twice its size, and a small drawing stays small in the diagram.
 */
export function lightRasterSize(natural: PixelSize): PixelSize {
  const { width, depth } = imageFootprint(natural)
  return { width: width * 2, height: depth * 2 }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('The picture could not be decoded'))
    image.src = url
  })
}

/**
 * Hands `read` an address of this page's for a photo's file, and lets the address go once `read` has ended. The
 * address is of a copy of the bytes that says no type. A browser reads a photo under no type, by its first bytes,
 * and draws no SVG text under none; under a type that names SVG beside another word it would draw the file as an
 * SVG picture, which the count and the room never saw.
 *
 * The file is asked first what its first bytes say (`brokenByBytes`): a photo that breaks a bound by them is
 * refused with that bound and no address is made of it.
 */
async function atAnAddress<Read>(file: Blob, read: (address: string) => Promise<Read>): Promise<Read> {
  const bound = brokenByBytes(new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer()))
  if (bound) throw imageRefused(bound)
  const address = URL.createObjectURL(new Blob([file]))
  try {
    return await read(address)
  } finally {
    URL.revokeObjectURL(address)
  }
}

/** The size that a photo says of itself once the browser has loaded it from an address. */
async function sizeLoaded(address: string): Promise<PixelSize> {
  const image = await loadImage(address)
  return { width: image.naturalWidth, height: image.naturalHeight }
}

/** The size that a picture says of itself, as `sizeOfPicture` reads it; it throws where a photo does not load. */
async function sizeSaidBy(picture: string | Blob): Promise<PixelSize | null> {
  if (typeof picture === 'string' ? isSvgAddress(picture) : isSvgType(picture.type)) {
    const size = await sizeOf(picture)
    return typeof size === 'string' ? null : size
  }
  if (typeof picture !== 'string') return atAnAddress(picture, sizeLoaded)
  return brokenAddress(picture) ? null : sizeLoaded(picture)
}

/**
 * The size that a picture says of itself, given by its file, its address or its data URL; null for one that no
 * browser is handed and for one that cannot be read. An SVG picture is asked of the one place that draws one
 * (src/art/drawn.ts): it counts the picture first, and where a frame stands apart from the page the picture is
 * read there and this page makes no image of it. Any other picture is a photo: one that breaks the bound of its
 * pixels (src/art/imageText.ts) is not loaded.
 */
export function sizeOfPicture(source: string | Blob): Promise<PixelSize | null> {
  return sizeSaidBy(typeof source === 'string' ? source : typed(source)).catch(() => null)
}

/** The footprint for a picture given by its file, its address or its data URL, or null when it cannot be measured. */
export async function footprintOfPicture(source: string | Blob): Promise<{ width: number; depth: number } | null> {
  const natural = await sizeOfPicture(source)
  return natural !== null && natural.width > 0 && natural.height > 0 ? imageFootprint(natural) : null
}

interface EncodedImage {
  dataUrl: string
  natural: PixelSize
}

/** The copy that says its type, of each file that came without one: a file is counted once, by the copy that every door hands on. */
const typedCopies = new WeakMap<Blob, Blob>()

/**
 * A dragged file sometimes arrives without a type. Bitmaps are recognised by their content all the same, but
 * a vector picture is only drawn when it says what it is, so that is filled in from the file name.
 */
function typed(file: Blob): Blob {
  if (file.type || !(file instanceof File) || !/\.svg$/i.test(file.name)) return file
  const copy = typedCopies.get(file) ?? new Blob([file], { type: 'image/svg+xml' })
  typedCopies.set(file, copy)
  return copy
}

/**
 * The door's error for a picture of which the one place handed no drawing. Its `cause` is why, where a sentence
 * says it: the bound of the count that the picture breaks, or the place's own reason. A picture that a browser
 * reads no drawing out of could not be decoded, as a photo that does not load.
 */
function notDrawnError(why: NotDrawn): Error {
  if (why === 'unreadable' || why === 'failed') return new Error('The picture could not be decoded')
  return isOwnReason(why) ? new Error('The picture was not drawn', { cause: why }) : imageRefused(why)
}

/** A vector picture's size: its own, with the size assumed for a side that it does not state (some browsers report 0). */
function vectorSize(said: PixelSize): PixelSize {
  return { width: said.width || VECTOR_FALLBACK_SIDE, height: said.height || VECTOR_FALLBACK_SIDE }
}

/**
 * The drawing of a vector picture at the size that it is stored at, and the picture's own size. It is asked of the
 * one place that draws an SVG picture (src/art/drawn.ts): the place counts the picture, and where a frame stands
 * apart from the page the picture is drawn there, so that this page makes no image of the file.
 */
async function vectorDrawn(file: Blob, lightly: boolean, maxSide: number): Promise<{ picture: HTMLCanvasElement; natural: PixelSize }> {
  const drawn = await rasterOf(file, (said) => storedSize(lightly ? lightRasterSize(vectorSize(said)) : vectorRasterSize(vectorSize(said)), maxSide))
  if (!drawn.ok) throw notDrawnError(drawn.why)
  return { picture: drawn.raster.picture, natural: vectorSize(drawn.raster.natural) }
}

/**
 * The app's one door for a picture file that becomes an image. An SVG picture is drawn by the one place that
 * draws one (`vectorDrawn`): it is counted before a browser is handed it, and one that breaks a bound
 * (src/art/imageText.ts) or that the place did not draw is refused with the reason as the error's `cause`. A
 * photo is asked for the size that the browser read when it loaded it: one of more pixels than are drawn here is
 * refused with `imageRefused`, before a pixel of it is drawn.
 *
 * `light`: a vector picture is drawn at twice its shape's size (`lightRasterSize`) and not at 1,024 px or more.
 * `onWhite`: the picture is laid on white before it is written, so that no pixel of it is see-through and it is
 * written as a JPEG (a picture that goes with a message to an agent: src/ui/agent/pictures.ts).
 */
export async function encode(source: Blob, light = false, maxSide = MAX_IMAGE_SIDE, onWhite = false): Promise<EncodedImage> {
  const file = typed(source)
  if (isSvgType(file.type)) {
    const { picture, natural } = await vectorDrawn(file, light, maxSide)
    return { dataUrl: written(picture, { width: picture.width, height: picture.height }, { onWhite, lightly: light, opaque: false }), natural }
  }
  return atAnAddress(file, async (url) => {
    const image = await loadImage(url)
    const natural: PixelSize = { width: image.naturalWidth, height: image.naturalHeight }
    if (natural.width === 0 || natural.height === 0) throw new Error('The picture is empty')
    if (tooManyPixels(natural)) throw imageRefused(TOO_MANY_PIXELS)
    return { dataUrl: written(image, storedSize(natural, maxSide), { onWhite, lightly: false, opaque: file.type === 'image/jpeg' }), natural }
  })
}

/** What the door says of a picture that it did not add: in the words of the reason in its error, where it holds one. */
export function notAddedSays(what: string, error: unknown): string {
  const bound = refusedBound(error)
  if (bound) return notRead(what, bound)
  const own = error instanceof Error && isOwnReason(error.cause) ? error.cause : null
  return own ? notAddedHere(what, own) : 'That picture could not be read. Try saving it as a PNG or JPEG first.'
}

/**
 * Adds a picture to the diagram as an image shape on the active layer, and selects it. A picture that came as a
 * file is named after it.
 *
 * @param at where to put it on the active layer; defaults to under the pointer / the middle of the stage
 * @param light a vector picture is kept light (see `encode`): for one that stands in for its own drawing
 * @returns the new node's id, or null when the file is not a usable image
 */
export async function addImageFromFile(file: Blob, at?: { x: number; z: number }, light = false): Promise<ID | null> {
  // Some systems give a dragged file no type at all; only a type that names something else is turned away here.
  if (file.type && !file.type.startsWith('image/')) {
    toast('That file is not a picture. Images such as PNG, JPEG, SVG or WebP can be added.', 'error')
    return null
  }
  let encoded: EncodedImage
  try {
    encoded = await encode(file, light)
  } catch (error) {
    toast(notAddedSays(saidName(file instanceof File ? file.name : '', 'That picture'), error), 'error')
    return null
  }
  // Decoding takes a moment: look at the document only now, so the picture lands where things stand at this point.
  const position = at ? snapPoint(at) : dropPoint(useUI.getState().activeLayerId)
  takeLayerOfPlace(position)
  const layer = layerForNewShapes()
  if (!layer) return null
  const id = useDoc.getState().addNode({
    kind: 'image',
    layerId: layer.id,
    x: position.x,
    z: position.z,
    size: imageFootprint(encoded.natural),
    imageSrc: encoded.dataUrl,
    label: file instanceof File ? shapeNameOf(file.name) : undefined,
  })
  if (!stands(id)) return null
  const ui = useUI.getState()
  if (ui.tool !== 'select') ui.setTool('select')
  keepShown([id])
  ui.select({ nodeIds: [id] })
  return id
}

/** Opens the system file picker for pictures. Resolves with the chosen files (none when it was dismissed). */
export function pickImageFiles(): Promise<File[]> {
  return pickFiles('image/*')
}

/**
 * Opens the system file picker for files of the given kinds (the `accept` of a file input: 'image/*',
 * '.svg,image/svg+xml'). Resolves with the chosen files (none when it was dismissed). `many`: false for a
 * picker that takes one file.
 */
export function pickFiles(accept: string, many = true): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.multiple = many
    input.style.display = 'none'
    const finish = (files: File[]) => {
      input.remove()
      resolve(files)
    }
    input.addEventListener('change', () => finish([...(input.files ?? [])]))
    input.addEventListener('cancel', () => finish([]))
    // Safari only reports the choice when the input is in the document.
    document.body.appendChild(input)
    input.click()
  })
}
