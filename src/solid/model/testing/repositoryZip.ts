/**
 * FOR TESTS ALONE: the zip of a repository as GitHub makes one, made by a case from a description of what the
 * repository holds: one top folder, a folder an entry of its own, every file deflated, a link marked as Unix
 * marks one, and the commit as the comment of the zip. No file of a stranger is kept in the repository.
 */
import { deflated, textBytes, zipOf } from './zipFile'
import type { Packed } from './zipFile'

/** What lies under a name: a text; so many bytes of nothing; a link to a place; a folder with what it holds. */
export type Kept = string | number | { link: string } | Held

/** What a folder holds, by name. */
export interface Held {
  [name: string]: Kept
}

export const COMMIT = '0123456789abcdef0123456789abcdef01234567'
export const TOP = 'shapes-main'

/** How an entry is marked: a folder by the system that GitHub names, a link by the mode Unix gives one. */
export const AS_FOLDER = { attributes: 0x10 }
export const AS_LINK = { madeBy: 0x0317, attributes: 0xa1ff0000 }

export const folderEntry = (name: string): Packed => ({ name: `${name}/`, bytes: new Uint8Array(0), ...AS_FOLDER })

const isLink = (kept: Kept): kept is { link: string } => typeof kept === 'object' && typeof (kept as { link?: unknown }).link === 'string'

/** A file as GitHub packs one: deflated, with the size it unpacks to. */
export async function fileEntry(name: string, kept: string | number): Promise<Packed> {
  const bytes = typeof kept === 'string' ? textBytes(kept) : new Uint8Array(kept)
  return { name, bytes: await deflated(bytes), packing: 8, says: bytes.length }
}

/** A folder as GitHub lists one: the folder itself, then what it holds. */
export async function entriesOf(folder: string, holds: Held): Promise<Packed[]> {
  const entries = [folderEntry(folder)]
  for (const [name, kept] of Object.entries(holds)) {
    const path = `${folder}/${name}`
    if (typeof kept === 'string' || typeof kept === 'number') entries.push(await fileEntry(path, kept))
    else if (isLink(kept)) entries.push({ name: path, bytes: textBytes(kept.link), says: kept.link.length, ...AS_LINK })
    else entries.push(...(await entriesOf(path, kept)))
  }
  return entries
}

/** The zip of a repository that holds this. */
export async function repositoryZip(holds: Held, comment: string = COMMIT): Promise<Blob> {
  return zipOf(await entriesOf(TOP, holds), textBytes(comment))
}

/** A zip of these entries under the top folder, for a case that makes an entry say what GitHub never writes. */
export function zipOfEntries(entries: Packed[], comment: string = COMMIT): Blob {
  return zipOf([folderEntry(TOP), ...entries], textBytes(comment))
}
