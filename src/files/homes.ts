/**
 * The places of a document where a file's bytes are kept inside it, in the form the browser's autosave knows a
 * picture's place by (`PictureHome` of src/persistence/pictures.ts): where the stored copy of a drawing grows
 * too large for the browser, the bytes are left out of it, kept beside it and put back when it is opened.
 */

import { bytesIn, bytesOfPayload, payloadOf } from './base64'
import { FILE_LIMITS } from './limits'
import { sha256 } from './sha256'
import type { DocFile, FileTable } from './table'

export interface BytesHome {
  key: string
  /** The bytes that are there, as the entry keeps them. */
  picture: string | undefined
  /** Never true: an entry with no bytes inside names a file of the workspace's store, and misses nothing. */
  empty: false
  /** True where no bytes are inside: what was kept for this file is put back here, and nothing is said where none was. */
  wants: boolean
  accepts: (value: unknown) => value is string
  put: (data: string) => void
  clear: () => void
}

/** Names the place by the file's hash, which no edit moves; unlike a shape's key (one line break) and an explanation's (three). */
const keyOf = (file: DocFile): string => `\nfile\n${file.hash}`

/** True for bytes that are this entry's own: base64 of at most a file's size, with the entry's hash. */
function isDataOf(file: DocFile, value: unknown): value is string {
  const payload = payloadOf(value)
  return payload !== null && bytesIn(payload) <= FILE_LIMITS.file && sha256(bytesOfPayload(payload)) === file.hash
}

/** One place for each entry of the document's table: its bytes inside, or where they would be put back. */
export function* insideHomes(doc: { files?: FileTable }): Generator<BytesHome> {
  for (const file of Object.values(doc.files ?? {})) {
    yield {
      key: keyOf(file),
      picture: file.data,
      empty: false,
      wants: file.data === undefined,
      accepts: (value): value is string => isDataOf(file, value),
      put: (data) => {
        file.data = data
      },
      clear: () => {
        delete file.data
      },
    }
  }
}
