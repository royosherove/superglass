import { layerForNewShapes } from '../../commands/context'
import { addImageFromFile, encode, imageFootprint } from '../../commands/images'
import type { PixelSize } from '../../commands/images'
import { FILE_SHAPE } from '../../drop/plan'
import { drawnPictureName, markWord, shapeNameOf, uploadedWithNoShape } from '../../drop/words'
import type { Sent } from '../../drop/words'
import { bytesOfPayload, payloadOf } from '../../files/base64'
import { FILE_LIMITS } from '../../files/limits'
import { hasNoRoom } from '../../files/refs'
import { sha256 } from '../../files/sha256'
import { cleanName, entry } from '../../files/table'
import type { DocFile } from '../../files/table'
import type { ID, Vec2 } from '../../model/types'
import { storeFile } from '../../remote/files'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { placeOnEntry } from '../../ui/myShapes/place'
import type { UnderWay } from './dropUnderWay'
import { notify } from './notify'

/**
 * A dropped file that goes to the drawing's store (src/remote/files.ts: the Superglass server's where one is, else
 * inside the drawing) and becomes a shape that names its entry: a picture where a server is, and any file no
 * shape is drawn from, a 3D model among them. It is stored once, before its shape exists, and only where the
 * active layer takes its shape: every door goes by `storeForShape` and `standOnEntry`. A picture that a person
 * gives goes by `storePicture`, for a shape and for what needs no layer (the canvas) alike.
 */

/** The drop that a file is of, as the store's door tells it of a refusal. */
export type OfDrop = Pick<UnderWay, 'refused'>

/**
 * The entry of the open drawing that keeps these very bytes inside itself, asked where the store's door would
 * send them to the Superglass server: what a drawing holds inside already does not leave the page. The bytes are
 * read, and their hash reckoned, only where an entry inside has their count. A full table is asked as any
 * other: an entry that is answered needs no room. Nothing where no server is: the door then keeps the bytes
 * inside, or refuses the file, as ever.
 */
async function keptInside(blob: Blob): Promise<DocFile | undefined> {
  if (!useRemote.getState().connected) return undefined
  const ofThatCount = Object.values(useDoc.getState().doc.files ?? {}).filter((file) => file.data !== undefined && file.bytes === blob.size)
  if (ofThatCount.length === 0) return undefined
  const hash = sha256(new Uint8Array(await blob.arrayBuffer()))
  return ofThatCount.find((file) => file.hash === hash)
}

/**
 * Stores a file that a person gave. What the drawing keeps inside already is not sent to the server: its entry
 * is answered as it is. Null where the store did not take the file, after its sentence was said: by the drop
 * (`drop`) where the reason is one that many of its files share, else here.
 * `given`: the name of the file that the person gave, where what is stored is something that the page made of it.
 */
async function storeGiven(blob: Blob, name: string, drop: OfDrop | undefined, given: string): Promise<DocFile | null> {
  const inside = await keptInside(blob)
  if (inside !== undefined) return inside
  const stored = await storeFile(blob, name, given)
  if (stored.ok) return stored.entry
  if (!drop?.refused(stored)) notify(stored.error, 'error')
  return null
}

/**
 * Stores a dropped file for the shape that will name it (`storeGiven`). The layer is asked first: where it takes
 * no shapes it says so itself, and nothing is stored or sent.
 * `dropped`: the name of the file that was let go, where what is stored is something that the page made of it.
 */
export async function storeForShape(blob: Blob, name: string, drop?: OfDrop, dropped = name): Promise<DocFile | null> {
  return layerForNewShapes() ? storeGiven(blob, name, drop, dropped) : null
}

/**
 * Stands the shape that names a stored file (`placeOnEntry`), for the dropped file `fileName`, of which `sent`
 * went to the store. A layer that stopped taking shapes while the file was on its way has said so by then, and
 * so has a table that filled meanwhile, by the dropped file's name as the store's door says it, not by the name
 * under which it is stored. What went to the server stays there, so this says that it was uploaded
 * and has no shape, and where the table still has room, when to add the file again; kept inside, it was in its
 * entry alone, which is let go.
 */
export function standOnEntry(sent: Sent, fileName: string, stored: DocFile, shape: Parameters<typeof placeOnEntry>[1], at?: Vec2, kind?: Parameters<typeof placeOnEntry>[3]): ID | null {
  const id = placeOnEntry(stored, shape, at, kind, cleanName(fileName))
  if (id === null && stored.data === undefined) notify(uploadedWithNoShape(fileName, hasNoRoom(useDoc.getState().doc), sent), 'error')
  return id
}

interface DrawnPicture {
  blob: Blob
  /** The file's name, ending in what the drawn bytes are. */
  name: string
  natural: PixelSize
}

/** The page's own drawing of a picture, `side` pixels a side at the most (main's 1,600 where none is given). */
async function drawn(file: File, light: boolean, side?: number): Promise<DrawnPicture> {
  const { dataUrl, natural } = await encode(file, light, side)
  const payload = payloadOf(dataUrl)
  if (payload === null) throw new Error('The picture could not be drawn')
  const type = /^data:([^;,]+)/.exec(dataUrl)?.[1] ?? ''
  return { blob: new Blob([bytesOfPayload(payload) as Uint8Array<ArrayBuffer>]), name: drawnPictureName(file.name, type), natural }
}


/**
 * What of a picture that a person gave goes to the store: the page's own drawing of it and never the file, whose
 * bytes may say where and with what a photo was taken (no place and no device leaves the page unasked). Where
 * the Superglass server is, it is drawn within the store's bound on a picture's side, and as small as main keeps
 * a picture where that drawing is over the store's bound on a picture's bytes. With no server the drawing keeps
 * it inside itself, so it is drawn as small as main keeps a picture.
 */
async function forStore(file: File, light: boolean): Promise<DrawnPicture> {
  if (!useRemote.getState().connected) return drawn(file, light)
  const large = await drawn(file, light, FILE_LIMITS.pictureSide)
  return large.blob.size <= FILE_LIMITS.pictureBytes ? large : drawn(file, light)
}

/** A picture that the store took: its entry, and the size that the file of the picture says. */
export interface StoredPicture {
  entry: DocFile
  natural: PixelSize
}

/**
 * THE DOOR OF A PICTURE THAT A PERSON GIVES, for whatever will name it: a picture shape, or the canvas, which
 * needs no layer, so none is asked here. The page's own drawing of the file is stored (`forStore`, `storeGiven`)
 * and its entry answered; the caller lays that entry in the table of the drawing and names its id. Null where
 * the store did not take the picture, after its sentence was said. It rejects with the error of the door of
 * pictures (`encode` of src/commands/images.ts) where the page draws no picture of the file: nothing was stored
 * or sent then, and the caller says why.
 * @param light an SVG is drawn light (`encode`)
 */
export async function storePicture(file: File, light: boolean, drop?: OfDrop): Promise<StoredPicture | null> {
  const picture = await forStore(file, light)
  const entry = await storeGiven(picture.blob, picture.name, drop, file.name)
  return entry && { entry, natural: picture.natural }
}

/**
 * Adds a dropped picture as an image shape, selected. Where the Superglass server is, the page's drawing of the
 * picture is uploaded to it and the shape names it, so that it rides in no save and in no step of history. With no server it is made small
 * and kept inside its shape, as it always was. Null when it was not added, after the reason was said.
 * @param light an SVG added flat is drawn light (`encode` of src/commands/images.ts)
 */
export async function addDroppedPicture(file: File, at: Vec2 | undefined, light: boolean, drop?: OfDrop): Promise<ID | null> {
  if (!useRemote.getState().connected) return addImageFromFile(file, at, light)
  // The layer is asked before the door, as for any file of a shape: where it takes no shapes nothing is drawn, stored or sent.
  if (!layerForNewShapes()) return null
  const picture = await storePicture(file, light, drop).catch(() => undefined)
  // One that cannot be read goes the road that keeps it inside, which says why it cannot.
  if (picture === undefined) return addImageFromFile(file, at, light)
  return picture && standOnEntry('copy', file.name, picture.entry, { label: shapeNameOf(file.name), size: imageFootprint(picture.natural) }, at)
}

const PAPER = '#f4f5f7'
const FOLD = '#c9ced6'
const INK = '#2f3742'

/** The small picture of a file that is no picture: a page with a folded corner and the word of its kind. Nothing where the browser cannot draw one. */
function pageMark(word: string): string | undefined {
  const canvas = document.createElement('canvas')
  // Twice the shape's footprint, so that the word is sharp where the shape is seen at twice its size.
  const width = (canvas.width = FILE_SHAPE.width * 2)
  const height = (canvas.height = FILE_SHAPE.depth * 2)
  const context = canvas.getContext('2d')
  if (!context) return undefined
  const fold = width / 4
  const edge = 3
  context.beginPath()
  context.moveTo(edge, edge)
  context.lineTo(width - fold, edge)
  context.lineTo(width - edge, fold)
  context.lineTo(width - edge, height - edge)
  context.lineTo(edge, height - edge)
  context.closePath()
  context.fillStyle = PAPER
  context.fill()
  context.lineWidth = edge * 2
  context.strokeStyle = INK
  context.stroke()
  context.beginPath()
  context.moveTo(width - fold, edge)
  context.lineTo(width - fold, fold)
  context.lineTo(width - edge, fold)
  context.closePath()
  context.fillStyle = FOLD
  context.fill()
  context.stroke()
  context.fillStyle = INK
  context.font = `bold ${Math.round(height / 5)}px system-ui, sans-serif`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(word, width / 2, height * 0.42, width * 0.8)
  const url = canvas.toDataURL('image/png')
  return url.length <= FILE_LIMITS.preview ? url : undefined
}

/**
 * Adds a dropped file that no shape is drawn from as a file shape, selected: an image shape that names the file's
 * entry and shows a page with the word of its kind. The file is stored as it came. What the page read of it to
 * tell its kind (its first bytes; of a JSON file the whole text, asked whether it is a diagram) is kept nowhere.
 * Null when the layer or the store did not take it, after its sentence was said.
 */
export async function addFileShape(file: File, at: Vec2 | undefined, drop?: OfDrop): Promise<ID | null> {
  const card = await storeForShape(file, file.name, drop)
  if (card === null) return null
  const marked = entry(card.name, card, { data: card.data, preview: pageMark(markWord(file.name)) })
  return standOnEntry('file', file.name, marked, { label: shapeNameOf(file.name, 'File'), size: FILE_SHAPE }, at)
}
