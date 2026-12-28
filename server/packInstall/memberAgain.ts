import { fileNameParts } from '../../src/model/fileEnds'
import type { bytesOf, HeldFolder } from '../packs'
import { extensionsHeld } from './packMembers'
import type { ExtensionsHeld, MemberRead } from './packMembers'

/** The member of an id among the files that count of a folder of extensions, read by it; null where none of them is named by the id or that file is no member. */
export function memberIn(extensions: Pick<ExtensionsHeld, 'counted' | 'read'>, id: string, bytesAt?: typeof bytesOf): MemberRead | null {
  const file = extensions.counted().files.find((name) => fileNameParts('extension', name)?.stem === id)
  return file === undefined ? null : (extensions.read([file], bytesAt)?.members[0] ?? null)
}

/**
 * One view or rule of a pack, read a second time once the packs of an install stand: through the folder of the
 * pack that the look still holds, never by a name. The folder of extensions is listed anew and the one file of
 * this id in it is opened; null where that folder is held no more, no such file counts, or it is no member now.
 * Whoever asks holds the SHA-256 of the answer to that of the first reading.
 */
export function memberAgain(pack: HeldFolder, id: string, bytesAt?: typeof bytesOf): MemberRead | null {
  if (!pack.held()) return null
  const extensions = extensionsHeld(pack)
  try {
    return memberIn(extensions, id, bytesAt)
  } finally {
    extensions.close()
  }
}
