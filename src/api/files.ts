/**
 * THE ONE JUDGE of a `file` that was sent with an operation: an id of the document's table of files (the same
 * file used again), or the card an upload answered, which makes or finds the entry by its hash
 * (src/files/table.ts). An operation is pure over the document and never asks the store: a card is believed for
 * what it says of bytes that are elsewhere, and read with nothing trusted for what it carries itself.
 */

import { FILE_LIMITS } from '../files/limits'
import { withRoom } from '../files/refs'
import { addEntry, entryOf, pastInside, readFiles, tableThatTakes } from '../files/table'
import type { DocFile, FileTable } from '../files/table'
import { fileWords } from '../files/words'
import type { ArchDocument } from '../model/types'

/** What an operation's `file` may be: an id of the document's table, or the card an upload answered (with `preview` and `solid` where the sender made them, and `data` where the bytes travel inside it). */
export type SentFile = string | (Pick<DocFile, 'hash' | 'bytes' | 'name'> & Partial<DocFile>)

export type JudgedFile = { ok: true; files: FileTable | undefined; id: string } | { ok: false; refusal: string }

/** The table with the card's entry in it, where the card may be laid there; bytes inside it are held to a drawing's own bounds. */
function judgeCard(card: unknown, own: FileTable | undefined, roomy: () => FileTable | undefined): JudgedFile {
  const read = readFiles({ card }, () => undefined)?.card
  if (!read) return { ok: false, refusal: fileWords.sentNoCard }
  if (read.data !== undefined && read.bytes > FILE_LIMITS.inside) return { ok: false, refusal: fileWords.tooLargeInside(read.name, read.bytes) }
  const files = tableThatTakes(own, read, read.data !== undefined, roomy)
  if (read.data !== undefined && pastInside(files, read)) return { ok: false, refusal: fileWords.insideFullNamed(read.name) }
  const laid = addEntry(files, read, own)
  return laid ? { ok: true, files: laid.files, id: laid.id } : { ok: false, refusal: fileWords.tableFullNamed(read.name) }
}

/**
 * What a sent `file` names in a document with this table: the entry's id, and the table as it then is. `roomy`:
 * the same table with room made (src/files/refs.ts `withRoom`), which takes a card that the full table has not.
 */
export function judgeSentFile(sent: unknown, files: FileTable | undefined, roomy: () => FileTable | undefined = () => files): JudgedFile {
  if (typeof sent === 'string') {
    return entryOf({ files }, sent) ? { ok: true, files, id: sent } : { ok: false, refusal: fileWords.sentNoSuchEntry(sent, Object.keys(files ?? {})) }
  }
  return typeof sent === 'object' && sent !== null && !Array.isArray(sent) ? judgeCard(sent, files, roomy) : { ok: false, refusal: fileWords.sentNoCard }
}

/**
 * A sent `file` as a new shape keeps it: the id of its entry, which is laid in the document's table where a
 * card names a file the table has not. Undefined where none was sent; a refusal is the operation's own. Where
 * entries were let go to make room for the card, the answer warns of how many, and of nothing else of them.
 */
export function keptFile(c: { doc: ArchDocument; fail: (message: string) => never; warn: (message: string) => void }, sent: unknown, kind: unknown, image: unknown): string | undefined {
  if (sent === undefined) return undefined
  if (kind !== 'image') return c.fail(fileWords.sentForPicture)
  if (image !== undefined) return c.fail(fileWords.sentTwice)
  const judged = judgeSentFile(sent, c.doc.files, () => withRoom(c.doc))
  if (!judged.ok) return c.fail(judged.refusal)
  const letGo = Object.keys(c.doc.files ?? {}).filter((id) => !Object.hasOwn(judged.files ?? {}, id)).length
  if (letGo > 0) c.warn(fileWords.madeRoom(letGo))
  if (judged.files !== c.doc.files) c.doc.files = judged.files
  return judged.id
}
