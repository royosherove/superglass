/**
 * THE CARD: the small JSON an upload answers. It says what the stored file is and never holds its bytes; an
 * entry of a document's table is made from it (`entry` of `table.ts`).
 */

import { isFileType, type FileType } from './kinds'
import { FILE_LIMITS } from './limits'
import { isHash } from './sha256'
import { cleanName } from './table'

export interface FileCard {
  hash: string
  bytes: number
  type: FileType
  name: string
  /** The store held these bytes already. */
  known: boolean
}

/** A card as the server answered it, or null where the answer is no card. */
export function readCard(value: unknown): FileCard | null {
  if (typeof value !== 'object' || value === null) return null
  const { hash, bytes, type, name, known } = value as Record<string, unknown>
  const sized = Number.isInteger(bytes) && (bytes as number) >= 0 && (bytes as number) <= FILE_LIMITS.file
  if (!isHash(hash) || !sized || !isFileType(type) || typeof known !== 'boolean') return null
  return { hash, bytes: bytes as number, type, name: cleanName(name), known }
}
