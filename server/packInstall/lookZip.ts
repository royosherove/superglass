import { readArchive, readArchiveTop } from '../../src/extend/packs/archive'
import type { ArchiveEntry, ArchiveFolder, ArchiveRefusal } from '../../src/extend/packs/archive'
import type { InSteps } from '../../src/extend/packs/inSteps'
import { smallFileOf } from '../../src/extend/packs/tree'
import { extensionsInHand } from './extensionsInHand'
import { enteredOf, lookIn, LOOK_LIMITS, nothingTaken, notRead, packsOfTop } from './look'
import type { Entered, Looked, MemoryPack } from './look'
import { inSlices } from './lookSlices'
import type { Turns } from './lookSlices'

/**
 * A look at the zip of a repository for the folders that were named: the commit the zip was made of and, for
 * each folder, what a look at the same files in a folder of this computer answers (`lookIn`).
 *
 * - WHERE NO FOLDER WAS NAMED, THE TOP OF THE REPOSITORY IS LOOKED AT. A pack file at the top makes the
 *   repository one pack, and its folders are not looked at for packs. Without one, its packs are the folders
 *   that hold a pack file: the folders of the top and the folders of its folder `packs`, in one order by their
 *   names. A folder without a pack file is no pack there, and no file of it is unpacked.
 * - THE ZIP IS READ TWICE AT THE MOST, in memory: once for the folders that were named, and once more for the
 *   folders inside them that a look enters; for the top, once for its names alone and once for its packs. So
 *   one install unpacks no more than twice what one reading of a zip unpacks. Where a reading refuses the zip,
 *   its word is the whole answer.
 * - THE FOLDER `extensions` OF A PACK COMES WITH ITS READING: the reader of the zip hands its names beside the
 *   entries, with the bytes of the files that count, of a pack whose small file says that it brings extensions
 *   and of no other. They are held as the folder of a pack of this computer is (./extensionsInHand.ts) and
 *   asked only once the look has read in that small file that the pack brings extensions; then its views and
 *   rules are read through the one door, and nothing of them is written or added.
 * - THE BOUNDS OF ONE INSTALL ARE ONE, however many folders were named: its packs and its bytes are counted
 *   over all of them, in the order they were named. An install has as many places as it takes packs. A named
 *   folder with a small file takes one; one without takes one for each folder inside it that is asked of the
 *   zip, and one where none is. A folder that no place is left for is not read, and is said so.
 * - A PACK OF A ZIP HAS NO PATH. A folder inside a named folder is asked of the zip by the zip's own names,
 *   which its reader compares part by part; no name of the zip is joined to a path of a disk or keys a plain
 *   object, and a name reaches a sentence only as the look of a folder shows one.
 */

/**
 * What one named folder holds for an install; `missing` where the repository has no such folder. Of the top:
 * `no-pack` where it holds no pack, with the count of the files of extensions at the top where it holds some,
 * and `no-id` where it is one pack and its repository's name gives no id.
 */
export type ZipFolderLook = Looked<MemoryPack> | { refused: 'missing' | 'no-id' } | { refused: 'no-pack'; extensionFiles?: number }

export type ZipLook = { commit: string; folders: ZipFolderLook[] } | { refused: ArchiveRefusal }

/** A folder inside a named folder, as the reader of the zip is asked for it. */
const insideOf = (folder: string, name: string): string => (folder === '' ? name : `${folder}/${name}`)

/** The id of the pack that a named folder is: its last name, as the last part of a typed path; `top` for the top of the repository. */
const idOf = (folder: string, top: string): string => (folder === '' ? top : folder.slice(folder.lastIndexOf('/') + 1))

/** What a look is handed of a folder of a zip, which lists every name of a folder: its entries, and the way to its folder of extensions as it was read of the zip. Nothing of a folder that was not read. */
const handed = (held: Pick<ArchiveFolder, 'entries' | 'extensions'> | undefined): Pick<Entered<ArchiveEntry, null>, 'entries' | 'unlisted' | 'cut' | 'cutAtTop' | 'extensions'> => ({
  entries: held?.entries ?? [],
  unlisted: false,
  cut: false,
  cutAtTop: false,
  extensions: () => extensionsInHand(held?.extensions ?? []),
})

/** A named folder of a zip as a look enters it, with the folders inside it that were read of the zip, by their names. */
function inMemory(held: ArchiveFolder, read: ReadonlyMap<string, ArchiveFolder>): Entered<ArchiveEntry, null> {
  return { ...handed(held), folder: null, inside: held.folders.map((name) => ({ name, folder: null, enter: () => handed(read.get(name)) })) }
}

/** Looks at the zip of a repository for the folders named (`''` is the top of the repository, whose pack gets the id `topId`). The answers stand in the order of the folders. */
async function lookAtFolders(zip: Blob, folders: readonly string[], turns: Turns | undefined, topId = ''): Promise<ZipLook> {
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
  const looks = function* (): InSteps<ZipFolderLook[]> {
    const made: ZipFolderLook[] = []
    let from = 0
    for (const [at, held] of named.folders.entries()) {
      const inside = asked[at]
      if (!held.held) made.push({ refused: 'missing' })
      else if (inside === null) made.push(notRead())
      else {
        const entered = new Map(inside.map((name, nth) => [name, found[from + nth]]))
        from += inside.length
        made.push(yield* lookIn(inMemory(held, entered), idOf(folders[at], topId), inside.length, taken))
      }
    }
    return made
  }
  return { commit: named.commit, folders: await inSlices(looks(), turns) }
}

/** The name of a folder that holds a pack file: the last part of what the zip is asked for. */
const nameOf = (folder: string): string => folder.slice(folder.lastIndexOf('/') + 1)

/** By the names of two folders as the reader of a zip orders names; of two of one name, the one that is asked for by the shorter path, which lies at the top. */
const byName = (a: { name: string; folder: string }, b: { name: string; folder: string }): number => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.folder.length - b.folder.length)

/** Looks at the top of a repository: the one pack that it is, under `id`, or the packs in its folders that hold a pack file. */
async function lookAtTop(zip: Blob, id: string | null, turns: Turns | undefined): Promise<ZipLook> {
  const top = await readArchiveTop(zip)
  if (!top.ok) return { refused: top.why }
  if (top.own) return id === null ? { commit: top.commit, folders: [{ refused: 'no-id' }] } : lookAtFolders(zip, [''], turns, id)
  if (top.folders.length === 0) return { commit: top.commit, folders: [top.extensionFiles > 0 ? { refused: 'no-pack', extensionFiles: top.extensionFiles } : { refused: 'no-pack' }] }
  const named = top.folders.map((folder) => ({ folder, name: nameOf(folder) })).sort(byName)
  const { entered } = enteredOf(named, LOOK_LIMITS.packs)
  const read = entered.length > 0 ? await readArchive(zip, entered.map(({ folder }) => folder)) : null
  if (read && !read.ok) return { refused: read.why }
  const held = new Map(entered.map((pack, at) => [pack, read?.folders[at]]))
  const packs = packsOfTop(named.map((pack) => ({ name: pack.name, folder: null, enter: () => handed(held.get(pack)) })), nothingTaken())
  return { commit: top.commit, folders: [await inSlices(packs, turns)] }
}

/**
 * Looks at the zip of a repository for the folders named, and answers in their order. Where none is named, the
 * one answer is of the top of the repository; `topId` is the id of the pack that the repository is where its
 * top holds a pack file, null where its name gives none. The look gives the turn back after each slice of its
 * work (./lookSlices.ts); `turns` is the clock and the turn of the server's loop unless a test hands its own.
 */
export async function lookAtZip(zip: Blob, folders: readonly string[], topId: string | null, turns?: Turns): Promise<ZipLook> {
  return folders.length === 0 ? lookAtTop(zip, topId, turns) : lookAtFolders(zip, folders, turns)
}
