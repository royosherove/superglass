import { lstat, mkdir, open, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathsRefused } from '../src/api/scaffold'
import type { ScaffoldFile } from '../src/api/scaffold'
import { markText, NAMES_READ, namesKept, readMark, sameNames } from '../src/api/scaffold/mark'
import type { StarterMark, StarterNames } from '../src/api/scaffold/mark'
import { textSum } from '../src/api/scaffold/sum'
import { CliError, EXIT } from './errors'

/**
 * THE WRITER OF A STARTER'S FOLDER (docs/scaffold.md, "Writing it again"), with the care of `installSkill`
 * (cli/skill.ts): it looks before it writes. Into a folder that is not there or is empty every file is written.
 * A folder that holds anything else than an earlier starter is left alone. An earlier starter is written again
 * only with `force`, and then a file a person changed is KEPT, a file the drawing no longer gives is LEFT, a
 * path that goes through a link is not written, a file the system does not let it write is named and stays the
 * maker's, and NOTHING IS EVER DELETED. The mark is what tells the maker's files from a person's at the next
 * writing, so nothing is written to a folder whose mark cannot be written. A starter is known by its mark file
 * under every word of the declaration that spells its name, and files that were made for other names than the
 * folder's starter has are refused.
 */

export interface StarterWritten {
  /** Written, or on disk already as the drawing gives them. */
  written: string[]
  /** Not written: a person changed them, they were never the maker's, their path goes through a link, or the system did not let it. */
  kept: string[]
  /** Files of the earlier starter that the drawing no longer gives: still there. */
  left: string[]
  /** The kept files of which the drawing now says something else than when a person took them over. */
  nowSaysElse: string[]
  /** The parts of the folder that are links: nothing was written through them. */
  links: string[]
  /** The kept files the maker would have written and was not let to: a read-only file, a file where a folder belongs. */
  unwritable: string[]
}

/** Not there: no such file, or a path under something that is no folder. */
const notThere = (error: unknown): boolean => ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')

/** A starter that a folder holds: what its mark file says, and the two names that it has. */
interface StarterThere {
  mark: StarterMark
  names: StarterNames
}

/** The starter among the files that a folder lists: the first mark file, today's word first, that reads as a starter's; null where none does. */
async function starterAmong(folder: string, listing: readonly string[]): Promise<StarterThere | null> {
  for (const { markFile } of NAMES_READ) {
    if (!listing.includes(markFile)) continue
    const mark = readMark(await readFile(path.join(folder, markFile), 'utf8').catch(() => ''))
    if (mark !== null) return { mark, names: namesKept(markFile, mark) }
  }
  return null
}

/**
 * The names of the starter that a folder holds; null for a folder that is not there, is a file, is empty or holds
 * no starter. It writes nothing and throws nothing.
 */
export async function starterNamesIn(folder: string): Promise<StarterNames | null> {
  const listing = await readdir(folder).catch(() => [])
  return (await starterAmong(folder, listing))?.names ?? null
}

/** The starter the folder holds; null for a folder that is not there or is empty. @throws CliError, exit 4, for anything else. */
async function earlier(folder: string, force: boolean): Promise<StarterThere | null> {
  let names: string[]
  try {
    if (!(await stat(folder)).isDirectory()) throw new CliError(`${folder} exists and is not a folder. Nothing was written.`, EXIT.refused)
    names = await readdir(folder)
  } catch (error) {
    if (error instanceof CliError || !notThere(error)) throw error
    return null
  }
  if (names.length === 0) return null
  const there = await starterAmong(folder, names)
  if (there === null) throw new CliError(`${folder} holds files that are not a starter repository's, so it is left alone. Nothing was written.`, EXIT.refused)
  if (!force) throw new CliError(`${folder} holds a starter repository made earlier. Use --force to write it again: files a person changed are kept.`, EXIT.refused)
  return there
}

/** The first part of a path under the folder that exists and is a link; null where none is to be seen. */
async function linkOn(folder: string, file: string): Promise<string | null> {
  let at = folder
  for (const part of file.split('/')) {
    at = path.join(at, part)
    const link = await lstat(at).then(
      (info) => info.isSymbolicLink(),
      () => undefined,
    )
    // WHY no error is passed on: what cannot be looked at has nothing under it to look at, and reading or writing it says the rest.
    if (link === undefined) return null
    if (link) return at
  }
  return null
}

/** A file's text as it is on disk; null where it is not there; undefined for what cannot be read as a file. */
async function onDisk(target: string): Promise<string | null | undefined> {
  try {
    return await readFile(target, 'utf8')
  } catch (error) {
    return notThere(error) ? null : undefined
  }
}

/** Writes one file; false where the system does not let it. */
async function write(target: string, text: string): Promise<boolean> {
  try {
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, text, 'utf8')
    return true
  } catch {
    return false
  }
}

/** Whether the mark can be written, tried before the first file by opening it to add nothing. */
async function markOpens(root: string, markFile: string): Promise<boolean> {
  try {
    await mkdir(root, { recursive: true })
    await (await open(path.join(root, markFile), 'a')).close()
    return true
  } catch {
    return false
  }
}

/**
 * Writes a starter's files into `folder`. The list is the maker's, its mark among it; the mark is always written
 * again and names every file of the list: with the sum of the maker's text for a file that is now as the maker
 * gives it, and for a kept file the sum the earlier mark held, so that it stays kept until a person makes it
 * equal to what the maker gives.
 * @throws CliError: exit 4 when the folder holds something (anything that is not a starter, always; a starter
 * without `force`; a folder whose mark cannot be written or is a link); exit 1 when the list itself would leave
 * the folder, or was made for other names than the folder's starter has
 */
export async function writeStarter(folder: string, files: readonly ScaffoldFile[], force: boolean): Promise<StarterWritten> {
  const root = path.resolve(folder)
  const listed = (name: keyof StarterNames): ScaffoldFile | undefined => files.find((file) => NAMES_READ.some((names) => names[name] === file.path))
  const listedMark = listed('markFile')
  const markFile = listedMark?.path
  const given = readMark(listedMark?.text ?? '')
  const refused = given === null ? 'The starter has no mark file.' : pathsRefused(files)
  const outside = files.find((file) => !path.resolve(root, file.path).startsWith(root + path.sep))
  if (markFile === undefined || given === null || refused !== null || outside) throw new CliError(refused ?? `The starter wants a file outside ${root}: ${outside?.path}. Nothing was written.`, EXIT.failed)
  const old = await earlier(root, force)
  // WHY before anything is opened: files of other names would lay a second mark file or a second drawing beside the starter's own.
  if (old !== null && !sameNames({ markFile, drawingFile: listed('drawingFile')?.path ?? old.names.drawingFile }, old.names)) {
    throw new CliError(`${root} holds a starter repository whose mark file and drawing have other names than the files to write. Nothing was written.`, EXIT.failed)
  }
  const markLink = old === null ? null : await linkOn(root, markFile)
  if (markLink !== null) throw new CliError(`${markLink} is a link, so the folder is left alone. Nothing was written.`, EXIT.refused)
  if (!(await markOpens(root, markFile))) throw new CliError(`${root} cannot be written to: its file ${markFile} could not be opened for writing. Nothing was written.`, EXIT.refused)
  const done: StarterWritten = { written: [], kept: [], left: [], nowSaysElse: [], links: [], unwritable: [] }
  const sums = { ...given.files }
  /** Keeps a file as it is: the mark goes on naming the text it held before, so the file is whose it was. */
  const keep = (file: string): void => {
    done.kept.push(file)
    const was = old?.mark.files[file]
    if (was !== undefined) sums[file] = was
    if (sums[file] !== given.files[file]) done.nowSaysElse.push(file)
  }
  for (const file of files) {
    if (file.path === markFile) continue
    const target = path.join(root, file.path)
    const link = old === null ? null : await linkOn(root, file.path)
    if (link !== null) {
      if (!done.links.includes(link)) done.links.push(link)
      keep(file.path)
      continue
    }
    const there = old === null ? null : await onDisk(target)
    const makers = there === null || there === file.text || (there !== undefined && textSum(there) === old?.mark.files[file.path])
    if (makers && (there === file.text || (await write(target, file.text)))) {
      done.written.push(file.path)
      continue
    }
    if (makers) done.unwritable.push(file.path)
    keep(file.path)
  }
  for (const once of Object.keys(old?.mark.files ?? {})) {
    if (Object.hasOwn(given.files, once) || pathsRefused([{ path: once }]) !== null) continue
    if ((await lstat(path.join(root, once)).catch(() => null)) !== null) done.left.push(once)
  }
  await writeFile(path.join(root, markFile), markText({ drawing: given.drawing, files: sums }), 'utf8')
  return done
}
