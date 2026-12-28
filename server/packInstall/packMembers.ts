import path from 'node:path'
import { LEFT_SAYS, MEMBER_LEFT } from '../../src/extend/packs/leftSays'
import { PACK_LIMITS } from '../../src/extend/packs/manifest'
import { packExtensions } from '../../src/extend/packs/packExtensions'
import type { PackMember } from '../../src/extend/packs/packExtensions'
import { EXTENSIONS } from '../../src/extend/packs/packPath'
import { extensionFilesCounted, leftSaid, namesAnExtensionFile } from '../../src/extend/packs/tree'
import type { ExtensionName, TreeCounts } from '../../src/extend/packs/tree'
import { sha256Of } from '../linkedCopies'
import { bytesOf, entriesOf, extensionFilesSaid, extensionNamesAsked, heldInside, KIND_FOLDER_SAYS, NO_EXTENSION_FILES, textIn } from '../packs'
import type { ExtensionFilesBeside, HeldFolder, NotHeld } from '../packs'

/**
 * The views and rules that a pack in a folder of this computer brings in its folder `extensions`, read for a
 * check of the pack and for the list before an install. Whoever asks has read the pack's small file, which
 * says that the pack brings extensions, and has registered the kinds and loaded their work (`workOf`).
 *
 * The files are a stranger's, so:
 * - THE FOLDER IS HELD ONCE AND LISTED ONCE (`extensionsHeld`): the pack's folder is opened under its own name
 *   and `extensions` through it as this process holds it, no link followed at either. That one listing gives
 *   the names that are counted, their sizes and the files that are opened, so a count and the members under it
 *   are never of two listings. When the files were read both names are looked at again: where either did not
 *   stay the folder that was held, no member is taken and no count is said.
 * - ONLY THE FILES THAT COUNT ARE OPENED (`extensionFilesCounted`): plain files that bear the name of an
 *   extension's file, as many as a pack may bring and each within its bytes. No other name of the folder is
 *   opened, and nothing that the pack's small file says names a file.
 * - EACH IS OPENED ONCE, through the held folder, as the file that its listing saw (`bytesOf`): another file
 *   under its name, or one that was written since, is not read, and is said as a file that cannot be read.
 * - NOTHING IS WRITTEN, ADDED OR RUN: what a file says is asked of the one door of an extension
 *   (`packExtensions`), and a member is what the door made.
 */

/** A member with the SHA-256 of the bytes of its file that were read. */
export interface MemberRead {
  member: PackMember
  sha256: string
}

/** The members that were read of the files of a held folder, with a sentence for each file that is left. */
export interface MembersRead {
  members: MemberRead[]
  left: string[]
  /** A sentence for each thing in the file of a member that the door passed over; not there where it passed over none. */
  notes?: string[]
}

export interface MembersOfPack extends MembersRead {
  /**
   * How many names of the folder are a link, and how many are no plain file otherwise (a folder, a pipe, a
   * socket), as its one listing counted them: none of them is asked or opened. Not there where every name is
   * a plain file, or the folder was not listed whole or did not stay.
   */
  notFiles?: { links: number; others: number }
  /** True where the folder did not stay the one that was held: no count of it is said either. */
  moved?: true
}

/** The folder `extensions` of one pack as one reading of the pack holds it, from its listing to the last file that is read of it. */
export interface ExtensionsHeld {
  /** The names of its one listing, as the listing says each. None where no folder is held, or it holds more names than are looked at. */
  names: readonly ExtensionName[]
  cut: boolean
  /** Why no folder is held, where none is. */
  not?: NotHeld
  /** The bytes of the plain file under a listed name, asked through the held folder; null where none answers. */
  sizeOf: (one: { name: string }) => number | null
  /** The names that count and what was left for each reason, by the one counter over the one listing: counted once, and kept. */
  counted: () => { files: string[]; left: TreeCounts }
  /**
   * What the door makes of the files under `names`, each opened through the held folder as the file that was
   * asked its size. Null where the pack's folder or its folder of extensions did not stay the one that is held.
   * The folders are let go when it answers.
   */
  read: (names: readonly string[], bytesAt?: typeof bytesOf) => MembersRead | null
  /** Of files in memory: the member of an id read again from the bytes in hand, for as long as the pack is kept. Not there for a folder of a disk (`memberAgain`). */
  again?: (id: string) => MemberRead | null
  /** Lets the folders go where nothing is read. A second call does nothing. */
  close: () => void
}

const NOT_HELD = { names: [], cut: false, sizeOf: () => null, counted: () => ({ files: [], left: {} }), read: () => null, close: () => {} } satisfies Omit<ExtensionsHeld, 'not'>

/**
 * Holds the folder `extensions` of the pack in `folder` and lists it, once. Whoever asks reads or closes it on
 * every road. `heldOpen` is where the system names what this process holds open, null on a system with no such
 * place (`heldInside`). Of a pack whose folder a look holds, `extensions` is opened through that holding, and
 * the name of the pack's folder is opened no second time.
 */
export function extensionsHeld(folder: string | HeldFolder, heldOpen?: string | null): ExtensionsHeld {
  const held = typeof folder === 'string' ? heldInside(folder, EXTENSIONS, heldOpen) : folder.enter(EXTENSIONS)
  // A folder that this user may not open is said as one that is not the folder that was reached, as `heldInside` says it.
  if ('not' in held) return { ...NOT_HELD, not: held.not === 'shut' ? 'moved' : held.not }
  const { entries, cut } = entriesOf(held.through)
  const { names, sizeOf, seen } = extensionNamesAsked(held.through, cut ? [] : entries)
  let counted: ReturnType<ExtensionsHeld['counted']> | undefined
  const read: ExtensionsHeld['read'] = (files, bytesAt = bytesOf) => {
    try {
      // Only a file that was asked its size is opened, and as the file that answered.
      const opened = files.map((name) => ({ name, bytes: seen.has(name) ? bytesAt(path.join(held.through, name), PACK_LIMITS.extensionBytes, seen.get(name)) : null }))
      const judged = packExtensions(opened.map(({ name, bytes }) => ({ name, text: bytes === null ? null : textIn(bytes) })))
      const members = judged.flatMap((one, at) => ('member' in one ? [{ member: one.member, sha256: sha256Of(opened[at].bytes!) }] : []))
      const notes = judged.flatMap((one) => ('member' in one ? (one.notes ?? []) : []))
      return held.stayed() ? { members, left: judged.flatMap((one) => ('left' in one ? [one.left] : [])), ...(notes.length > 0 && { notes }) } : null
    } finally {
      held.close()
    }
  }
  return {
    names,
    cut,
    sizeOf,
    counted: () => {
      if (counted === undefined) {
        const { counted: files, left } = extensionFilesCounted(names, sizeOf)
        counted = { files: files.map(({ name }) => name), left }
      }
      return counted
    },
    read,
    close: held.close,
  }
}

/** How many files of a held folder of extensions are counted, with the sentences of their two bounds: what the reader of a pack carries in the pack's row. */
export function extensionFilesHeld(held: ExtensionsHeld): ExtensionFilesBeside {
  if (held.not !== undefined) return NO_EXTENSION_FILES
  if (held.cut) return { count: 0, left: [LEFT_SAYS.cut] }
  const { files, left } = held.counted()
  return extensionFilesSaid(files.length, left)
}

/** What is said where no folder of extensions is held. */
const NOT_HELD_SAYS: Record<NotHeld, string> = {
  missing: LEFT_SAYS.noFolder(EXTENSIONS, MEMBER_LEFT.holds),
  link: KIND_FOLDER_SAYS.notOwn(EXTENSIONS, true),
  file: KIND_FOLDER_SAYS.notOwn(EXTENSIONS, false),
  moved: KIND_FOLDER_SAYS.moved(EXTENSIONS),
}

/**
 * How many extension files lie in the folder of extensions of a pack whose small file does not say that it brings
 * them: the ones that would count if it did. No file is opened, and the folder is let go.
 */
export function extensionFilesUnsaid(folder: string): number {
  const held = extensionsHeld(folder)
  try {
    return held.counted().files.length
  } finally {
    held.close()
  }
}

/** What a listing of a folder of a pack holds beside the plain files that bear the name of an extension's file: such a file lies in its own folder, and a check says one that does not in a line of its own. */
export const misplacedAside = <Listed extends Pick<ReturnType<typeof entriesOf>, 'entries'>>(listed: Listed): Listed => ({ ...listed, entries: listed.entries.filter((entry) => !(entry.isFile() && namesAnExtensionFile(entry.name))) })

/** Why a name with the ending of an extension's file is left for the name alone. */
const NAMES_LEFT = ['long', 'unseen', 'signs', 'ending', 'device', 'twins'] as const satisfies readonly (keyof TreeCounts)[]

/**
 * What is said of the plain files of a held folder that are passed over for their names: how many have no name of
 * an extension's file, then those with a name that not every disk keeps or that another has. A name that begins
 * with a dot is passed over without a word, as in every folder of a pack.
 */
function namesLeft({ names, counted }: ExtensionsHeld): string[] {
  const { left } = counted()
  const misnamed = names.filter(({ name, kind }) => kind === 'file' && !name.startsWith('.') && !namesAnExtensionFile(name)).length
  const unkept = Object.fromEntries(NAMES_LEFT.flatMap((reason) => (left[reason] === undefined ? [] : [[reason, left[reason]]])))
  return [...(misnamed > 0 ? [MEMBER_LEFT.misnamed(misnamed)] : []), ...leftSaid(unkept)]
}

/**
 * The members of the pack whose folder of extensions is `held`, as a check of the pack says them. A pack with
 * no folder of extensions of its own, or with one that holds no file that counts, gets one sentence that says
 * so; where the folder holds a file past its bytes, names that were not asked or more names than are looked at,
 * the reader of the pack has said that, and nothing is said again. The folder is let go.
 */
export function membersOfPack(held: ExtensionsHeld, bytesAt: typeof bytesOf = bytesOf): MembersOfPack {
  if (held.not !== undefined) return { members: [], left: [NOT_HELD_SAYS[held.not]], ...(held.not === 'moved' && { moved: true }) }
  const { files, left: passed } = held.counted()
  const read = held.read(files, bytesAt)
  if (read === null) return { members: [], left: [NOT_HELD_SAYS.moved], moved: true }
  if (held.cut) return { members: [], left: [] }
  const { links = 0, unknown: others = 0 } = passed
  const notFiles = links + others > 0 ? { notFiles: { links, others } } : {}
  const saidByThePack = passed['heavy-extensions'] !== undefined || passed['unasked-extensions'] !== undefined
  if (files.length === 0 && !saidByThePack) return { members: [], left: [MEMBER_LEFT.none], ...notFiles }
  return { ...read, left: [...read.left, ...namesLeft(held)], ...notFiles }
}
