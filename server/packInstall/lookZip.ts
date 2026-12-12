import { readArchive } from '../../src/extend/packs/archive'
import type { ArchiveEntry, ArchiveFolder, ArchiveRefusal } from '../../src/extend/packs/archive'
import { smallFileOf } from '../../src/extend/packs/tree'
import { enteredOf, lookIn, LOOK_LIMITS, nothingTaken, notRead } from './look'
import type { Entered, Looked, MemoryPack } from './look'

/**
 * A look at the zip of a repository for the folders that were named: the commit the zip was made of and, for
 * each folder, what a look at the same files in a folder of this computer answers (`lookIn`).
 *
 * - THE ZIP IS READ TWICE AT THE MOST, in memory: once for the folders that were named, and once more for the
 *   folders inside them that a look enters. So one install unpacks no more than twice what one reading of a zip
 *   unpacks. Where a reading refuses the zip, its word is the whole answer.
 * - THE BOUNDS OF ONE INSTALL ARE ONE, however many folders were named: its packs and its bytes are counted
 *   over all of them, in the order they were named. An install has as many places as it takes packs. A named
 *   folder with a small file takes one; one without takes one for each folder inside it that is asked of the
 *   zip, and one where none is. A folder that no place is left for is not read, and is said so.
 * - A PACK OF A ZIP HAS NO PATH. A folder inside a named folder is asked of the zip by the zip's own names,
 *   which its reader compares part by part; no name of the zip is joined to a path of a disk or keys a plain
 *   object, and a name reaches a sentence only as the look of a folder shows one.
 */

/** What one named folder holds for an install; `missing` where the repository has no such folder. */
export type ZipFolderLook = Looked<MemoryPack> | { refused: 'missing' }

export type ZipLook = { commit: string; folders: ZipFolderLook[] } | { refused: ArchiveRefusal }

/** A folder inside a named folder, as the reader of the zip is asked for it. */
const insideOf = (folder: string, name: string): string => (folder === '' ? name : `${folder}/${name}`)

/** The id of the pack that a named folder is: its last name, as the last part of a typed path; `top` for the top of the repository. */
const idOf = (folder: string, top: string): string => (folder === '' ? top : folder.slice(folder.lastIndexOf('/') + 1))

/** What a look is handed of a folder of a zip, which lists every name of a folder. */
const handed = (entries: ArchiveEntry[]): Pick<Entered<ArchiveEntry, null>, 'entries' | 'unlisted' | 'cut' | 'cutAtTop'> => ({ entries, unlisted: false, cut: false, cutAtTop: false })

/** A named folder of a zip as a look enters it, with the folders inside it that were read of the zip, by their names. */
function inMemory(held: ArchiveFolder, read: ReadonlyMap<string, ArchiveFolder>): Entered<ArchiveEntry, null> {
  return { ...handed(held.entries), folder: null, inside: held.folders.map((name) => ({ name, folder: null, enter: () => handed(read.get(name)?.entries ?? []) })) }
}

/**
 * Looks at the zip of a repository for the folders named (`''` is the top of the repository, whose pack gets
 * the id `topId`). The answers stand in the order of the folders.
 */
export async function lookAtZip(zip: Blob, folders: readonly string[], topId: string): Promise<ZipLook> {
  const named = await readArchive(zip, folders)
  if (!named.ok) return { refused: named.why }
  let places: number = LOOK_LIMITS.packs
  // The folders inside each named folder that are asked of the zip; null where no place is left for the folder.
  const asked = named.folders.map((held): string[] | null => {
    if (!held.held) return []
    if (places === 0) return null
    const inside = smallFileOf(held.entries) === null ? enteredOf(held.folders.map((name) => ({ name })), places).entered.map(({ name }) => name) : []
    places -= Math.max(inside.length, 1)
    return inside
  })
  const deeper = asked.flatMap((inside, at) => (inside ?? []).map((name) => insideOf(folders[at], name)))
  const read = deeper.length > 0 ? await readArchive(zip, deeper) : null
  if (read && !read.ok) return { refused: read.why }

  const found = read?.folders ?? []
  const taken = nothingTaken()
  let from = 0
  const looks = named.folders.map((held, at): ZipFolderLook => {
    const inside = asked[at]
    if (!held.held) return { refused: 'missing' }
    if (inside === null) return notRead()
    const entered = new Map(inside.map((name, nth) => [name, found[from + nth]]))
    from += inside.length
    return lookIn(inMemory(held, entered), idOf(folders[at], topId), inside.length, taken)
  })
  return { commit: named.commit, folders: looks }
}
