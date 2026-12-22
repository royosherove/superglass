import { randomBytes } from 'node:crypto'
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, opendirSync, readSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import type { Stats } from 'node:fs'
import path from 'node:path'

/**
 * A folder that the server keeps in a workspace for files of its own making, and the four small things that
 * every such folder needs:
 * - `folderMade` makes it, for this user alone and out of git, and never takes a link or a file for it;
 * - `layFile` writes a file whole: to a temporary name of the same folder and then a rename, so that a reader
 *   meets the earlier file or the new one and never half of one;
 * - `textOf` reads a file to a bound: a plain file that bears one name, never through a link, never waiting
 *   for what is no file; its size is asked before a byte of it is read, and no more than the bound is read;
 * - `countOf` counts it to a bound: its names, whether more lie there than were looked at, and what the
 *   names weigh. `namesOf` is the same without the weight.
 *
 * Each takes the folder, and a bound where it has one. None knows what is kept there.
 *
 * WHAT LIES IN SUCH A FOLDER IS NEVER TRUSTED: a workspace can come from somebody else with the folder in it.
 * A file is named by ONE NAME (`namesAFile`), never by a path: a name that would lead out of the folder, or
 * further into it, is refused before any path is made of it.
 *
 * THE FOLDER ITSELF IS THE CALLER'S TO LOOK AT. `folderMade` and `isOwnFolder` say what stands there at one
 * moment. `layFile`, `textOf`, `namesOf` and `countOf` do not look again: a caller that reads several files
 * asks `ownFolderAt` before and after, and takes nothing for read where the two answers differ.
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

/** True for a plain file that bears one name: under a second name the folder would hold a file of another place. */
const isOwnFile = (seen: Stats | undefined): boolean => seen?.isFile() === true && seen.nlink <= 1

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

/** True for a name that a file of the folder can bear: one part of a path, and neither the folder itself nor the one above it. */
export const namesAFile = (name: string): boolean => name !== '' && name !== '.' && name !== '..' && !/[/\\\0]/.test(name)

/** The name as it was handed over; throws where it is not one name of a file. */
function oneName(name: string): string {
  if (!namesAFile(name)) throw new Error('A file of a kept folder is named by one name, never by a path.')
  return name
}

/** Makes the folder, for this user alone and out of git, where it is not there. False where it cannot be this server's. */
export function folderMade(folder: string): boolean {
  try {
    if (lookAt(folder) !== undefined) return isOwnFolder(folder)
    mkdirSync(folder, { mode: 0o700 })
    writeFileSync(path.join(folder, '.gitignore'), '*\n', { mode: 0o600, flag: 'wx' })
    return true
  } catch {
    return false
  }
}

/** A name of the server's own beside a file of the folder, for as long as a step lasts. Throws where `name` is not one name. */
export const temporaryFor = (folder: string, name: string): string => path.join(folder, `.${oneName(name)}.${randomBytes(6).toString('hex')}.tmp`)

/**
 * Writes a file of the folder whole: a temporary file of this user's alone, then a rename, so that no reader
 * sees half of it. Throws where `name` is not one name, and where the disk does not let it be written: the
 * temporary file is then taken away, and what lay under the name before lies there still.
 */
export function layFile(folder: string, name: string, text: string): void {
  const temporary = temporaryFor(folder, name)
  try {
    writeFileSync(temporary, text, { mode: 0o600, flag: 'wx' })
    renameSync(temporary, path.join(folder, name))
  } catch (error) {
    rmSync(temporary, { force: true })
    throw error
  }
}

/**
 * A whole file of the folder as text; null where `name` is not one name, or the file is no plain file of UTF-8
 * that bears one name and weighs `most` bytes at the most. Never through a link (what lies outside the folder
 * is not read), and never waiting for what is no file. It is looked at first: not every system can refuse a
 * link or a pipe at the open, and none refuses a second name there. Its size is asked of the open file before
 * a byte is read, and so many bytes are read and no more: of a file that grows meanwhile, what it held then.
 */
export function textOf(folder: string, name: string, most: number): string | null {
  if (!namesAFile(name)) return null
  const file = path.join(folder, name)
  if (!isOwnFile(lookAt(file))) return null
  let handle: number | null = null
  try {
    handle = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
    const stat = fstatSync(handle)
    // Held so that a bound that is no number reads nothing.
    if (!isOwnFile(stat) || !(stat.size <= most)) return null
    const buffer = Buffer.alloc(stat.size)
    if (readSync(handle, buffer, 0, buffer.length, 0) !== buffer.length) return null
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    return null
  } finally {
    if (handle !== null) closeSync(handle)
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
  const opened = opendirSync(folder)
  try {
    const names: string[] = []
    for (let entry = opened.readSync(); entry !== null; entry = opened.readSync()) {
      if (names.push(entry.name) > most) break
    }
    return { names: names.sort().slice(0, most), more: names.length > most }
  } finally {
    opened.closeSync()
  }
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
  const { names, more } = namesOf(folder, most)
  return { names, more, bytes: names.reduce((sum, name) => sum + (lookAt(path.join(folder, name))?.size ?? 0), 0) }
}
