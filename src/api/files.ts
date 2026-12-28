/**
 * THE ONE JUDGE of a `file` that was sent with an operation: an id of the document's table of files (the same
 * file used again), or the card an upload answered, which makes or finds the entry by its hash
 * (src/files/table.ts). An operation is pure over the document and never asks the store: a card is believed for
 * what it says of bytes that are elsewhere, and read with nothing trusted for what it carries itself.
 */

import { brokenAddress, notRead } from '../art/imageText'
import { isPicture } from '../files/kinds'
import { FILE_LIMITS } from '../files/limits'
import { everyDiagram, SHAPE_WANTS, withRoom } from '../files/refs'
import { addEntry, entryOf, idOfHash, pastInside, readFiles, tableThatTakes } from '../files/table'
import type { DocFile, FileTable } from '../files/table'
import { canvasPictureSent, fileWords } from '../files/words'
import type { ArchDocument, NodeItem, Size3 } from '../model/types'
import { bodyModel } from '../solid/body'
import { CARD_ENTRY_WORK, CARD_HELD_ENTRY_WORK, CARD_ROOM_WORK } from './batchKindsTell'
import { baseOf, boxOfModel } from '../solid/solid'

/** What an operation's `file` may be: an id of the document's table, or the card an upload answered (with `preview` and `solid` where the sender made them, and `data` where the bytes travel inside it). */
export type SentFile = string | (Pick<DocFile, 'hash' | 'bytes' | 'name'> & Partial<DocFile>)

export type JudgedFile = { ok: true; files: FileTable | undefined; id: string } | { ok: false; refusal: string }

/** Tells the count of a batch so many units of its work, and asks the count: the operation in hand is refused there where its batch is past its bound. */
type Tells = (units: number) => void

/**
 * The table with the card's entry in it, where the card may be laid there; bytes inside it are held to a drawing's
 * own bounds. `noCard`: what is said of a map that is no card. `tell`: the card is read, the table is asked once
 * whether it holds the card's file, and the card tells what each entry of the table stands for before it is held
 * against the table.
 */
function judgeCard(card: unknown, own: FileTable | undefined, roomy: () => FileTable | undefined, noCard: string, tell: Tells): JudgedFile {
  const read = readFiles({ card }, () => undefined)?.card
  if (!read) return { ok: false, refusal: noCard }
  if (read.data !== undefined && read.bytes > FILE_LIMITS.inside) return { ok: false, refusal: fileWords.tooLargeInside(read.name, read.bytes) }
  tell((idOfHash(own, read.hash) === undefined ? CARD_ENTRY_WORK : CARD_HELD_ENTRY_WORK) * Object.keys(own ?? {}).length)
  const files = tableThatTakes(own, read, read.data !== undefined, roomy)
  if (read.data !== undefined && pastInside(files, read)) return { ok: false, refusal: fileWords.insideFullNamed(read.name) }
  const laid = addEntry(files, read, own)
  return laid ? { ok: true, files: laid.files, id: laid.id } : { ok: false, refusal: fileWords.tableFullNamed(read.name) }
}

/**
 * What a sent `file` names in a document with this table: the entry's id, and the table as it then is. `roomy`:
 * the same table with room made (src/files/refs.ts `withRoom`), which takes a card that the full table has not.
 * `noCard`: what is said of whatever is neither an id nor a card, where the field is not `file`. `tell`: what a
 * card tells the count of its batch; an id tells nothing.
 */
export function judgeSentFile(sent: unknown, files: FileTable | undefined, roomy: () => FileTable | undefined = () => files, noCard: string = fileWords.sentNoCard, tell: Tells = () => undefined): JudgedFile {
  if (typeof sent === 'string') {
    return entryOf({ files }, sent) ? { ok: true, files, id: sent } : { ok: false, refusal: fileWords.sentNoSuchEntry(sent, Object.keys(files ?? {})) }
  }
  return typeof sent === 'object' && sent !== null && !Array.isArray(sent) ? judgeCard(sent, files, roomy, noCard, tell) : { ok: false, refusal: noCard }
}

/** The count of the work of a batch, as its operations hand it to a judge: what they have told so far, and the asking that refuses the operation in hand past the bound. */
export interface BatchCount {
  walking: { work: number; cards?: boolean }
  askTheCount: () => void
}

/** What an operation hands a judge that lays a file: its document, its refusal and its warning, and the count of its batch; a judge that is asked outside a batch is handed no count. */
type Hands = { doc: ArchDocument; fail: (message: string) => never; warn: (message: string) => void } & Partial<BatchCount>

/**
 * A sent file judged for an operation, against its drawing as it stands (`judgeSentFile`). A card tells the count
 * of its batch before each walk that its judging makes: the entries of the table before it is held against the
 * table, and each entry and each shape of every diagram before room is made in a table that cannot take it.
 */
function judgedFor(c: Pick<Hands, 'doc' | 'walking' | 'askTheCount'>, sent: unknown, noCard?: string): JudgedFile {
  const tell: Tells = (units) => {
    if (c.walking === undefined || c.askTheCount === undefined) return
    c.walking.work += units
    c.walking.cards = true
    c.askTheCount()
  }
  const roomy = (): FileTable | undefined => {
    tell(CARD_ROOM_WORK * everyDiagram(c.doc).reduce((things, diagram) => things + Object.keys(diagram.nodes).length, Object.keys(c.doc.files ?? {}).length))
    return withRoom(c.doc)
  }
  return judgeSentFile(sent, c.doc.files, roomy, noCard, tell)
}

/** Lays the table of a judged file in the document. Where entries were let go to make room, the answer warns of how many, and of nothing else of them. */
export function layFiles(c: Pick<Hands, 'doc' | 'warn'>, files: FileTable | undefined): void {
  const letGo = Object.keys(c.doc.files ?? {}).filter((id) => !Object.hasOwn(files ?? {}, id)).length
  if (letGo > 0) c.warn(fileWords.madeRoom(letGo))
  if (files !== c.doc.files) c.doc.files = files
}

/** What was sent beside a `file`, as it came: the kind that was asked for, and every other body a shape may have. */
export interface SentBesideFile {
  kind?: unknown
  image?: unknown
  artSvg?: unknown
  parts?: unknown
  concept?: unknown
}

/** Why a shape of kind "art" cannot stand by its `file` beside what else was sent, or null. */
function secondBody({ image, artSvg, parts, concept }: SentBesideFile): string | null {
  const field = Object.entries({ artSvg, parts, image }).find(([, sent]) => sent !== undefined)?.[0]
  if (field) return fileWords.sentTwoBodies(field)
  return concept === undefined ? null : fileWords.sentInPlaceOfConcept
}

/** Why a judged file is no 3D model that a shape stands by, or null where its entry says one. */
function noModel(sent: unknown, judged: Extract<JudgedFile, { ok: true }>, own: FileTable | undefined): string | null {
  const found = entryOf(judged, judged.id)
  if (found?.solid) return null
  const name = found?.name ?? ''
  if (typeof sent === 'string') return fileWords.sentNoModelId(sent, name)
  return entryOf({ files: own }, judged.id) ? fileWords.sentHeldAsNoModel(judged.id, name) : fileWords.sentNoModelCard(name)
}

/**
 * A sent `file` as a new shape keeps it: the id of its entry, which is laid in the document's table where a
 * card names a file the table has not. Undefined where none was sent; a refusal is the operation's own. Where
 * entries were let go to make room for the card, the answer warns of how many, and of nothing else of them.
 * Which kind keeps which file is the rule a document is read by (`SHAPE_WANTS`): a picture shape any file, an
 * artwork shape a 3D model alone, which is then its whole body. Nothing is laid for a file that is refused.
 */
export function keptFile(c: Hands, sent: unknown, beside: SentBesideFile): string | undefined {
  if (sent === undefined) return undefined
  const wanted = typeof beside.kind === 'string' && Object.hasOwn(SHAPE_WANTS, beside.kind) ? SHAPE_WANTS[beside.kind] : undefined
  if (wanted === undefined) return c.fail(fileWords.sentForPicture)
  const clash = wanted === 'model' ? secondBody(beside) : beside.image === undefined ? null : fileWords.sentTwice
  if (clash) return c.fail(clash)
  const judged = judgedFor(c, sent)
  if (!judged.ok) return c.fail(judged.refusal)
  const plain = wanted === 'model' ? noModel(sent, judged, c.doc.files) : null
  if (plain) return c.fail(plain)
  layFiles(c, judged.files)
  return judged.id
}

/**
 * Gives a new shape the file it keeps. An artwork shape then stands by a 3D model, on the base of the model's
 * box as a drop gives it: fitted evenly to the sides that were sent, each of which stays as it was sent.
 */
export function takeFile(node: NodeItem, id: string | undefined, files: FileTable | undefined, sent: Partial<Size3> = {}): void {
  if (id === undefined) return
  node.file = id
  const model = bodyModel(node, files)
  if (model) node.size = { ...baseOf(boxOfModel(model.solid), sent), ...sent }
}

/** A picture that was sent, judged and not laid yet: the id and the name of its entry, and the table that holds it. */
export interface SentPicture {
  id: string
  name: string
  files: FileTable | undefined
}

/**
 * A sent picture for a seat that wears one (`field`: the name of the field that was sent): judged as the file
 * of a picture shape is, and held to two things more. Its entry is a picture: a card that carries its bytes is
 * judged by the type that they say. And the bytes that a card brings are held to the bounds of a picture that
 * is drawn, as the `image` of a new shape is; an entry that stood in the table is not asked again. Nothing is
 * laid: `layFiles` lays the table once the operation refuses nothing more.
 */
export function sentPicture(c: Pick<Hands, 'doc' | 'fail' | 'walking' | 'askTheCount'>, sent: unknown, field: string): SentPicture {
  if (typeof sent === 'string') {
    const named = entryOf(c.doc, sent)
    if (named === undefined) return c.fail(canvasPictureSent.noSuchEntry(field, sent, Object.keys(c.doc.files ?? {})))
    return isPicture(named.type) ? { id: sent, name: named.name, files: c.doc.files } : c.fail(canvasPictureSent.noPictureId(field, sent, named.name))
  }
  const judged = judgedFor(c, sent, canvasPictureSent.noCard(field, sent))
  if (!judged.ok) return c.fail(judged.refusal)
  const made = entryOf(judged, judged.id)
  if (made === undefined || !isPicture(made.type)) return c.fail(canvasPictureSent.noPictureCard(field, made?.name ?? ''))
  const broken = made.data !== undefined && entryOf(c.doc, judged.id) === undefined ? brokenAddress(made.data) : null
  return broken ? c.fail(notRead(`"${field}"`, broken)) : { id: judged.id, name: made.name, files: judged.files }
}
