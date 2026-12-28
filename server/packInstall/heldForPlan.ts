import { lstatSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { listingOf } from '../../src/api/extensions'
import type { Extension } from '../../src/extend/format'
import { kinds, workOf } from '../../src/extend/kinds'
import { onADisk } from '../../src/extend/packs/packPath'
import { fileNameParts } from '../../src/model/fileEnds'
import { ExtensionShelf } from '../extensions'
import { HISTORY_FOLDER } from '../history'
import { EXTENSIONS_FOLDER } from '../shelfFiles'

/**
 * What the shelf of a workspace holds, as the plan of a pack's members asks it (`planMembers`), for the list
 * before an install of a folder of this computer.
 *
 * - IT READS, AND LAYS NOTHING. The shelf is the class alone: `openExtensionShelf` also lays the list of this
 *   process and what takes icon sets here, and an install reads its packs after this. Nothing is written and no
 *   folder is made.
 * - THE SHELF IS LISTED ONCE, and each id that is asked and stands as a row that is read is read once.
 * - WHAT LIES COUNTS AS STANDING. The shelf lists a file only where its name is the id that its text says, and
 *   it writes an id onto whatever lies under the names of that id as the disk compares them. So the names of
 *   the folder are read too, and no file is opened for them: a name with an ending of an extension's file, in
 *   any capitals, whose stem is the id of no row is handed as a file that is not read; and a folder of earlier
 *   states that belongs to no row and is not listed as taken out is handed as taken out. A row keeps its own
 *   earlier states in such a folder: that one is never handed.
 * - ONE THAT WAS TAKEN OUT IS HANDED WITH THE NAMES OF ITS STATES, so that whoever holds the listing that a
 *   person was shown against a later one sees that another of its id was taken out since. No file is opened.
 * - A FOLDER THAT CANNOT BE LISTED IS NOT A FOLDER WITH NO NAMES. Where the folder of extensions, or its folder
 *   of earlier states, is there and its names cannot be listed, the listing that is handed is none: the plan
 *   then leaves every member (`PLAN_SAYS.unknown`), and the shelf is not asked.
 * - A FOLDER OF EXTENSIONS THAT IS A LINK IS SAID (`folderIsLink`): the shelf reads it and writes nothing through
 *   it, so the plan adds and changes nothing there.
 */

/** What this file asks of a shelf. */
export type ShelfAsked = Pick<ExtensionShelf, 'list' | 'takenOut' | 'read'>

/** The two things that the plan is handed: the listing, with what lies beside it, and what was read. */
export interface HeldForPlan {
  listing: unknown
  read: Extension[]
}

/** The names in a folder as the disk lists them: it throws where the disk refuses. */
export type NamesOf = (folder: string) => string[]

/** The names in a folder: none where it is not there, and null where it is there and cannot be listed. */
function namesListed(folder: string, namesOf: NamesOf): string[] | null {
  try {
    return namesOf(folder)
  } catch (error) {
    return (error as { code?: unknown } | null)?.code === 'ENOENT' ? [] : null
  }
}

/** Whether what lies at a path is a link, wherever it leads; false where nothing lies there. */
const isLink = (at: string): boolean => lstatSync(at, { throwIfNoEntry: false })?.isSymbolicLink() ?? false

/** The folder of the extensions of a workspace, by its whole path. */
const folderOfExtensions = (workspace: string): string => path.join(path.resolve(workspace), EXTENSIONS_FOLDER)

/** Whether the folder of extensions of a workspace is a link: then no view or rule is added there, by an install or by hand. */
export const extensionsAreLinked = (workspace: string): boolean => isLink(folderOfExtensions(workspace))

/** What the workspace holds for the plan of members of these ids. */
export async function heldForPlan(
  workspace: string,
  ids: readonly string[],
  shelfOf: (workspace: string) => ShelfAsked = (dir) => new ExtensionShelf(dir),
  namesOf: NamesOf = (folder) => readdirSync(folder),
): Promise<HeldForPlan> {
  const folder = folderOfExtensions(workspace)
  const names = namesListed(folder, namesOf)
  const states = names && namesListed(path.join(folder, HISTORY_FOLDER), namesOf)
  if (!names || !states) return { listing: null, read: [] }

  // The door lists a kept file of a kind whose work is not at hand as a file that is not read.
  await Promise.all(kinds().map((kind) => workOf(kind.id)))
  const shelf = shelfOf(workspace)
  const listing = listingOf(shelf.list(), shelf.takenOut())

  const rows = new Set(listing.extensions.map((row) => row.id))
  const stems = new Set(names.flatMap((name) => fileNameParts('extension', name, 'in any capitals')?.stem ?? []))
  const notRead = [...stems].filter((stem) => !rows.has(stem)).map((id) => ({ id, kind: null }))

  const withStates = <One extends { id: string }>(one: One): One & { states: string[] | null } => ({ ...one, states: namesListed(path.join(folder, HISTORY_FOLDER, one.id), namesOf)?.sort() ?? null })
  const rowsOnADisk = new Set(listing.extensions.map((row) => onADisk(row.id)))
  const out = new Set(listing.takenOut.map((one) => one.id))
  const statesOfNone = states.filter((name) => !rowsOnADisk.has(onADisk(name)) && !out.has(name)).map((id) => withStates({ id }))

  const read = [...new Set(ids)].flatMap((id) => (listing.extensions.some((row) => row.id === id && row.kind !== null) ? (shelf.read(id) ?? []) : []))
  return { listing: { ...listing, ...(isLink(folder) && { folderIsLink: true }), extensions: [...listing.extensions, ...notRead], takenOut: [...listing.takenOut.map(withStates), ...statesOfNone] }, read }
}
