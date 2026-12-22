import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { headersSaying } from '../api/wire.mjs'
import { MOST_PIXELS_OF_A_SHAPE, tooManyPixels } from '../art/drawnSize'
import { brokenByBytes, brokenFor, notDrawnSays, saidOnASlab } from '../art/imageText'
import type { ImageBound } from '../art/imageText'
import { HEAD_BYTES } from '../art/photoSize'
import { bytesOfPayload, dataUrl, payloadOf } from '../files/base64'
import { readCard } from '../files/card'
import { landCarried } from '../files/carry'
import { isPicture } from '../files/kinds'
import { FILE_LIMITS } from '../files/limits'
import { forExport } from '../files/pack'
import { pictureSaid } from '../files/pictureSize'
import { provenAddress, provenByBytes } from '../files/provenPicture'
import type { NotProven, Proof } from '../files/provenPicture'
import { canvasShown, pictureShown } from '../files/shown'
import type { PictureAsked, PictureShown } from '../files/shown'
import { hasNoRoom, roomOf } from '../files/refs'
import { cleanName, entry, entryOf, factsOf, pastInside, tableThatTakes } from '../files/table'
import type { DocFile, FileTable } from '../files/table'
import { fileWords } from '../files/words'
import type { ArchDocument, NodeItem } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { useRemote } from './status'
import { clientId } from './sync'

/**
 * The page's side of the files a diagram uses (src/files/table.ts).
 *
 * - WHERE A SERVER IS, a file goes to the workspace's store, once, whatever its size, and its entry holds no
 *   bytes; but what the open drawing keeps inside already is not sent: a drop asks the drawing first, by the
 *   hash that the page reckons of the bytes that would go (src/scene/overlay/storedDrop.ts `keptInside`). WHERE
 *   NONE IS, its bytes go inside the entry, within the bounds of a drawing that keeps its files itself. Either
 *   way `storeFile` answers the entry for the document's table, or one sentence.
 * - THE PAGE NEVER PUTS A STORED FILE'S ADDRESS INTO AN ELEMENT. It fetches the bytes and shows a picture made
 *   of them through a `blob:` address, where nothing runs. A browser decodes whatever such an address holds, so
 *   the bytes are asked first what they say (`brokenByBytes`): of a picture that breaks a bound for a picture
 *   shape no address is made.
 */

const ADDRESS = '/api/files'

/** The sides a small picture is tried at, largest first: the first that fits an entry is kept. */
const PREVIEW_SIDES = [256, 128, 64]

/** A reason for which the store takes no file that many files of one drop share: the open drawing's table is full, it keeps no more inside itself, or the server takes no more files this minute. */
export type SharedRefusal = 'table-full' | 'inside-full' | 'too-many'

/** What storing a file answered: its entry for the document's table, or the sentence that says why not, and the reason where it is a shared one. */
export type Stored = { ok: true; entry: DocFile; known: boolean } | { ok: false; error: string; why?: SharedRefusal }

/** The status that the server answers an upload with at its bound of uploads a minute. */
const TOO_MANY = 429

/**
 * True for a photo whose first bytes say a size that a page draws. A browser decodes a photo whole to draw it
 * small, so one that says more pixels, and one whose bytes say no size at all, is not handed to it.
 */
async function saysDrawnSize(blob: Blob): Promise<boolean> {
  const said = pictureSaid(new Uint8Array(await blob.slice(0, HEAD_BYTES).arrayBuffer()))
  return said !== null && !tooManyPixels(said.frame)
}

/**
 * A small PNG of a picture, for the shape to show where the file is not here; nothing where none fits or none
 * can be made, and nothing of a photo that does not say a size that a page draws.
 */
async function smallPicture(blob: Blob): Promise<string | undefined> {
  if (typeof createImageBitmap !== 'function' || !(await saysDrawnSize(blob))) return undefined
  const picture = await createImageBitmap(blob).catch(() => null)
  if (picture === null) return undefined
  try {
    for (const side of PREVIEW_SIDES) {
      const scale = Math.min(1, side / Math.max(picture.width, picture.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(picture.width * scale))
      canvas.height = Math.max(1, Math.round(picture.height * scale))
      canvas.getContext('2d')?.drawImage(picture, 0, 0, canvas.width, canvas.height)
      const url = canvas.toDataURL('image/png')
      if (url.length <= FILE_LIMITS.preview) return url
    }
    return undefined
  } finally {
    picture.close()
  }
}

async function storeOnServer(blob: Blob, name: string, called: string): Promise<Stored> {
  const refused = (said?: unknown, why?: SharedRefusal): Stored => ({ ok: false, error: typeof said === 'string' ? said : fileWords.notSent(cleanName(called)), ...(why && { why }) })
  try {
    const response = await fetch(`${ADDRESS}?name=${encodeURIComponent(name)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', ...headersSaying({ client: clientId }) },
      body: blob,
    })
    const answer: unknown = await response.json()
    const card = response.ok ? readCard(answer) : null
    if (card === null) return refused((answer as { error?: unknown } | null)?.error, response.status === TOO_MANY ? 'too-many' : undefined)
    // The same bytes stored again make a file that was not here whole again.
    forget(card.hash)
    const preview = isPicture(card.type) ? await smallPicture(blob) : undefined
    return { ok: true, entry: entry(card.name, card, { preview }), known: card.known }
  } catch {
    return refused()
  }
}

async function storeInside(blob: Blob, name: string, doc: ArchDocument, called: string): Promise<Stored> {
  if (blob.size > FILE_LIMITS.inside) return { ok: false, error: fileWords.tooLargeInside(cleanName(name), blob.size) }
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const facts = factsOf(bytes)
  const known = Object.values(doc.files ?? {}).some((file) => file.hash === facts.hash)
  if (pastInside(tableThatTakes(doc.files, facts, true, () => roomOf(doc)), facts)) return { ok: false, error: fileWords.insideFullNamed(cleanName(called)), why: 'inside-full' }
  const preview = isPicture(facts.type) ? await smallPicture(blob) : undefined
  return { ok: true, entry: entry(name, facts, { data: dataUrl(facts.type, bytes), preview }), known }
}

/**
 * Stores a file before anything names it: in the workspace's store where this tab has a server, else inside the
 * entry it answers. The caller lays the entry in the document's table (`addEntry`) and names its id. Where the
 * open drawing's table is full and stays full with room made (`hasNoRoom`: every entry of it is named), the entry
 * would be lost at the drawing's next reading, so the file is refused before it is stored or sent. `called`: the
 * name that a sentence of "was not added" says: the file that a person dropped, where what is stored is
 * something that the page made of it under a name of its own.
 */
export async function storeFile(blob: Blob, name: string, called = name): Promise<Stored> {
  const { doc } = useDoc.getState()
  if (hasNoRoom(doc)) return { ok: false, error: fileWords.tableFullNamed(cleanName(called)), why: 'table-full' }
  return useRemote.getState().connected ? storeOnServer(blob, name, called) : storeInside(blob, name, doc, called)
}

/** What the workspace's store answers for a file, where this tab has a server and the store has the file; else null. */
async function answerFor(hash: string): Promise<Response | null> {
  if (!useRemote.getState().connected) return null
  try {
    const response = await fetch(`${ADDRESS}/${hash}`, { headers: headersSaying({ client: clientId }) })
    return response.ok ? response : null
  } catch {
    return null
  }
}

async function fromServer(hash: string): Promise<Uint8Array | null> {
  try {
    const response = await answerFor(hash)
    return response && new Uint8Array(await response.arrayBuffer())
  } catch {
    return null
  }
}

/**
 * The bytes of a stored file that must be `length` bytes long. What a drawing says of a file is a claim, so the
 * answer's own `Content-Length` is held to that length before a byte of its body is taken, and the body again
 * once it has come. Null where the store does not answer or says no length; 'other' where what it holds is of
 * another length.
 */
export async function bytesOfLength(hash: string, length: number): Promise<Uint8Array | null | 'other'> {
  const response = await answerFor(hash)
  if (response === null) return null
  const said = response.headers.get('Content-Length')
  if (said === null || Number(said) !== length) {
    void response.body?.cancel()
    // No length at all is something between that packs or cuts the answer: the file may be whole in the store, so it is not here.
    return said === null ? null : 'other'
  }
  try {
    const bytes = new Uint8Array(await response.arrayBuffer())
    return bytes.length === length ? bytes : 'other'
  } catch {
    return null
  }
}

/** The bytes of a file of the document's table: from inside its entry, else from the workspace's store; null where they are not here. */
export async function fileBytes(doc: ArchDocument, id: string): Promise<Uint8Array | null> {
  const found = entryOf(doc, id)
  if (!found) return null
  const inside = payloadOf(found.data)
  return inside === null ? fromServer(found.hash) : bytesOfPayload(inside)
}

/**
 * Lays the files a copy of shapes carries into the open document's table, in the step of history that is under
 * way (a paste's): where the copy lands, a file is the same file by its bytes, and is never a second entry. What
 * a full table could not take did not come along, and neither did a file whose bytes inside would be more than
 * the drawing keeps inside itself, as a drop's would not: each is said with how many.
 */
export function keepCarriedFiles(carried: FileTable | undefined): void {
  const { doc } = useDoc.getState()
  const { files, tableFull, insideFull } = landCarried(doc.files, carried, () => roomOf(doc))
  if (files !== doc.files) useDoc.getState().apply((draft) => void (draft.files = files))
  const { toast } = useUI.getState()
  if (tableFull > 0) toast(fileWords.pastedWithoutFiles(tableFull), 'error')
  if (insideFull > 0) toast(fileWords.pastedPastInside(insideFull), 'error')
}

/**
 * The document an export of the page is made from (`forExport`: a copy with its stored pictures in hand, or
 * the document as it is), and a word to the person where a picture is not here, where one is not drawn, and
 * where the file leaves out a picture that fills the canvas or a shape.
 */
export async function withPicturesInHand(doc: ArchDocument, format: string): Promise<ArchDocument> {
  const { doc: copy, notHere, withSmall, notDrawn, leftOut } = await forExport(doc, format, (id) => fileBytes(doc, id))
  if (notHere.length > 0) useUI.getState().toast(fileWords.notHereUsed(notHere, withSmall), 'info')
  for (const said of [notDrawn, leftOut]) if (said) useUI.getState().toast(said, 'info')
  return copy
}

/** What a picture shape says in the place of a stored picture that no address is made of. */
interface NotHanded {
  says: string
}

/**
 * What the store answered for a picture, by its hash: a `blob:` address of its bytes, what its shape says where
 * the bytes break a bound for a picture shape, or null: it is not here.
 */
const shown = new Map<string, string | NotHanded | null>()
/** What the first bytes of each stored picture that the store answered prove of it (src/files/provenPicture.ts), by its hash. */
const proofs = new Map<string, Proof>()
const asked = new Set<string>()
const watchers = new Set<() => void>()
/** The bounds that stored pictures broke and the page has not said yet. */
const unsaid: ImageBound[] = []

function watch(onChange: () => void): () => void {
  watchers.add(onChange)
  return () => watchers.delete(onChange)
}

function forget(hash: string): void {
  if (shown.get(hash) !== null) return
  shown.delete(hash)
  asked.delete(hash)
  for (const tell of watchers) tell()
}

/**
 * What the stage is given for the bytes of a stored picture. They are asked first what they say, for the pixels
 * that a picture shape draws: bytes that break a bound get no address, and their shape says on its slab what a
 * picture that the drawing keeps inside itself says there. A browser is told the kind that the bytes prove, where
 * they prove one: what an entry claims of bytes that say another kind is told to no browser.
 */
function answered(bytes: Uint8Array, type: string, proof: Proof): string | NotHanded {
  const bound = brokenByBytes(bytes.subarray(0, HEAD_BYTES), MOST_PIXELS_OF_A_SHAPE)
  if (bound === null) return URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: proof.type ?? type }))
  unsaid.push(bound)
  return { says: saidOnASlab(bound) }
}

/**
 * Says what a person can do about the stored pictures that got no address, in the sentence of a picture that
 * the drawing keeps inside itself: once, when the store has answered every picture that was asked of it, so
 * that the pictures of one drawing are said together.
 */
function sayNotDrawn(): void {
  if (unsaid.length === 0 || shown.size < asked.size) return
  useUI.getState().toast(notDrawnSays(unsaid.splice(0), 'of the drawing', MOST_PIXELS_OF_A_SHAPE), 'info')
}

/** Asks the store for a picture once; every shape that shows it is told when it has come, or has not. */
function ask(picture: DocFile): void {
  if (asked.has(picture.hash)) return
  asked.add(picture.hash)
  void fromServer(picture.hash).then((bytes) => {
    const proof = bytes && provenByBytes(bytes.subarray(0, HEAD_BYTES), MOST_PIXELS_OF_A_SHAPE)
    if (proof) proofs.set(picture.hash, proof)
    shown.set(picture.hash, bytes && proof ? answered(bytes, picture.type, proof) : null)
    sayNotDrawn()
    for (const tell of watchers) tell()
  })
}

/**
 * What the page has of the picture of an entry of the table, for whoever shows it: the bytes of the file, asked
 * of the store once where they are not inside the entry, and whether there is a store to ask. `own`: a picture
 * that goes before any file. `refused`: a stored picture that got no address, with what stands in its place.
 */
function usePictureOf(file: DocFile | undefined, own?: string): { asked: PictureAsked; refused: NotHanded | undefined } {
  const connected = useRemote((s) => s.connected)
  const inStore = own === undefined && file !== undefined && isPicture(file.type) && file.data === undefined ? file : undefined
  const loaded = useSyncExternalStore(watch, () => (inStore ? shown.get(inStore.hash) : undefined))
  useEffect(() => {
    if (inStore && connected) ask(inStore)
  }, [inStore, connected])
  if (typeof loaded === 'object' && loaded !== null) return { asked: { own, file, loaded: undefined, connected }, refused: loaded }
  return { asked: { own, file, loaded, connected }, refused: undefined }
}

/**
 * Hands what a picture shape shows and says (`pictureShown`) to what draws it: its own picture (`imageSrc`),
 * else the picture of the file it names. A stored picture that got no address is a bare slab that says why.
 * `<PictureOf node={node}>{(shown) => …}</PictureOf>`.
 */
export function PictureOf({ node, children }: { node: NodeItem; children: (shown: PictureShown) => ReactNode }): ReactNode {
  const file = useDoc((s) => entryOf(s.doc, node.file))
  const { asked, refused } = usePictureOf(file, node.imageSrc)
  return children(refused ? { src: undefined, says: refused.says } : pictureShown(asked))
}

/** What a seat (the canvas, the tops of shapes) draws of the picture that a drawing names for it, and the one sentence that the page says where it draws none. */
export interface CanvasPicture {
  src: string | undefined
  says?: string
  /** Set where nothing is drawn because the file of the picture is not here: for whoever says so beside its name. */
  notHere?: true
}

const NO_CANVAS_PICTURE: CanvasPicture = { src: undefined }

/**
 * How a seat of a picture says, in one sentence, that the picture of the file `name` is not drawn there: its
 * file is not here, or its bytes prove no picture. The canvas says `fileWords.canvasNotDrawn`.
 */
export type PictureSeatSays = (name: string, why: 'not-here' | 'no-picture') => string

/** The sentence of a picture whose bytes prove no picture to draw: of its seat, or a bound in the words of a picture shape. */
function notProvenSays(name: string, why: NotProven, says: PictureSeatSays): string {
  return why === 'no-picture' ? says(name, why) : notDrawnSays([why], 'of the drawing', MOST_PIXELS_OF_A_SHAPE)
}

/**
 * The address that a seat draws for the whole picture of its entry, once its first bytes have proven a PNG, a
 * JPEG, a GIF or a WebP within the bound of a picture shape; else the sentence. `stored`: what the bytes of the
 * store proved, where the entry keeps none inside. `says`: the sentence of the seat.
 */
function seatPictureOf(file: DocFile, whole: string, stored: Proof | undefined, says: PictureSeatSays): CanvasPicture {
  if (file.data === undefined) return stored?.type === undefined ? { src: undefined, says: notProvenSays(file.name, stored?.why ?? 'no-picture', says) } : { src: whole }
  const proven = provenAddress(whole, MOST_PIXELS_OF_A_SHAPE)
  if (proven.address === undefined) return { src: undefined, says: notProvenSays(file.name, proven.why, says) }
  const bound = brokenFor(proven.address, MOST_PIXELS_OF_A_SHAPE)
  return bound === null ? { src: proven.address } : { src: undefined, says: notDrawnSays([bound], 'of the drawing', MOST_PIXELS_OF_A_SHAPE) }
}

/** What the canvas draws of its entry: `seatPictureOf` with the sentence of the canvas. */
export function canvasPictureOf(file: DocFile, whole: string, stored: Proof | undefined): CanvasPicture {
  return seatPictureOf(file, whole, stored, fileWords.canvasNotDrawn)
}

/**
 * What a seat draws of the picture that a drawing names for it (`file`: the entry, src/model/pictureFill.ts),
 * through the door of a picture shape: the whole picture or nothing, never its small picture, and nothing
 * before its first bytes have proven it. A stored picture that got no address was said by the door; one that is
 * not here, and one whose bytes prove no picture, is said in one sentence of the seat (`says`: the same
 * function at every call), which whoever draws the seat says once.
 */
export function useSeatPicture(file: DocFile | undefined, says: PictureSeatSays): CanvasPicture {
  const { asked, refused } = usePictureOf(file)
  const { src, notHere } = canvasShown(asked)
  return useMemo(() => {
    if (file === undefined || refused) return NO_CANVAS_PICTURE
    if (src === undefined) return notHere ? { src: undefined, says: says(file.name, 'not-here'), notHere } : NO_CANVAS_PICTURE
    return seatPictureOf(file, src, proofs.get(file.hash), says)
  }, [file, refused, src, notHere, says])
}

/** What the canvas draws of the picture that a drawing names for it: `useSeatPicture` with the sentence of the canvas. */
export function useCanvasPicture(file: DocFile | undefined): CanvasPicture {
  return useSeatPicture(file, fileWords.canvasNotDrawn)
}
