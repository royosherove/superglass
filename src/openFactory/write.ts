import { nameLeft, onADisk } from '../extend/packs/packPath'
import { isKeptPath, mayBeProgram } from './keptPath'
import { FACTORY_FOLDER_LIMITS } from './limits'
import type { FactoryFolderLimits } from './limits'
import type { Factory, OpenedFile } from './model'
import type { NotListed } from './tree'

/** A file as it is handed out: with the mark of a program only where one may stand. */
const handedOut = ({ path, bytes, program }: OpenedFile): OpenedFile => (program === true && mayBeProgram(path) ? { path, bytes, program } : { path, bytes })

/**
 * The files of a factory as its folder holds them: each file that was read comes back with the bytes that were
 * read, in the order in which it was read. Only under a path that a factory folder may have, and with the mark
 * of a program only where one may stand: whatever made the factory.
 */
export function writeFactory(factory: Factory): OpenedFile[] {
  return factory.files.filter((file) => isKeptPath(file.path)).map(handedOut)
}

/** What `nameLeft` says of one part of a path: the other reasons that it knows are of a whole path of a pack. */
type NameLeft = 'long' | 'unseen' | 'signs' | 'ending' | 'device'

/**
 * A file that is not written to a disk, and why: its path is not one that a factory folder may have; it has
 * more folders than a look enters, so it would never be read again; it stands twice, or where another path has
 * a folder; a part of it is a name that not every disk can hold; or a disk that tells no capitals apart holds
 * it, or a folder of it, as one with another.
 */
export interface Unwritable {
  path: string
  why: 'notKept' | 'deep' | 'twice' | 'oneOnADisk' | NameLeft
  /** With 'oneOnADisk': the file or the folder of this path that such a disk holds as one with `with`. */
  at?: string
  with?: string
}

/** A file or a folder of the paths asked so far, as it was written first. */
interface Held {
  path: string
  isFile: boolean
}

/** Why the file at `path` is not written beside those that `held` knows, by what a disk holds each as; null where it is, and `held` then knows it. */
function whyUnwritable(path: string, held: Map<string, Held>): Omit<Unwritable, 'path'> | null {
  if (!isKeptPath(path)) return { why: 'notKept' }
  const parts = path.split('/')
  if (parts.length - 1 > FACTORY_FOLDER_LIMITS.depth) return { why: 'deep' }
  for (const part of parts) {
    const left = nameLeft(part) as NameLeft | null
    if (left !== null) return { why: left }
  }
  for (let depth = 1; depth <= parts.length; depth += 1) {
    const at = parts.slice(0, depth).join('/')
    const isFile = depth === parts.length
    const stands = held.get(onADisk(at))
    if (stands === undefined) held.set(onADisk(at), { path: at, isFile })
    else if (stands.path !== at) return { why: 'oneOnADisk', at, with: stands.path }
    else if (isFile || stands.isFile) return { why: 'twice' }
  }
  return null
}

/**
 * The files of a factory folder as they may be written to a disk, in their order, each with the mark of a
 * program only where one may stand; or every file that may not be, where there is one: then none is written.
 * It asks no disk and trusts no caller: each path is asked as a kept path once more, it may have no more
 * folders than a look enters (the one bound of depth, `FACTORY_FOLDER_LIMITS.depth`), each part of it must be a
 * name that every disk can hold (the rule of the packs: not one that Windows keeps for a device, not one that
 * ends with a dot or a blank), and no two files and no two folders may be one on a disk that tells no capitals
 * apart.
 */
export function filesForADisk(files: readonly OpenedFile[]): { files: OpenedFile[] } | { unwritable: Unwritable[] } {
  const held = new Map<string, Held>()
  const unwritable = files.flatMap(({ path }): Unwritable[] => {
    const why = whyUnwritable(path, held)
    return why === null ? [] : [{ path, ...why }]
  })
  return unwritable.length > 0 ? { unwritable } : { files: files.map(handedOut) }
}

/**
 * Why a file under the key of a drawing is not kept, and so is in no folder that is written from it: its path
 * is none of a factory folder; it is past the bound of files; it, or the files with it, are past the bound of
 * bytes; it has the mark of a program where none may stand; its path stands already; its bytes are in no form.
 */
export type LeftOutWhy = 'notKept' | 'files' | 'bytes' | 'program' | 'twice' | 'noBytes'

/** The reasons in the order in which they are said. */
const LEFT_OUT_WHYS: readonly LeftOutWhy[] = ['notKept', 'files', 'bytes', 'program', 'twice', 'noBytes']

/** A file that a drawing does not keep: why, and its path where it has one that is a text. */
export interface LeftOut {
  why: LeftOutWhy
  path?: string
}

/** The most files that are named of those left out for one reason. */
const MOST_LEFT_OUT = 3

/** The files that a drawing does not keep for one reason: how many, and the first of their paths, each cut at the length of a kept path. */
export interface LeftOutFor {
  why: LeftOutWhy
  files: number
  first: string[]
}

/** The files that a drawing does not keep, counted reason by reason; no reason that has none. */
export function leftOutByReason(left: readonly LeftOut[], limits: FactoryFolderLimits = FACTORY_FOLDER_LIMITS): LeftOutFor[] {
  return LEFT_OUT_WHYS.flatMap((why) => {
    const ofIt = left.filter((one) => one.why === why)
    const paths = ofIt.flatMap(({ path }) => (path === undefined ? [] : [path]))
    return ofIt.length === 0 ? [] : [{ why, files: ofIt.length, first: paths.slice(0, MOST_LEFT_OUT).map((path) => path.slice(0, limits.path)) }]
  })
}

/** What stands where a file or a folder of a factory belongs and is neither written over nor stepped into. */
export type InTheWay = 'link' | 'folder' | 'notAFile' | 'notAFolder' | 'unread'

/** What a write did, by the paths of the files in the order in which they were handed. */
export interface FolderWritten {
  /** The files that were not there and are now. */
  made: string[]
  /** The files that stood with other bytes and were written over. */
  replaced: string[]
  /** The files that stood with the same bytes: none was opened for writing. */
  unchanged: string[]
  /** The files of `made` and `replaced` that may be run as programs. */
  programs: string[]
  /** The folders and the files that moved and still stand under their old names. */
  stays: string[]
  /** Each second name of a file of `unchanged`, in the folder of that file, that has the form of a file under way: a write that was cut left it, and it stands as it stood. Both by their paths from the top. */
  leftover?: Array<{ file: string; name: string }>
}

/** Why nothing at all was written: no folder was made and no file was opened for writing. `notEmpty`: the folder had to be new or empty and holds something. */
export type FolderRefused =
  | { refused: 'names'; unwritable: Unwritable[] }
  | { refused: 'folder'; why: Exclude<NotListed, 'missing'> | 'otherThings' | 'notEmpty' }
  | { refused: 'inTheWay'; inTheWay: Array<{ path: string; is: InTheWay }> }
  | { refused: 'differ'; differ: string[] }

/** A write that ended on the way: every file of `written` is whole, and no other file was written. */
export interface WriteStopped {
  stopped: {
    /** The file at which it ended; '' where the folder that was named could not be made. */
    at: string
    /** What the system refused with. */
    error?: unknown
    /** Set where the write ended because the folder was no longer as it was looked at. */
    changed?: true
    written: string[]
    /** How many files were not written, the one at which it ended among them. */
    left: number
    /** A file under a name of the writer that could not be taken away, by its path from the top. */
    leftBehind?: string
  }
}
