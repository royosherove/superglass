/**
 * THE ONE JUDGE of a `file` that was sent with an operation: an id of the document's table of files (the same
 * file used again), or the card an upload answered, which makes or finds the entry by its hash
 * (src/files/table.ts). An operation is pure over the document and never asks the store: a card is believed for
 * what it says of bytes that are elsewhere, and read with nothing trusted for what it carries itself.
 */

import { brokenAddress, notRead } from '../art/imageText'
import { isPicture } from '../files/kinds'
import { FILE_LIMITS } from '../files/limits'
import { withRoom } from '../files/refs'
import { addEntry, entryOf, pastInside, readFiles, tableThatTakes } from '../files/table'
import type { DocFile, FileTable } from '../files/table'
import { canvasPictureSent, fileWords } from '../files/words'
import type { ArchDocument } from '../model/types'

/** What an operation's `file` may be: an id of the document's table, or the card an upload answered (with `preview` and `solid` where the sender made them, and `data` where the bytes travel inside it). */
export type SentFile = string | (Pick<DocFile, 'hash' | 'bytes' | 'name'> & Partial<DocFile>)

export type JudgedFile = { ok: true; files: FileTable | undefined; id: string } | { ok: false; refusal: string }

/** The table with the card's entry in it, where the card may be laid there; bytes inside it are held to a drawing's own bounds. `noCard`: what is said of a map that is no card. */
function judgeCard(card: unknown, own: FileTable | undefined, roomy: () => FileTable | undefined, noCard: string): JudgedFile {
  const read = readFiles({ card }, () => undefined)?.card
  if (!read) return { ok: false, refusal: noCard }
  if (read.data !== undefined && read.bytes > FILE_LIMITS.inside) return { ok: false, refusal: fileWords.tooLargeInside(read.name, read.bytes) }
  const files = tableThatTakes(own, read, read.data !== undefined, roomy)
  if (read.data !== undefined && pastInside(files, read)) return { ok: false, refusal: fileWords.insideFullNamed(read.name) }
  const laid = addEntry(files, read, own)
  return laid ? { ok: true, files: laid.files, id: laid.id } : { ok: false, refusal: fileWords.tableFullNamed(read.name) }
}

/**
 * What a sent `file` names in a document with this table: the entry's id, and the table as it then is. `roomy`:
 * the same table with room made (src/files/refs.ts `withRoom`), which takes a card that the full table has not.
 * `noCard`: what is said of whatever is neither an id nor a card, where the field is not `file`.
 */
export function judgeSentFile(sent: unknown, files: FileTable | undefined, roomy: () => FileTable | undefined = () => files, noCard: string = fileWords.sentNoCard): JudgedFile {
  if (typeof sent === 'string') {
    return entryOf({ files }, sent) ? { ok: true, files, id: sent } : { ok: false, refusal: fileWords.sentNoSuchEntry(sent, Object.keys(files ?? {})) }
  }
  return typeof sent === 'object' && sent !== null && !Array.isArray(sent) ? judgeCard(sent, files, roomy, noCard) : { ok: false, refusal: noCard }
}

/** What an operation hands a judge that lays a file: its document, its refusal and its warning. */
type Hands = { doc: ArchDocument; fail: (message: string) => never; warn: (message: string) => void }

/** Lays the table of a judged file in the document. Where entries were let go to make room, the answer warns of how many, and of nothing else of them. */
export function layFiles(c: Pick<Hands, 'doc' | 'warn'>, files: FileTable | undefined): void {
  const letGo = Object.keys(c.doc.files ?? {}).filter((id) => !Object.hasOwn(files ?? {}, id)).length
  if (letGo > 0) c.warn(fileWords.madeRoom(letGo))
  if (files !== c.doc.files) c.doc.files = files
}

/**
 * A sent `file` as a new shape keeps it: the id of its entry, which is laid in the document's table where a
 * card names a file the table has not. Undefined where none was sent; a refusal is the operation's own. Where
 * entries were let go to make room for the card, the answer warns of how many, and of nothing else of them.
 */
export function keptFile(c: Hands, sent: unknown, kind: unknown, image: unknown): string | undefined {
  if (sent === undefined) return undefined
  if (kind !== 'image') return c.fail(fileWords.sentForPicture)
  if (image !== undefined) return c.fail(fileWords.sentTwice)
  const judged = judgeSentFile(sent, c.doc.files, () => withRoom(c.doc))
  if (!judged.ok) return c.fail(judged.refusal)
  layFiles(c, judged.files)
  return judged.id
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
export function sentPicture(c: Pick<Hands, 'doc' | 'fail'>, sent: unknown, field: string): SentPicture {
  if (typeof sent === 'string') {
    const named = entryOf(c.doc, sent)
    if (named === undefined) return c.fail(canvasPictureSent.noSuchEntry(field, sent, Object.keys(c.doc.files ?? {})))
    return isPicture(named.type) ? { id: sent, name: named.name, files: c.doc.files } : c.fail(canvasPictureSent.noPictureId(field, sent, named.name))
  }
  const judged = judgeSentFile(sent, c.doc.files, () => withRoom(c.doc), canvasPictureSent.noCard(field, sent))
  if (!judged.ok) return c.fail(judged.refusal)
  const made = entryOf(judged, judged.id)
  if (made === undefined || !isPicture(made.type)) return c.fail(canvasPictureSent.noPictureCard(field, made?.name ?? ''))
  const broken = made.data !== undefined && entryOf(c.doc, judged.id) === undefined ? brokenAddress(made.data) : null
  return broken ? c.fail(notRead(`"${field}"`, broken)) : { id: judged.id, name: made.name, files: judged.files }
}
