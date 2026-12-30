import { randomBytes } from 'node:crypto'
import { chmodSync, closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, opendirSync, readSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import type { Stats } from 'node:fs'
import path from 'node:path'

/**
 * A folder that the server keeps in a workspace for files of its own making, and the four small things that
 * every such folder needs:
 * - `folderMade` makes it, for this user alone and out of git, and never takes a link or a file for it. A
 *   folder that came with the workspace is made so too, or is not taken for the server's;
 * - `layFile` writes a file whole: to a temporary name of the same folder and then a rename, so that a reader
 *   meets the earlier file or the new one and never half of one;
 * - `bytesOf` reads a file to a bound: a plain file that bears one name, never through a link, never waiting
 *   for what is no file; its size is asked before a byte of it is read, and no more than the bound is read.
 *   `textOf` is the same for a file of text;
 * - `countOf` counts it to a bound: its names, whether more lie there than were looked at, and what the
 *   names weigh. `namesOf` is the same without the weight.
 *
 * Each takes the folder, and a bound where it has one. None knows what is kept there.
 *
 * WHAT LIES IN SUCH A FOLDER IS NEVER TRUSTED: a workspace can come from somebody else with the folder in it.
 * A file is named by ONE NAME (`namesAFile`), never by a path: a name that would lead out of the folder, or
 * further into it, is refused before any path is made of it.
 *
 * THE FOLDER IS HELD WHILE IT IS USED (`inFolderHeld`). `folderMade`, `layFile`, `bytesOf`, `textOf`, `namesOf` and `countOf`
 * open the folder itself, never through a link, and name each file beneath the opened folder: what comes to
 * stand under the folder's name meanwhile is not written to, read or counted. A caller whose step is several
 * files holds the folder for the whole step and asks `stands` at its end.
 *
 * HOW FAR THAT HOLDS. Where the system names the files of an opened folder (Linux: `/proc/self/fd`), the
 * whole step goes to the folder that was opened. Elsewhere the open still refuses a link that stands under
 * the name, and the files are then named by the folder's path: a link laid under the name in the middle of a
 * step is followed there, and `stands` tells it only while the link is still there. On Windows the folder is
 * looked at and not opened. A whole folder of another place moved under the name is a folder of the
 * workspace from then on.
 */

/** What lies at a path, a link taken for itself and never followed; nothing where nothing lies there, and `unseen` where the path cannot be looked at. */
export function seenAt(file: string): Stats | undefined | 'unseen' {
  try {
    return lstatSync(file, { throwIfNoEntry: false })
  } catch {
    return 'unseen'
  }
}

/** What lies at a path; nothing where nothing lies there or it cannot be looked at. */
export function lookAt(file: string): Stats | undefined {
  const seen = seenAt(file)
  return seen === 'unseen' ? undefined : seen
}

/** True where the folder is there as a folder of its own: nothing is read or written through a link to another place. */
export const isOwnFolder = (folder: string): boolean => lookAt(folder)?.isDirectory() === true

/** True for a plain file that bears one name: under a second name the folder would hold a file of another place. `names`: how many the caller knows of, all of them in the folder. */
export const isOwnFile = (seen: Stats | undefined, names = 1): seen is Stats => seen?.isFile() === true && seen.nlink <= names

/** Whether two names are those of one file. False where one of them cannot be looked at. */
export function isSameFile(one: string, other: string): boolean {
  try {
    const [a, b] = [one, other].map((file) => lstatSync(file, { bigint: true }))
    return a.dev === b.dev && a.ino === b.ino
  } catch {
    return false
  }
}

/** Takes a name off, and says whether it is gone: what a step leaves behind never decides what the step answers. */
export function takenOff(file: string): boolean {
  try {
    unlinkSync(file)
    return true
  } catch {
    return seenAt(file) === undefined
  }
}

/**
 * Which folder of its own lies at a path, by its device and its inode number, both exact: two looks that
 * answer the same saw the same folder. Null where no folder lies there, a link does, or it cannot be looked at.
 */
export function ownFolderAt(folder: string): string | null {
  try {
    const seen = lstatSync(folder, { bigint: true, throwIfNoEntry: false })
    return seen?.isDirectory() === true ? `${seen.dev}:${seen.ino}` : null
  } catch {
    return null
  }
}

/** True where this system opens a folder itself and refuses a link in its place. */
const OPENS_FOLDERS = constants.O_DIRECTORY !== undefined && constants.O_NOFOLLOW !== undefined

/** The paths that lead to a folder held open, for as long as its step lasts. */
const HELD = new Set<string>()

/**
 * Runs a step on a folder that is held open for as long as the step lasts. The step names the files of the
 * folder beneath `at`, and `stands` says whether the folder's name still leads to the folder that is held. A
 * step inside a step on the same `at` is part of the same hold. Throws where no folder of its own stands
 * there: a link in its place is not followed.
 */
export function inFolderHeld<T>(folder: string, step: (at: string, stands: () => boolean) => T): T {
  if (HELD.has(folder)) return step(folder, () => true)
  const held = folderHeld(folder)
  try {
    return step(held.at, held.stands)
  } finally {
    held.letGo()
  }
}

/** A folder that is held open until it is let go: `at` and `stands` as a step of `inFolderHeld` is handed them. */
export interface HeldFolder {
  at: string
  stands: () => boolean
  letGo: () => void
}

/**
 * Opens a folder for `inFolderHeld`, or for a caller that holds several and lets each go itself. Throws where no
 * folder of its own stands there, with the code `ENOENT` where nothing does.
 */
export function folderHeld(folder: string): HeldFolder {
  const handle = OPENS_FOLDERS ? openSync(folder, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW) : null
  const close = (): void => {
    if (handle !== null) closeSync(handle)
  }
  const beneath = handle === null ? null : `/proc/self/fd/${handle}`
  const opened = beneath === null ? null : ownFolderAt(`${beneath}/.`)
  const at = beneath !== null && opened !== null ? beneath : folder
  const held = opened ?? ownFolderAt(folder)
  if (held === null) {
    close()
    throw Object.assign(new Error('No folder of its own stands there.'), { code: seenAt(folder) === undefined ? 'ENOENT' : 'ENOTDIR' })
  }
  HELD.add(at)
  return {
    at,
    stands: () => ownFolderAt(folder) === held,
    letGo: () => {
      HELD.delete(at)
      close()
    },
  }
}

/** True for a name that a file of the folder can bear: one part of a path, and neither the folder itself nor the one above it. */
export const namesAFile = (name: string): boolean => name !== '' && name !== '.' && name !== '..' && !/[/\\\0]/.test(name)

/** The name as it was handed over; throws where it is not one name of a file. */
function oneName(name: string): string {
  if (!namesAFile(name)) throw new Error('A file of a kept folder is named by one name, never by a path.')
  return name
}

/** The file that keeps a kept folder out of git, and what it says: every file of the folder is ignored. */
const IGNORE_FILE = '.gitignore'
const IGNORES_ALL = '*\n'

/**
 * Makes the folder where it is not there, and sees that it is this user's alone and out of git: one that came
 * with the workspace open to other users is closed to them, and the file that keeps it out of git is laid
 * where it does not lie there as the server writes it. Nothing is written where both are so already. False
 * where it cannot be this server's: something else stands in its place, or it cannot be made so.
 */
export function folderMade(folder: string): boolean {
  try {
    if (lookAt(folder) === undefined) mkdirSync(folder, { mode: 0o700 })
    return inFolderHeld(folder, (at) => {
      if ((statSync(at).mode & 0o077) !== 0) chmodSync(at, 0o700)
      if (textOf(at, IGNORE_FILE, IGNORES_ALL.length) !== IGNORES_ALL) layFile(at, IGNORE_FILE, IGNORES_ALL)
      return true
    })
  } catch {
    return false
  }
}

/** A name of the server's own beside a file of the folder, for as long as a step lasts. Throws where `name` is not one name. */
export const temporaryFor = (folder: string, name: string): string => path.join(folder, `.${oneName(name)}.${randomBytes(6).toString('hex')}.tmp`)

/**
 * Writes a file of the folder whole, text or bytes: a temporary file of this user's alone, then a rename, so
 * that no reader sees half of it. Throws where `name` is not one name, and where the disk does not let it be
 * written: the temporary file is then taken away, and what lay under the name before lies there still.
 */
export function layFile(folder: string, name: string, written: string | Uint8Array): void {
  inFolderHeld(folder, (at) => {
    const temporary = temporaryFor(at, name)
    try {
      writeFileSync(temporary, written, { mode: 0o600, flag: 'wx' })
      renameSync(temporary, path.join(at, name))
    } catch (error) {
      takenOff(temporary)
      throw error
    }
  })
}

/**
 * A whole file of the folder as its bytes; null where `name` is not one name, no folder of its own stands
 * there, or the file is no plain file that bears one name and weighs `most` bytes at the most. Never through a link (what lies outside the folder
 * is not read), and never waiting for what is no file. It is looked at first: not every system can refuse a
 * link or a pipe at the open, and none refuses a second name there. Its size is asked of the open file before
 * a byte is read, and so many bytes are read and no more: of a file that grows meanwhile, what it held then.
 * `names`: how many names of the file the caller knows of, all of them in the folder.
 */
export function bytesOf(folder: string, name: string, most: number, names = 1): Buffer | null {
  if (!namesAFile(name)) return null
  try {
    return inFolderHeld(folder, (at) => fileBytes(path.join(at, name), most, names))
  } catch {
    return null
  }
}

function fileBytes(file: string, most: number, names: number): Buffer | null {
  const bytes = inFileHeld(file, (handle, stat) => {
    // Held so that a bound that is no number reads nothing.
    if (!isOwnFile(stat, names) || !(stat.size <= most)) return null
    const buffer = Buffer.alloc(stat.size)
    return readSync(handle, buffer, 0, buffer.length, 0) === buffer.length ? buffer : null
  })
  return typeof bytes === 'string' ? null : bytes
}

/**
 * Runs a read on a plain file that is held open, never through a link and never waiting for what is no file.
 * "absent" where nothing lies there; "unread" where what lies there is a link or no file, or cannot be read.
 */
export function inFileHeld<T>(file: string, read: (handle: number, stat: Stats) => T): T | 'absent' | 'unread' {
  const seen = seenAt(file)
  if (seen === undefined) return 'absent'
  if (seen === 'unseen' || !seen.isFile()) return 'unread'
  let handle: number | null = null
  try {
    handle = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
    const stat = fstatSync(handle)
    return stat.isFile() ? read(handle, stat) : 'unread'
  } catch {
    return 'unread'
  } finally {
    if (handle !== null) closeSync(handle)
  }
}

/** A whole file of the folder as text, read as `bytesOf` reads it; null also where its bytes are no UTF-8. */
export function textOf(folder: string, name: string, most: number, names = 1): string | null {
  const bytes = bytesOf(folder, name, most, names)
  if (bytes === null) return null
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

/** The names of a folder that were looked at, and whether it holds more. */
export interface FolderNames {
  /** The names, sorted: `most` of them at the most. */
  names: string[]
  /** True where the folder holds more names than were looked at. */
  more: boolean
}

/**
 * The names of a folder, sorted, as far as `most`, and whether more lie there: `most` names and one more are
 * asked of the folder and no more of it is read than that. Where the folder holds more, which of its names
 * these are is the disk's choice. Throws where it cannot be read.
 */
export function namesOf(folder: string, most: number): FolderNames {
  return inFolderHeld(folder, (at) => {
    const opened = opendirSync(at)
    try {
      const names: string[] = []
      for (let entry = opened.readSync(); entry !== null; entry = opened.readSync()) {
        if (names.push(entry.name) > most) break
      }
      return { names: names.sort().slice(0, most), more: names.length > most }
    } finally {
      opened.closeSync()
    }
  })
}

/** A folder as it was counted: its names, and what they weigh. */
export interface FolderCount extends FolderNames {
  /** What the names weigh as they lie, in bytes: a link as the link, never as what it leads to. Less than the folder weighs where `more` is true. */
  bytes: number
}

/**
 * The count of a folder for a bound of it: its names as `namesOf` says them, and what they weigh. Each name
 * is looked at and none is opened. Throws where the folder cannot be read.
 */
export function countOf(folder: string, most: number): FolderCount {
  return inFolderHeld(folder, (at) => {
    const { names, more } = namesOf(at, most)
    return { names, more, bytes: names.reduce((sum, name) => sum + (lookAt(path.join(at, name))?.size ?? 0), 0) }
  })
}
