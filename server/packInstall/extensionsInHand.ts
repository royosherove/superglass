import type { ArchiveEntry } from '../../src/extend/packs/archive'
import { PACK_LIMITS } from '../../src/extend/packs/manifest'
import { packExtensions } from '../../src/extend/packs/packExtensions'
import { extensionFilesCounted } from '../../src/extend/packs/tree'
import { sha256Of } from '../linkedCopies'
import { textIn } from '../packs'
import { bytesOfEntry } from './look'
import { memberIn } from './memberAgain'
import type { ExtensionsHeld } from './packMembers'

/**
 * The folder `extensions` of a pack whose files are in memory, as the reader of a repository zip handed its
 * names (`ArchiveFolder.extensions`), in the form that a look asks of the held folder of a pack of this
 * computer (`ExtensionsHeld`).
 *
 * - NOTHING IS OPENED AND NOTHING IS WRITTEN: a pack of memory has no path. What is read of a file are the
 *   bytes in hand (`bytesOfEntry`), and letting the folder go does nothing.
 * - THE ONE COUNTER SAYS WHICH NAMES COUNT (`extensionFilesCounted`), by the kind and the bytes that each name
 *   was handed with.
 * - THE ONE DOOR MAKES THE MEMBERS (`packExtensions`), each with the SHA-256 of the bytes that were read. A
 *   file that counts and was handed without bytes is said as a file that cannot be read.
 * - ONE MEMBER IS READ AGAIN FROM THE SAME BYTES (`again`), for whoever adds it once the pack stands: nothing is
 *   asked of the zip for it.
 */
export function extensionsInHand(entries: ArchiveEntry[]): { entries: ArchiveEntry[]; cut: false; held: ExtensionsHeld } {
  const byName = new Map(entries.map((entry) => [entry.name, entry]))
  const names = entries.map(({ name, kind }) => ({ name, kind }))
  const sizeOf: ExtensionsHeld['sizeOf'] = ({ name }) => {
    const entry = byName.get(name)
    return entry?.kind === 'file' ? entry.bytes : null
  }
  let counted: ReturnType<ExtensionsHeld['counted']> | undefined
  const read: ExtensionsHeld['read'] = (files) => {
    const inHand = files.map((name) => {
      const entry = byName.get(name)
      return { name, bytes: entry ? bytesOfEntry(entry, PACK_LIMITS.extensionBytes) : null }
    })
    const judged = packExtensions(inHand.map(({ name, bytes }) => ({ name, text: bytes === null ? null : textIn(bytes) })))
    return {
      members: judged.flatMap((one, at) => ('member' in one ? [{ member: one.member, sha256: sha256Of(inHand[at].bytes!) }] : [])),
      left: judged.flatMap((one) => ('left' in one ? [one.left] : [])),
    }
  }
  const countedOnce: ExtensionsHeld['counted'] = () => {
    if (counted === undefined) {
      const { counted: files, left } = extensionFilesCounted(names, sizeOf)
      counted = { files: files.map(({ name }) => name), left }
    }
    return counted
  }
  return {
    entries,
    cut: false,
    held: {
      names,
      cut: false,
      sizeOf,
      counted: countedOnce,
      read,
      again: (id) => memberIn({ counted: countedOnce, read }, id),
      close: () => {},
    },
  }
}
