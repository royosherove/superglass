import path from 'node:path'
import { listingOf } from '../../src/api/extensions'
import type { Extension } from '../../src/extend/format'
import { kinds, workOf } from '../../src/extend/kinds'
import { onADisk } from '../../src/extend/packs/packPath'
import { fileNameParts } from '../../src/model/fileEnds'
import { ExtensionShelf } from '../extensions'
import { HISTORY_FOLDER } from '../history'
import { EXTENSIONS_FOLDER, namesIn } from '../shelfFiles'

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
 */

/** What this file asks of a shelf. */
export type ShelfAsked = Pick<ExtensionShelf, 'list' | 'takenOut' | 'read'>

/** The two things that the plan is handed: the listing, with what lies beside it, and what was read. */
export interface HeldForPlan {
  listing: unknown
  read: Extension[]
}

/** What the workspace holds for the plan of members of these ids. */
export async function heldForPlan(workspace: string, ids: readonly string[], shelfOf: (workspace: string) => ShelfAsked = (dir) => new ExtensionShelf(dir)): Promise<HeldForPlan> {
  // The door lists a kept file of a kind whose work is not at hand as a file that is not read.
  await Promise.all(kinds().map((kind) => workOf(kind.id)))
  const shelf = shelfOf(workspace)
  const listing = listingOf(shelf.list(), shelf.takenOut())
  const folder = path.join(path.resolve(workspace), EXTENSIONS_FOLDER)

  const rows = new Set(listing.extensions.map((row) => row.id))
  const stems = new Set(namesIn(folder).flatMap((name) => fileNameParts('extension', name, 'in any capitals')?.stem ?? []))
  const notRead = [...stems].filter((stem) => !rows.has(stem)).map((id) => ({ id, kind: null }))

  const rowsOnADisk = new Set(listing.extensions.map((row) => onADisk(row.id)))
  const out = new Set(listing.takenOut.map((one) => one.id))
  const statesOfNone = namesIn(path.join(folder, HISTORY_FOLDER)).filter((name) => !rowsOnADisk.has(onADisk(name)) && !out.has(name)).map((id) => ({ id }))

  const read = [...new Set(ids)].flatMap((id) => (listing.extensions.some((row) => row.id === id && row.kind !== null) ? (shelf.read(id) ?? []) : []))
  return { listing: { ...listing, extensions: [...listing.extensions, ...notRead], takenOut: [...listing.takenOut, ...statesOfNone] }, read }
}
