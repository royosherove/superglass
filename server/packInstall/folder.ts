import type { Stats } from 'node:fs'
import path from 'node:path'
import { PACK_FILES_READ } from '../../src/extend/packs/manifest'
import { EXTENSIONS, ICON_SET, ICONS, SHAPES } from '../../src/extend/packs/packPath'
import type { PackEntry } from '../../src/extend/packs/tree'
import { entriesOf, standingAt } from '../packs'
import type { HeldFolder } from '../packs'
import { extensionsHeld } from './packMembers'
import type { ExtensionsHeld as Holding } from './packMembers'

/**
 * A folder of this computer as the judge of a pack is handed it (`judgeEntries`): its own names and the names
 * of its folders `icons`, `shapes` and `iconSet`, each with what it is and how many bytes it has.
 *
 * The folder is a stranger's, so:
 * - NOTHING IS OPENED BUT A FOLDER AND ITS LISTING. Every name is asked what it is by `lstat`, once: a link is a
 *   link and is never followed; a FIFO, a device and a socket are `other` and are never read, so nothing waits
 *   on one.
 * - A FOLDER THAT A LOOK HOLDS IS LISTED AND ASKED THROUGH THAT HOLDING (`heldFolder`), and each of `icons`,
 *   `shapes` and `iconSet` is opened one time through it and listed through its own opening: the names, what
 *   each is and the way to each file are of the folder that was opened, whatever stands under its name later.
 * - EVERY PATH IS A FOLDER THAT WAS LISTED AND A NAME THAT ITS LISTING GAVE, joined by the system's own rule
 *   (`node:path`). No path is made from a text of a pack, and none is cut or joined by a letter.
 * - A LISTING HAS AN END: no more names of a folder are looked at than the reader of a pack looks at
 *   (`entriesOf`), and the bound is asked before a name is kept. Where the folder's own top is past that bound,
 *   none of its names is handed: which of them a disk lists first would decide what the pack is.
 * - A FOLDER THAT IS ENTERED IS THE FOLDER THAT THE LISTING SAW: the two numbers by which the system names the
 *   folder that was opened are held against those of the name in the listing. Where they differ, nothing of the
 *   folder is listed and it is let go: its name is handed in `moved`, and the pack is of the folders that stayed.
 * - ONLY `icons`, `shapes` AND `iconSet` ARE ENTERED, where each is a folder of its own. Every other folder at the top is
 *   handed back by its name: a pack may lie in it. A folder under a name of the small file is no such folder:
 *   it stands where the small file should, and is said as that.
 * - `extensions` IS HELD AND LISTED APART (`extensionsOfFolder`), for a pack whose small file says that it
 *   brings extensions, and by whoever read that file: its names are as that one listing says them, a name is
 *   asked its bytes through the held folder when the judge asks, and none is opened here. It is entered as the
 *   folder that the listing of the pack saw under its name too (`enteredAsListed`).
 */

/** One name of the folder, with where it lies. */
export interface FolderEntry extends PackEntry {
  /** The name its folder's listing gave it. */
  name: string
  /** Where it lies: the folder that was listed and that name. */
  file: string
  /** What `lstat` said of it; null where it said nothing. */
  info: Stats | null
  /** Of a name of a folder that a look holds: the way to it through that folder; null once the folder is let go. */
  through?: () => string | null
}

export interface FolderHeld {
  entries: FolderEntry[]
  /** The folders at the top that were not entered. What the listing said of each is asked by `listedOf`. */
  folders: { name: string; file: string }[]
  /** True where the folder itself cannot be listed. */
  unlisted: boolean
  /** True where the folder, or a folder of it that was entered, holds more names than are looked at. */
  cut: boolean
  /** True where it is the folder's own top that holds more: then nothing of the folder is handed. */
  cutAtTop: boolean
  /** The folders that were entered and were not the folders that the listing saw under their names: nothing of one is handed. */
  moved?: string[]
  /** True of a folder that was itself entered by a name of a listing and is another folder than the one that the listing saw: nothing of it is handed. */
  notAsListed?: true
}

/** The folders of a pack that hold its files, each with the path its files have inside the pack. */
const ENTERED = [ICONS, SHAPES, ICON_SET]

/**
 * Whether the folder that was opened is the folder that a listing saw under its name: by the two numbers by which
 * the system names a folder. Where the system gives no such number for either, the folder is taken for it.
 */
const asListed = ({ saw }: Pick<HeldFolder, 'saw'>, listed: Stats | null): boolean => listed === null || (saw.ino === 0 && listed.ino === 0) || (saw.dev === listed.dev && saw.ino === listed.ino)

/**
 * The folder `name` of a held folder, entered as the folder that a listing of the held folder saw under that
 * name (`listed`). Where another folder was opened, it is let go and said as one that did not stay (`moved`).
 */
export function enteredAsListed(held: HeldFolder, name: string, listed: Stats | null): ReturnType<HeldFolder['enter']> {
  const within = held.enter(name)
  if ('not' in within || asListed(within, listed)) return within
  within.close()
  return { not: 'moved' }
}

/** What the listing said of each folder at a top that was handed back by its name: kept beside it for whoever enters it later. */
const LISTED = new WeakMap<FolderHeld['folders'][number], Stats | null>()

/** What the listing of a folder said of a folder at its top that it handed back by its name; nothing of a folder that no listing here handed. */
export const listedOf = (folder: FolderHeld['folders'][number]): Stats | null | undefined => LISTED.get(folder)

/** What is listed of a folder that could not be opened: as of one that cannot be listed. */
const NOT_LISTED: ReturnType<typeof entriesOf> = { entries: [], cut: false, unlisted: true }

function entryOf(folder: string, name: string, inside: string, held?: HeldFolder): FolderEntry {
  const file = path.join(folder, name)
  const info = standingAt(held ? path.join(held.through, name) : file)
  const kind = info?.isFile() ? 'file' : info?.isSymbolicLink() ? 'link' : 'other'
  const through = held && { through: () => (held.held() ? path.join(held.through, name) : null) }
  return { path: `${inside}${name}`, kind, bytes: info?.isFile() ? info.size : null, name, file, info, ...through }
}

/** The names of a pack's folder of extensions for the judge of a pack, each under `extensions/`; `cut` where the folder holds more names than are looked at. */
export interface ExtensionsHeld {
  entries: FolderEntry[]
  cut: boolean
  /** The folder as it is held, where the names are of a folder of this computer: whoever lists it reads its files through this or closes it. */
  held?: Holding
}

/**
 * What the folder `extensions` of a pack's folder holds, by the one holding of that folder (`extensionsHeld`):
 * through `pack`, where a look holds the folder of the pack so, and as the folder that the listing of the pack
 * saw under that name, where `listed` says what it saw. Nothing where no folder of the pack's own stands under
 * that name, it cannot be listed, or it is another folder than the one that was listed. Where it holds more
 * names than are looked at, none is handed: a count of a part of a folder is no count.
 */
export function extensionsOfFolder(folder: string, pack?: HeldFolder, listed?: Stats | null): Required<ExtensionsHeld> {
  const held = extensionsHeld(pack && listed ? { ...pack, enter: (name) => enteredAsListed(pack, name, listed) } : (pack ?? folder))
  return { ...extensionsAsHeld(folder, held), held }
}

/** The names of the folder `extensions` of a pack's folder as its one holding (`held`) says them: whoever is handed them alone can count them and open none. */
export function extensionsAsHeld(folder: string, held: Holding): Pick<ExtensionsHeld, 'entries' | 'cut'> {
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
  return { entries, cut: held.cut }
}

/**
 * What a folder holds for the judge of a pack, in the order of the names: its top first, then `icons`, `shapes`
 * and `iconSet`. Through `held`, where a look holds the folder so; by its names otherwise.
 */
export function entriesOfFolder(folder: string, held?: HeldFolder): FolderHeld {
  const top = entriesOf(held?.through ?? folder)
  const handed: FolderHeld = { entries: [], folders: [], unlisted: top.unlisted, cut: top.cut, cutAtTop: top.cut }
  if (handed.cutAtTop) return handed
  const entered: FolderEntry[] = []
  for (const { name } of top.entries) {
    const entry = entryOf(folder, name, '', held)
    if (!entry.info?.isDirectory() || PACK_FILES_READ.includes(name)) handed.entries.push(entry)
    else if (ENTERED.includes(name)) entered.push(entry)
    else {
      const back = { name, file: entry.file }
      LISTED.set(back, entry.info)
      handed.folders.push(back)
    }
  }
  for (const { name, file, info } of entered) {
    const within = held?.enter(name)
    const opened = within && !('not' in within) ? within : undefined
    if (opened && !asListed(opened, info)) {
      opened.close()
      ;(handed.moved ??= []).push(name)
      continue
    }
    const inside = within && !opened ? NOT_LISTED : entriesOf(opened?.through ?? file)
    // A folder that cannot be opened or listed brings nothing: it is said as one name that is no file.
    if (inside.unlisted) handed.entries.push({ path: name, kind: 'other', bytes: null, name, file, info: null })
    handed.cut ||= inside.cut
    for (const listed of inside.entries) handed.entries.push(entryOf(file, listed.name, `${name}/`, opened))
  }
  return handed
}
