import { lstatSync, opendirSync } from 'node:fs'
import type { BigIntStats } from 'node:fs'
import { byCodeUnit, FACTORY_FILE, FACTORY_FOLDER_LIMITS, isPlace, ledByADot } from '../src/openFactory'
import type { FactoryFolderLimits, FolderFile, FolderListing, Left, NotListed } from '../src/openFactory'

/**
 * A factory folder (Open Factory Spec) as the disk has it: the one place that looks at the disk for one. It
 * reads names and sizes and opens no file. What it lists may be a stranger's folder, and one that changes while
 * it is looked at, so:
 * - NO PATH IS WALKED TWICE: the look steps into each folder and asks each name of the folder that it stands in,
 *   by the name alone. No folder above a name can be exchanged under it.
 * - NO LINK IS FOLLOWED: the folder itself, a folder inside and a file are each asked what they are themselves,
 *   and after each step the look asks whether it stands in the folder that it looked at. Where it does not (the
 *   name became a link, the folder was moved), the look ends and nothing is listed.
 * - ONLY THE SPEC'S FOLDERS ARE ENTERED: a folder under which the spec names no file costs one name, whatever it
 *   holds, and a name that begins with a dot (`.git`, `.env`) is passed over at every depth.
 * - THE LOOK HAS AN END: names are taken one at a time and no more than `limits.names` of them in all, and a
 *   folder that would be one more than `limits.depth` in a path is not entered.
 * - ONE LOOK AT A TIME IN A PROCESS: a look steps the process into each folder that it lists and puts it back
 *   where it stood when it ends; it asks before its first step whether it can come back. It runs in one go, so
 *   nothing else of its thread runs meanwhile; a process whose other threads read by a relative path (a
 *   server) must not list a folder this way.
 * Everything that is passed over is handed on with its reason: which files are then read is not decided here
 * (src/openFactory/tree.ts).
 */

/** What stands under a name, the name itself and not what a link points at; else whether nothing stands there or it could not be told. */
function standingAt(name: string): BigIntStats | 'nothing' | 'unseen' {
  try {
    return lstatSync(name, { bigint: true })
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    return code === 'ENOENT' || code === 'ENOTDIR' ? 'nothing' : 'unseen'
  }
}

/** A file as it is listed. `info`: what stands at its path; it may be run as a program where anybody may run it. */
function fileAt(path: string, info: BigIntStats): FolderFile {
  const bytes = Number(info.size)
  return (info.mode & 0o111n) === 0n ? { path, bytes } : { path, bytes, program: true }
}

/** The folder changed while it was looked at: the look ends. */
class Changed extends Error {}

/** Whether `found` is the folder that `looked` saw: the disk tells two folders apart by these two numbers. */
const isTheSame = (found: BigIntStats | 'nothing' | 'unseen', looked: BigIntStats): boolean => typeof found !== 'string' && found.dev === looked.dev && found.ino === looked.ino

/** Whether the process stands in the folder that `looked` saw. */
const standsIn = (looked: BigIntStats): boolean => isTheSame(standingAt('.'), looked)

/**
 * Steps into `name`: a name of the folder that the process stands in, or the path of the folder that is looked
 * at. Where the step is refused: 'gone' where nothing stands there any more, else 'closed'. `looked`: what
 * stood there when it was looked at: where the process then stands in another folder, the name became a link
 * since.
 */
function stepInto(name: string, looked: BigIntStats): 'in' | 'gone' | 'closed' {
  try {
    process.chdir(name)
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'gone' : 'closed'
  }
  if (!standsIn(looked)) throw new Changed()
  return 'in'
}

/** Steps back out of a folder. `from`: the folder that the look came from: a folder that was moved meanwhile leads to another. */
function stepBack(from: BigIntStats): void {
  try {
    process.chdir('..')
  } catch {
    throw new Changed()
  }
  if (!standsIn(from)) throw new Changed()
}

/** A name as a folder hands it, read as text. `isText`: false where its bytes are no text, so that the text may be the name of another file. */
interface Listed {
  name: string
  isText: boolean
}

/** The look itself. `top`: what stood at `folder` when it was looked at. It leaves the process in whatever folder it ended in. */
function lookedAt(folder: string, top: BigIntStats, limits: FactoryFolderLimits): FolderListing | NotListed {
  const files: FolderFile[] = []
  const passed: Left[] = []
  let looked = 0
  let cut = false

  /**
   * The names of the folder that the process stands in, in the order of their code units, as many as the look
   * still takes; null where the folder cannot be listed. `asked`: a name that stands there and was asked for
   * before the listing: it is taken whatever the order of the disk, and counted once.
   */
  const namesHere = (asked?: string): Listed[] | null => {
    const names: Listed[] = asked === undefined ? [] : [{ name: asked, isText: true }]
    looked += names.length
    try {
      // Each unit of a name that is listed so is one byte of it: the name comes whole, text or not.
      const opened = opendirSync('.', { encoding: 'latin1' })
      try {
        for (let entry = opened.readSync(); entry !== null && !cut; entry = opened.readSync()) {
          const bytes = Buffer.from(entry.name, 'latin1')
          const name = bytes.toString()
          if (name === asked) continue
          if (looked < limits.names) {
            looked += 1
            names.push({ name, isText: Buffer.from(name).equals(bytes) })
          } else cut = true
        }
      } finally {
        opened.closeSync()
      }
    } catch {
      return null
    }
    return names.sort((a, b) => byCodeUnit(a.name, b.name))
  }

  /** Lists the folder that the process stands in. `self`: what it is; `at`: its path from the top, with "/" between its parts; `depth`: how many folders that is. */
  const walk = (self: BigIntStats, names: readonly Listed[], at: string, depth: number): void => {
    for (const { name, isText } of names) {
      if (!isText) {
        // A name whose bytes are no text is not asked for by its text and keeps no path: that text may be the name of another file.
        passed.push({ why: ledByADot(name) ? 'dot' : 'unseen' })
        continue
      }
      const here = at === '' ? name : `${at}/${name}`
      if (ledByADot(name)) {
        passed.push({ path: here, why: 'dot' })
        continue
      }
      const info = standingAt(name)
      // A name that is gone since the folder was listed cannot be told of.
      if (typeof info === 'string') passed.push({ path: here, why: 'unseen' })
      else if (info.isSymbolicLink()) passed.push({ path: here, why: 'link' })
      else if (info.isFile()) files.push(fileAt(here, info))
      else if (!info.isDirectory()) passed.push({ path: here, why: 'notAFile' })
      else if (!isPlace(here)) passed.push({ path: here, why: 'notPartOfTheSpec' })
      else if (depth >= limits.depth) passed.push({ path: here, why: 'tooDeep' })
      else if (stepInto(name, info) !== 'in') passed.push({ path: here, why: 'unlisted' })
      else {
        const inside = namesHere()
        if (inside === null) passed.push({ path: here, why: 'unlisted' })
        else walk(info, inside, here, depth + 1)
        stepBack(self)
      }
    }
  }

  // A folder that is gone since it was looked at is said as any folder that is not there; one that may not be entered is not listed.
  const step = stepInto(folder, top)
  if (step !== 'in') return step === 'gone' ? 'missing' : 'unlisted'
  // factory.yaml is asked for by its own name: a folder is not told that it has none because the look ended before the disk handed it.
  const names = namesHere(standingAt(FACTORY_FILE) === 'nothing' ? undefined : FACTORY_FILE)
  if (names === null) return 'unlisted'
  walk(top, names, '', 0)
  return { files, passed, cut }
}

/** The folder that a look comes back to: its path, and what stood there before the look. */
interface Start {
  path: string
  stood: BigIntStats
}

/** What a look that is not made fails with: the process could not come back to the folder that it stands in. */
const NO_WAY_BACK = 'The folder that the command runs in cannot be entered by its own path, so a factory folder cannot be looked at from it. Run the command from another folder.'

/** What a look fails with where the process cannot be put back in the folder that it stood in: that folder is gone from its path, or another stands there. */
const MOVED = 'The folder that the command runs in was moved or replaced while a factory folder was looked at. Run the command again.'

/** Steps back into the folder `start`. False where the step is refused. */
function putBack(start: Start): boolean {
  try {
    process.chdir(start.path)
  } catch {
    return false
  }
  if (!standsIn(start.stood)) throw new Error(MOVED)
  return true
}

/**
 * The folder that the process stands in, where the process can come back to it by its path; null where it
 * cannot: the system does not name the folder, or its path leads nowhere or to another folder (a folder above
 * gives no permission to pass, a name on the way is no text). The path is asked before it is stepped into, so
 * that nothing moves where it leads elsewhere; the step itself moves nothing where it leads here.
 */
function wayBack(): Start | null {
  let path: string
  try {
    path = process.cwd()
  } catch {
    return null
  }
  const stood = standingAt('.')
  if (typeof stood === 'string' || !isTheSame(standingAt(path), stood)) return null
  const start = { path, stood }
  return putBack(start) ? start : null
}

/**
 * What a folder holds, or why it was not listed. `folder`: a path of this computer; `limits`: the bounds of the
 * look (the others are held where the files are chosen). A look steps the process into the folder, so it is
 * made only where the process can come back, and the process stands where it stood before, whatever the look's
 * end: where it cannot be put back there, the look fails and answers nothing.
 */
export function listFactoryFolder(folder: string, limits: FactoryFolderLimits = FACTORY_FOLDER_LIMITS): FolderListing | NotListed {
  // These four ends make no step: they are the same wherever the process stands.
  const top = standingAt(folder)
  if (top === 'nothing') return 'missing'
  if (top === 'unseen') return 'unseen'
  if (top.isSymbolicLink()) return 'link'
  if (!top.isDirectory()) return 'notAFolder'

  const start = wayBack()
  if (start === null) throw new Error(NO_WAY_BACK)
  try {
    return lookedAt(folder, top, limits)
  } catch (error) {
    if (error instanceof Changed) return 'changed'
    throw error
  } finally {
    // Only a look that left the folder is put back: no path is stepped into where the process stands in it still.
    if (!standsIn(start.stood) && !putBack(start)) throw new Error(MOVED)
  }
}
