import type { Stats } from 'node:fs'
import path from 'node:path'
import { PACK_FILES_READ } from '../../src/extend/packs/manifest'
import { EXTENSIONS, ICON_SET, ICONS, SHAPES } from '../../src/extend/packs/packPath'
import type { PackEntry } from '../../src/extend/packs/tree'
import { entriesOf, standingAt } from '../packs'
import { extensionsHeld } from './packMembers'
import type { ExtensionsHeld as Holding } from './packMembers'

/**
 * A folder of this computer as the judge of a pack is handed it (`judgeEntries`): its own names and the names
 * of its folders `icons`, `shapes` and `iconSet`, each with what it is and how many bytes it has.
 *
 * The folder is a stranger's, so:
 * - NOTHING IS OPENED BUT A FOLDER'S LISTING. Every name is asked what it is by `lstat`, once: a link is a
 *   link and is never followed; a FIFO, a device and a socket are `other` and are never read, so nothing waits
 *   on one.
 * - EVERY PATH IS A FOLDER THAT WAS LISTED AND A NAME THAT ITS LISTING GAVE, joined by the system's own rule
 *   (`node:path`). No path is made from a text of a pack, and none is cut or joined by a letter.
 * - A LISTING HAS AN END: no more names of a folder are looked at than the reader of a pack looks at
 *   (`entriesOf`), and the bound is asked before a name is kept. Where the folder's own top is past that bound,
 *   none of its names is handed: which of them a disk lists first would decide what the pack is.
 * - ONLY `icons`, `shapes` AND `iconSet` ARE ENTERED, where each is a folder of its own. Every other folder at the top is
 *   handed back by its name: a pack may lie in it. A folder under a name of the small file is no such folder:
 *   it stands where the small file should, and is said as that.
 * - `extensions` IS HELD AND LISTED APART (`extensionsOfFolder`), for a pack whose small file says that it
 *   brings extensions, and by whoever read that file: its names are as that one listing says them, a name is
 *   asked its bytes through the held folder when the judge asks, and none is opened here.
 */

/** One name of the folder, with where it lies. */
export interface FolderEntry extends PackEntry {
  /** The name its folder's listing gave it. */
  name: string
  /** Where it lies: the folder that was listed and that name. */
  file: string
  /** What `lstat` said of it; null where it said nothing. */
  info: Stats | null
}

export interface FolderHeld {
  entries: FolderEntry[]
  /** The folders at the top that were not entered. */
  folders: { name: string; file: string }[]
  /** True where the folder itself cannot be listed. */
  unlisted: boolean
  /** True where the folder, or a folder of it that was entered, holds more names than are looked at. */
  cut: boolean
  /** True where it is the folder's own top that holds more: then nothing of the folder is handed. */
  cutAtTop: boolean
}

/** The folders of a pack that hold its files, each with the path its files have inside the pack. */
const ENTERED = [ICONS, SHAPES, ICON_SET]

function entryOf(folder: string, name: string, inside: string): FolderEntry {
  const file = path.join(folder, name)
  const info = standingAt(file)
  const kind = info?.isFile() ? 'file' : info?.isSymbolicLink() ? 'link' : 'other'
  return { path: `${inside}${name}`, kind, bytes: info?.isFile() ? info.size : null, name, file, info }
}

/** The names of a pack's folder of extensions for the judge of a pack, each under `extensions/`; `cut` where the folder holds more names than are looked at. */
export interface ExtensionsHeld {
  entries: FolderEntry[]
  cut: boolean
  /** The folder as it is held, where the names are of a folder of this computer: whoever lists it reads its files through this or closes it. */
  held?: Holding
}

/**
 * What the folder `extensions` of a pack's folder holds, by the one holding of that folder (`extensionsHeld`).
 * Nothing where no folder of the pack's own stands under that name, or it cannot be listed. Where it holds more
 * names than are looked at, none is handed: a count of a part of a folder is no count.
 */
export function extensionsOfFolder(folder: string): Required<ExtensionsHeld> {
  const held = extensionsHeld(folder)
  const inside = path.join(folder, EXTENSIONS)
  const entries = held.names.map(({ name, kind }): FolderEntry => ({
    path: `${EXTENSIONS}/${name}`,
    kind,
    name,
    file: path.join(inside, name),
    // Nothing of the name was asked yet. Its bytes are asked through the held folder, when the judge asks.
    info: null,
    get bytes() {
      return kind === 'file' ? held.sizeOf({ name }) : null
    },
  }))
  return { entries, cut: held.cut, held }
}

/** What a folder holds for the judge of a pack, in the order of the names: its top first, then `icons`, `shapes` and `iconSet`. */
export function entriesOfFolder(folder: string): FolderHeld {
  const top = entriesOf(folder)
  const held: FolderHeld = { entries: [], folders: [], unlisted: top.unlisted, cut: top.cut, cutAtTop: top.cut }
  if (held.cutAtTop) return held
  const entered: FolderEntry[] = []
  for (const { name } of top.entries) {
    const entry = entryOf(folder, name, '')
    if (!entry.info?.isDirectory() || PACK_FILES_READ.includes(name)) held.entries.push(entry)
    else if (ENTERED.includes(name)) entered.push(entry)
    else held.folders.push({ name, file: entry.file })
  }
  for (const { name, file } of entered) {
    const inside = entriesOf(file)
    // A folder that cannot be listed brings nothing: it is said as one name that is no file.
    if (inside.unlisted) held.entries.push({ path: name, kind: 'other', bytes: null, name, file, info: null })
    held.cut ||= inside.cut
    for (const listed of inside.entries) held.entries.push(entryOf(file, listed.name, `${name}/`))
  }
  return held
}
